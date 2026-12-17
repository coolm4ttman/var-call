/* Votes and the live count go through the API in api/, which keeps them in ClickHouse */
import type { Pair } from './game';

interface Round { room: string; round: string; decision: string }

async function post(path: string, data: object) {
  const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });
  if (!r.ok) throw new Error(path + ' ' + r.status);
  return r.json();
}

/** Vote for option i, or withdraw with i = -1. Resolves to false if it didn't get through. */
export const sendVote = (vote: Round & { id: string; i: number }): Promise<boolean> => post('/api/vote', vote).then(() => true, () => false);

/** The live count for a round. crowd adds that many simulated fans first. */
export const fetchTally = (round: Round & { crowd?: { n: number; lean: number } }): Promise<{ heads: Pair; here: number }> => post('/api/tick', round);
