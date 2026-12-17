/* Where votes live. ClickHouse in production; a stand-in kept in memory for local runs and tests. */
import type { IncomingMessage, ServerResponse } from 'node:http';

export type Pair = [number, number];
export interface Tally { heads: [Pair, Pair]; pool: [Pair, Pair] }
export interface Vote { room: string; round: string; decision: string; question: number; voter: string; choice: number; stake: number }
/** A burst of n simulated voters per question. lean = share picking option 0 on each question. */
export interface Crowd { room: string; round: string; decision: string; n: number; lean: [number, number] }

export interface Store {
  name: string;
  vote(v: Vote): Promise<void>;
  crowd(c: Crowd): Promise<void>;
  tally(room: string, round: string): Promise<Tally>;
}

const empty = (): Tally => ({ heads: [[0, 0], [0, 0]], pool: [[0, 0], [0, 0]] });

/* ---------- ClickHouse ---------- */

const SCHEMA = `CREATE TABLE IF NOT EXISTS votes
(room String, round String, decision LowCardinality(String), question UInt8, voter String, choice Int8, stake UInt16, simulated UInt8, ts DateTime64(3) DEFAULT now64(3))
ENGINE = MergeTree ORDER BY (room, round, question, voter, ts)`;

/** People and points per option. Simulated votes never change, so they are simply counted;
    for real votes the latest per voter wins. */
const TALLY = `SELECT question, choice, sum(heads) AS heads, sum(points) AS points FROM
(
  SELECT question, choice, count() AS heads, sum(stake) AS points FROM votes
  WHERE room = {room:String} AND round = {round:String} AND simulated = 1 GROUP BY question, choice
  UNION ALL
  SELECT question, choice, count() AS heads, sum(stake) AS points FROM
  (SELECT question, voter, argMax(choice, ts) AS choice, argMax(stake, ts) AS stake FROM votes
   WHERE room = {room:String} AND round = {round:String} AND simulated = 0 GROUP BY question, voter)
  WHERE choice IN (0, 1) GROUP BY question, choice
)
GROUP BY question, choice FORMAT JSONEachRow`;

const VOTE = `INSERT INTO votes (room, round, decision, question, voter, choice, stake, simulated)
SELECT {room:String}, {round:String}, {decision:String}, {question:UInt8}, {voter:String}, {choice:Int8}, {stake:UInt16}, 0`;

/** The simulated crowd is generated inside ClickHouse: n rows per question in one insert.
    Even rows are question 0 and odd rows question 1, so each vote gets its own random choice and stake. */
const CROWD = `INSERT INTO votes (room, round, decision, question, voter, choice, stake, simulated)
SELECT {room:String}, {round:String}, {decision:String}, number % 2,
  concat('sim-', toString(generateUUIDv4())),
  if(rand(1) / 4294967296 < if(number % 2 = 0, {lean0:Float64}, {lean1:Float64}), 0, 1),
  [50, 100, 100, 250, 500][rand(2) % 5 + 1], 1
FROM numbers({rows:UInt32})`;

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
  const table = () => (ready ??= run(SCHEMA).catch(e => { ready = null; throw e; }));
  return {
    name: 'clickhouse',
    async vote(v) { await table(); await run(VOTE, { ...v }); },
    async crowd(c) { await table(); await run(CROWD, { room: c.room, round: c.round, decision: c.decision, rows: c.n * 2, lean0: c.lean[0], lean1: c.lean[1] }); },
    async tally(room, round) {
      await table();
      const t = empty();
      for (const line of (await run(TALLY, { room, round }, FRESH)).split('\n').filter(Boolean)) {
        const row = JSON.parse(line);
        t.heads[row.question][row.choice] = +row.heads;
        t.pool[row.question][row.choice] = +row.points;
      }
      return t;
    },
  };
}

/* ---------- in memory, same behaviour ---------- */

export function memory(random = Math.random): Store {
  const rounds = new Map<string, { votes: [Map<string, Vote>, Map<string, Vote>]; sim: Tally }>();
  const get = (room: string, round: string) => {
    const key = room + '/' + round;
    if (!rounds.has(key)) rounds.set(key, { votes: [new Map(), new Map()], sim: empty() });
    return rounds.get(key)!;
  };
  return {
    name: 'memory',
    async vote(v) { get(v.room, v.round).votes[v.question].set(v.voter, v); },
    async crowd(c) {
      const { sim } = get(c.room, c.round);
      for (const q of [0, 1]) for (let j = 0; j < c.n; j++) {
        const i = random() < c.lean[q] ? 0 : 1;
        sim.heads[q][i]++;
        sim.pool[q][i] += [50, 100, 100, 250, 500][(random() * 5) | 0];
      }
    },
    async tally(room, round) {
      const { votes, sim } = get(room, round), t = structuredClone(sim);
      votes.forEach((m, q) => m.forEach(v => { if (v.choice === 0 || v.choice === 1) { t.heads[q][v.choice]++; t.pool[q][v.choice] += v.stake; } }));
      return t;
    },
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

const ID = /^[a-z0-9]{6,20}$/;
export const okRound = (m: any) => !!m && ID.test(m.room) && ID.test(m.round) && /^[a-z0-9-]{1,40}$/.test(m.decision);

/** A vote from a phone: i of 0 or 1 sets it, anything else withdraws it. Stakes are held between 1 and 500. */
export function readVote(m: any): Vote | null {
  if (!okRound(m) || !ID.test(m.id) || (m.k !== 0 && m.k !== 1)) return null;
  const set = m.i === 0 || m.i === 1;
  return { room: m.room, round: m.round, decision: m.decision, question: m.k, voter: m.id, choice: set ? m.i : -1, stake: set ? Math.min(500, Math.max(1, +m.v || 1)) : 0 };
}

/** A crowd burst asked for by the host: at most 10,000 voters per question at a time */
export function readCrowd(m: any): Crowd | null {
  const c = m?.crowd;
  if (!c || !okRound(m) || !Array.isArray(c.lean) || c.lean.length !== 2 || !c.lean.every((x: any) => Number.isFinite(x) && x >= 0 && x <= 1)) return null;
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
