/* POST /api/vote: a phone (or the solo player) places, changes or withdraws a bet */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { body, getStore, readVote, reply } from './_store.js';

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.method !== 'POST') return reply(res, 405, { error: 'POST only' });
  const vote = readVote(await body(req));
  if (!vote) return reply(res, 400, { error: 'bad vote' });
  try { await getStore().vote(vote); reply(res, 200, { ok: true }); }
  catch (e) { reply(res, 500, { error: String((e as Error).message) }); }
}
