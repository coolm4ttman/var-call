/* POST /api/tick: the host (TV or solo) asks for the live count twice a second.
   If it passes a crowd burst, that many simulated voters are added first. */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { body, getStore, okRound, readCrowd, reply } from './_store.js';

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.method !== 'POST') return reply(res, 405, { error: 'POST only' });
  const m = await body(req);
  if (!okRound(m)) return reply(res, 400, { error: 'bad round' });
  try {
    const store = getStore(), crowd = readCrowd(m);
    if (crowd) await store.crowd(crowd);
    reply(res, 200, await store.tally(m.room, m.round));
  } catch (e) { reply(res, 500, { error: String((e as Error).message) }); }
}
