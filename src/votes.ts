/* Votes and live counts go through the API in api/, which keeps them in ClickHouse */
import type { Pair } from './game';

export interface Tally { heads: [Pair, Pair]; pool: [Pair, Pair] }
interface Round { room: string; round: string; decision: string }

async function post(path: string, data: object) {
  const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });
  if (!r.ok) throw new Error(path + ' ' + r.status);
  return r.json();
}

/** Place, change or withdraw (i = -1) a bet on question k. Resolves to false if it didn't get through. */
export const sendVote = (vote: Round & { id: string; k: number; i: number; v: number }): Promise<boolean> =>
  post('/api/vote', vote).then(() => true, () => false);

/** The live count for a round. crowd adds that many simulated voters to each question first. */
export const fetchTally = (round: Round & { crowd?: { n: number; lean: number[] } }): Promise<Tally> => post('/api/tick', round);
