/* The rules of a round: phases, the fan vote and the simulated crowd. Pure functions, no DOM. */
import type { Decision } from './decisions';

export type Phase = 'ready' | 'check' | 'shut' | 'decide' | 'over';
export const PHASES: Phase[] = ['ready', 'check', 'shut', 'decide', 'over'];
export type Role = 'solo' | 'tv' | 'phone';

/** Everyone is in this one room unless the address names another, so every phone matches the TV */
export const MAIN_ROOM = 'fanvar';

/** The one question fans vote on */
export const QUESTION = "What's the right call?";

/** People on [option 0, option 1] */
export type Pair = [number, number];

/** What the TV sends to phones. Short keys because it goes over the wire twice a second. */
export interface State {
  /** round id, new for every decision loaded */
  r: string;
  /** index into DECISIONS */
  cur: number;
  phase: Phase;
  /** seconds left in the check */
  left: number;
  /** fans on each option */
  heads: Pair;
  /** how many of those are real fans, not the simulated crowd */
  here?: number;
  /** what fans say (the option with most fans), set when the round is over */
  w: number | null;
  /** true if a simulated crowd is included */
  t?: boolean;
  /** send time, so phones can ignore out-of-date messages */
  n?: number;
}

export const emptyState = (): State => ({ r: '', cur: 0, phase: 'ready', left: 0, heads: [0, 0], w: null });

/** Length of the check in seconds: the clip plus 6, at least 30 */
export const roundSeconds = (d: Decision) => Math.max(30, d.clip[1] - d.clip[0] + 6);

/** Phones can vote as soon as they have joined a round, in ready as well as check. A host only in check. */
export const canVote = (phase: Phase, role: Role, joined: boolean) => phase === 'check' || (role === 'phone' && joined && phase === 'ready');

/** Share of fans on option 0, as a whole percentage. 50 if nobody has voted. */
export const percent = ([a, b]: Pair) => (a + b ? Math.round((a / (a + b)) * 100) : 50);

/** What fans say: the option with most fans. Option 0 wins a tie. null if nobody voted. */
export const fansSay = ([a, b]: Pair): number | null => (a + b ? (a >= b ? 0 : 1) : null);

const pair = (a: any) => Array.isArray(a) && a.length === 2 && a.every(Number.isFinite);

/** Check a state message from the TV before a phone trusts it. Returns a clean State or null. */
export function readState(m: any, decisions: number): State | null {
  if (!m || !Number.isInteger(m.cur) || m.cur < 0 || m.cur >= decisions || !PHASES.includes(m.phase) || !pair(m.heads)) return null;
  return { r: m.r, cur: m.cur, phase: m.phase, left: +m.left || 0, heads: m.heads, here: +m.here || 0, w: m.w === 0 || m.w === 1 ? m.w : null, t: !!m.t };
}

/* ---------- simulated crowd ---------- */

/** Where the simulated crowd starts: the share saying option 0, somewhere in the decision's range */
export const startLean = (d: Decision, random = Math.random) => d.lean[0] + random() * (d.lean[1] - d.lean[0]);

/** The crowd's mood swings with every burst, so the percentages waver as votes come in instead of sitting still.
    It wanders up to 20 points either side of the decision's range and is pulled gently back towards the middle of it. */
export function driftLean(lean: number, d: Decision, random = Math.random) {
  const mid = (d.lean[0] + d.lean[1]) / 2;
  const next = lean + (random() - .5) * .4 + (mid - lean) * .15;
  return Math.max(Math.max(.03, d.lean[0] - .2), Math.min(Math.min(.97, d.lean[1] + .2), next));
}

/** How many simulated fans vote in one burst. progress runs from 0 when the check starts to 1 when it closes:
    fans pile in at the start (three times the later rate) and it tails off, like a real reaction to a replay.
    The votes themselves are generated in ClickHouse (see api/_store.ts). */
export const crowdSize = (progress: number, random = Math.random) => Math.round((900 + random() * 1000) * (1 + 2 * Math.exp(-4 * progress)));
