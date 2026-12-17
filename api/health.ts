/* GET /api/health: which store is in use, and whether it answers */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { getStore, reply } from './_store.js';

export default async function handler(_: IncomingMessage, res: ServerResponse) {
  try { const store = getStore(); await store.tally('health', 'health'); reply(res, 200, { ok: true, store: store.name }); }
  catch (e) { reply(res, 500, { ok: false, error: String((e as Error).message) }); }
}
