/* POST /api/state: how the TV's state reaches phones.
   The TV posts { room, state } twice a second. Phones post { room } and get the latest state back. */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { ID, body, getStore, reply } from './_store.js';

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.method !== 'POST') return reply(res, 405, { error: 'POST only' });
  const m = await body(req);
  if (!m || !ID.test(m.room)) return reply(res, 400, { error: 'bad room' });
  try {
    if (m.state === undefined) {
      const text = await getStore().getState(m.room);
      return reply(res, 200, { state: text ? JSON.parse(text) : null });
    }
    const text = JSON.stringify(m.state);
    if (typeof m.state !== 'object' || text.length > 2000) return reply(res, 400, { error: 'bad state' });
    await getStore().setState(m.room, text);
    reply(res, 200, { ok: true });
  } catch (e) { reply(res, 500, { error: String((e as Error).message) }); }
}
