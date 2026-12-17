/* The rules of a round: phases, votes, odds and payouts. Pure functions, no DOM. */
import type { Decision } from './decisions';

export type Phase = 'ready' | 'check' | 'shut' | 'decide' | 'over';
export const PHASES: Phase[] = ['ready', 'check', 'shut', 'decide', 'over'];
export type Role = 'solo' | 'tv' | 'phone';

/** The two questions. 0 is bet against VAR's decision, 1 against what fans say. */
export const QUESTIONS = ['What will VAR decide?', "What's the right call?"];
export const STAKES = [50, 100, 250, 500];
export const START_POINTS = 1000;
export const MIN_POINTS = 50;

/** A count or a points total for [option 0, option 1] */
export type Pair = [number, number];
/** One bet: the option picked and the points staked */
export interface Bet { i: number; v: number }

/** What the TV sends to phones. Short keys because it goes over the wire twice a second. */
export interface State {
  /** round id, new for every decision loaded */
  r: string;
  /** index into DECISIONS */
  cur: number;
  phase: Phase;
  /** seconds left in the check */
  left: number;
  /** people on each option, per question */
  heads: [Pair, Pair];
  /** points on each option, per question */
  pool: [Pair, Pair];
  /** what fans say (option with most people on question 1), set when the round is over */
  w: number | null;
  /** true if a simulated crowd is included */
  t?: boolean;
  /** send time, so phones can ignore out-of-date messages */
  n?: number;
}

export const emptyState = (): State => ({ r: '', cur: 0, phase: 'ready', left: 0, heads: [[0, 0], [0, 0]], pool: [[0, 0], [0, 0]], w: null });

/** Length of the check in seconds: the clip plus 6, at least 30 */
export const roundSeconds = (d: Decision) => Math.max(30, d.clip[1] - d.clip[0] + 6);

/** Phones can vote as soon as they have joined a round, in ready as well as check. A host only in check. */
export const canVote = (phase: Phase, role: Role, joined: boolean) => phase === 'check' || (role === 'phone' && joined && phase === 'ready');

/** Share of people on option 0, as a whole percentage. 50 if nobody has voted. */
export const percent = ([a, b]: Pair) => (a + b ? Math.round((a / (a + b)) * 100) : 50);

/** Pooled odds, no cut: total points / points on that side. 2 if nothing is on that side. */
export const odds = (pool: Pair, i: number) => (pool[i] ? (pool[0] + pool[1]) / pool[i] : 2);

/** What a stake of v on option i would return right now. included = the stake is already in the pool. */
export function potentialReturn(pool: Pair, i: number, v: number, included: boolean) {
  const side = pool[i] + (included ? 0 : v), total = pool[0] + pool[1] + (included ? 0 : v);
  return v * (side ? total / side : 1);
}

/** "Fans say" counts people, not points. Option 0 wins a tie. null if nobody voted. */
export const fansSay = ([a, b]: Pair): number | null => (a + b ? (a >= b ? 0 : 1) : null);

/** The winning option for a question, or null if not known yet. */
export const winner = (k: number, s: State, d: Decision): number | null =>
  k ? s.w : s.phase === 'decide' || s.phase === 'over' ? d.won : null;

/** Points returned for a bet once the winner is known. Never less than the stake if it won. */
export const payout = (bet: Bet | null, win: number, pool: Pair) =>
  bet && bet.i === win ? Math.round(bet.v * Math.max(1, odds(pool, win))) : 0;

/** Points to carry into the next round: open bets are refunded unless the round was decided, and anyone below 50 starts again on 1,000. */
export function carryOver(pts: number, bets: (Bet | null)[], phase: Phase) {
  if (phase !== 'over' && phase !== 'decide') for (const b of bets) if (b) pts += b.v;
  return pts < MIN_POINTS ? START_POINTS : pts;
}

/** Placing or changing a bet: the old stake comes back first, then as much of the chosen stake as you can afford. */
export function placeStake(pts: number, old: Bet | null, stake: number) {
  const have = pts + (old ? old.v : 0), v = Math.min(stake, have);
  return { v, pts: have - v };
}

const pair = (a: any) => Array.isArray(a) && a.length === 2 && a.every((p: any) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite));

/** Check a state message from the TV before a phone trusts it. Returns a clean State or null. */
export function readState(m: any, decisions: number): State | null {
  if (!m || !Number.isInteger(m.cur) || m.cur < 0 || m.cur >= decisions || !PHASES.includes(m.phase) || !pair(m.heads) || !pair(m.pool)) return null;
  return { r: m.r, cur: m.cur, phase: m.phase, left: +m.left || 0, heads: m.heads, pool: m.pool, w: m.w === 0 || m.w === 1 ? m.w : null, t: !!m.t };
}

/* ---------- simulated crowd ---------- */

/** Where the simulated crowd starts leaning for each question */
export const startLean = (d: Decision, random = Math.random) => [d.refLean, d.pubLean].map(([a, b]) => a + random() * (b - a));

/** One burst of the simulated crowd. progress runs from 0 when the check starts to 1 when it closes:
    fans pile in at the start (about six times the later rate) and it tails off, like a real reaction to a replay.
    Returns how many voters to add to each question; the lean drifts a little each time.
    The votes themselves are generated in ClickHouse (see api/_store.ts). */
export function crowdBurst(lean: number[], d: Decision, progress = 1, random = Math.random) {
  [d.refLean, d.pubLean].forEach(([a, b], k) => { lean[k] = Math.max(a, Math.min(b, lean[k] + (random() - .5) * .05)); });
  return Math.round((600 + random() * 1000) * (1 + 5 * Math.exp(-6 * progress)));
}
