/* Where votes live. ClickHouse in production; a stand-in kept in memory for local runs and tests. */
import type { IncomingMessage, ServerResponse } from 'node:http';

export type Pair = [number, number];
/** heads = fans on [option 0, option 1]; here = how many of them are real, not simulated */
export interface Tally { heads: Pair; here: number }
export interface Vote { room: string; round: string; decision: string; voter: string; choice: number }
/** A burst of n simulated fans. lean = the share saying option 0. */
export interface Crowd { room: string; round: string; decision: string; n: number; lean: number }

export interface Store {
  name: string;
  vote(v: Vote): Promise<void>;
  crowd(c: Crowd): Promise<void>;
  tally(room: string, round: string): Promise<Tally>;
  /** The TV saves its state (as JSON text) so phones in the room can fetch it */
  setState(room: string, state: string): Promise<void>;
  /** The room's latest state, or null if its TV has gone quiet */
  getState(room: string): Promise<string | null>;
}

/* ---------- ClickHouse ---------- */

const SCHEMA = `CREATE TABLE IF NOT EXISTS fan_votes
(room String, round String, decision LowCardinality(String), voter String, choice Int8, simulated UInt8, ts DateTime64(3) DEFAULT now64(3))
ENGINE = MergeTree ORDER BY (room, round, voter, ts)`;

/** What the TV is showing, saved twice a second. Rows are dropped after an hour. */
const STATE_SCHEMA = `CREATE TABLE IF NOT EXISTS room_state
(room String, state String, ts DateTime64(3) DEFAULT now64(3))
ENGINE = MergeTree ORDER BY (room, ts) TTL toDateTime(ts) + INTERVAL 1 HOUR`;
const SET_STATE = `INSERT INTO room_state (room, state) SELECT {room:String}, {state:String}`;
const GET_STATE = `SELECT state FROM room_state WHERE room = {room:String} AND ts > now64(3) - INTERVAL 4 SECOND ORDER BY ts DESC LIMIT 1 FORMAT JSONEachRow`;

/** Fans per option. Simulated votes never change, so they are simply counted; for real fans the latest vote wins. */
const TALLY = `SELECT choice, sum(fans) AS fans, sum(real) AS real FROM
(
  SELECT choice, count() AS fans, 0 AS real FROM fan_votes
  WHERE room = {room:String} AND round = {round:String} AND simulated = 1 GROUP BY choice
  UNION ALL
  SELECT choice, count() AS fans, count() AS real FROM
  (SELECT voter, argMax(choice, ts) AS choice FROM fan_votes
   WHERE room = {room:String} AND round = {round:String} AND simulated = 0 GROUP BY voter)
  WHERE choice IN (0, 1) GROUP BY choice
)
GROUP BY choice FORMAT JSONEachRow`;

const VOTE = `INSERT INTO fan_votes (room, round, decision, voter, choice, simulated)
SELECT {room:String}, {round:String}, {decision:String}, {voter:String}, {choice:Int8}, 0`;

/** The simulated crowd is generated inside ClickHouse: n fans in one insert, each with their own random choice */
const CROWD = `INSERT INTO fan_votes (room, round, decision, voter, choice, simulated)
SELECT {room:String}, {round:String}, {decision:String},
  concat('sim-', toString(generateUUIDv4())),
  if(rand() / 4294967296 < {lean:Float64}, 0, 1), 1
FROM numbers({n:UInt32})`;

/** ClickHouse Cloud has several replicas: make a count see every vote already written, whichever replica answers */
const FRESH = { select_sequential_consistency: '1' };

function clickhouse(url: string, user: string, password: string, database: string): Store {
  async function run(query: string, params: Record<string, string | number> = {}, settings: Record<string, string> = {}) {
    const u = new URL(url);
    u.searchParams.set('database', database);
    for (const [k, v] of Object.entries(settings)) u.searchParams.set(k, v);
    for (const [k, v] of Object.entries(params)) u.searchParams.set('param_' + k, String(v));
    const r = await fetch(u, { method: 'POST', body: query, headers: { 'X-ClickHouse-User': user, 'X-ClickHouse-Key': password } });
    const text = await r.text();
    if (!r.ok) throw new Error('ClickHouse: ' + text.slice(0, 300));
    return text;
  }
  let ready: Promise<unknown> | null = null;
  const table = () => (ready ??= Promise.all([run(SCHEMA), run(STATE_SCHEMA)]).catch(e => { ready = null; throw e; }));
  return {
    name: 'clickhouse',
    async vote(v) { await table(); await run(VOTE, { ...v }); },
    async crowd(c) { await table(); await run(CROWD, { ...c }); },
    async tally(room, round) {
      await table();
      const heads: Pair = [0, 0];
      let here = 0;
      for (const line of (await run(TALLY, { room, round }, FRESH)).split('\n').filter(Boolean)) {
        const row = JSON.parse(line);
        heads[row.choice as 0 | 1] = +row.fans;
        here += +row.real;
      }
      return { heads, here };
    },
    async setState(room, state) { await table(); await run(SET_STATE, { room, state }); },
    async getState(room) {
      await table();
      const line = (await run(GET_STATE, { room })).trim();
      return line ? JSON.parse(line).state : null;
    },
  };
}

/* ---------- in memory, same behaviour ---------- */

export function memory(random = Math.random): Store {
  const rounds = new Map<string, { votes: Map<string, number>; sim: Pair }>(), states = new Map<string, { state: string; at: number }>();
  const get = (room: string, round: string) => {
    const key = room + '/' + round;
    if (!rounds.has(key)) rounds.set(key, { votes: new Map(), sim: [0, 0] });
    return rounds.get(key)!;
  };
  return {
    name: 'memory',
    async vote(v) { get(v.room, v.round).votes.set(v.voter, v.choice); },
    async crowd(c) { const { sim } = get(c.room, c.round); for (let j = 0; j < c.n; j++) sim[random() < c.lean ? 0 : 1]++; },
    async tally(room, round) {
      const { votes, sim } = get(room, round), heads: Pair = [...sim];
      let here = 0;
      votes.forEach(choice => { if (choice === 0 || choice === 1) { heads[choice]++; here++; } });
      return { heads, here };
    },
    async setState(room, state) { states.set(room, { state, at: Date.now() }); },
    async getState(room) { const s = states.get(room); return s && Date.now() - s.at < 4000 ? s.state : null; },
  };
}

/* ---------- which one ---------- */

let store: Store | null = null;
export function getStore(): Store {
  if (store) return store;
  const e = process.env;
  if (e.VAR_STORE === 'memory' || (!e.CLICKHOUSE_URL && !e.VERCEL)) return (store = memory());
  if (!e.CLICKHOUSE_URL) throw new Error('CLICKHOUSE_URL is not set');
  return (store = clickhouse(e.CLICKHOUSE_URL, e.CLICKHOUSE_USER || 'default', e.CLICKHOUSE_PASSWORD || '', e.CLICKHOUSE_DATABASE || 'default'));
}

/* ---------- checking what comes in ---------- */

export const ID = /^[a-z0-9]{6,20}$/;
export const okRound = (m: any) => !!m && ID.test(m.room) && ID.test(m.round) && /^[a-z0-9-]{1,40}$/.test(m.decision);

/** A vote from a fan: i of 0 or 1 sets it, anything else withdraws it */
export function readVote(m: any): Vote | null {
  if (!okRound(m) || !ID.test(m.id)) return null;
  return { room: m.room, round: m.round, decision: m.decision, voter: m.id, choice: m.i === 0 || m.i === 1 ? m.i : -1 };
}

/** A crowd burst asked for by the host: at most 10,000 fans at a time */
export function readCrowd(m: any): Crowd | null {
  const c = m?.crowd;
  if (!c || !okRound(m) || !Number.isFinite(c.lean) || c.lean < 0 || c.lean > 1) return null;
  const n = Math.min(10_000, Math.max(0, Math.floor(+c.n || 0)));
  return n ? { room: m.room, round: m.round, decision: m.decision, n, lean: c.lean } : null;
}

/* ---------- tiny HTTP helpers, so the same handlers run on Vercel and in the Vite dev server ---------- */

export async function body(req: IncomingMessage): Promise<any> {
  if ((req as any).body !== undefined) return (req as any).body; // Vercel has already parsed it
  let text = '';
  for await (const chunk of req) { text += chunk; if (text.length > 10_000) return null; }
  try { return JSON.parse(text); } catch { return null; }
}

export function reply(res: ServerResponse, status: number, data: object) {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json');
  res.setHeader('cache-control', 'no-store');
  res.end(JSON.stringify(data));
}
