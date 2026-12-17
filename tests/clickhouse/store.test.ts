import { describe, expect, it } from 'vitest';
import { getStore, readVote } from '../../api/_store';

/* Runs the real queries against the ClickHouse in .env.local. Skipped when CLICKHOUSE_URL isn't set. */
describe.skipIf(!process.env.CLICKHOUSE_URL || process.env.VAR_STORE === 'memory')('ClickHouse', () => {
  const id = () => Math.random().toString(36).slice(2, 10).padEnd(8, 'a');
  const round = { room: 'test' + id().slice(0, 4), round: id(), decision: 'gyokeres' };
  const cast = (over: object) => getStore().vote(readVote({ ...round, id: 'phone00001', k: 1, i: 0, v: 100, ...over })!);
  const tally = () => getStore().tally(round.room, round.round);

  it('is the store in use', () => expect(getStore().name).toBe('clickhouse'));

  it('counts people in heads and points in pool, latest vote per person', async () => {
    await cast({ id: 'aaaaaa', k: 0, i: 0, v: 500 });
    await cast({ id: 'bbbbbb', k: 0, i: 1, v: 50 });
    await cast({ id: 'cccccc', k: 0, i: 1, v: 50 });
    await cast({ id: 'aaaaaa', k: 1, i: 0, v: 100 });
    expect(await tally()).toEqual({ heads: [[1, 2], [1, 0]], pool: [[500, 100], [100, 0]] });
    await new Promise(r => setTimeout(r, 5));
    await cast({ id: 'aaaaaa', k: 1, i: 1, v: 250 }); // changes their mind
    expect((await tally()).pool[1]).toEqual([0, 250]);
    await new Promise(r => setTimeout(r, 5));
    await cast({ id: 'aaaaaa', k: 1, i: -1 }); // withdraws
    expect((await tally()).heads[1]).toEqual([0, 0]);
  }, 30_000);

  it('generates the simulated crowd in SQL, following the lean', async () => {
    const before = await tally();
    await getStore().crowd({ ...round, n: 200, lean: [1, 0] });
    const t = await tally();
    expect(t.heads[0][0] - before.heads[0][0]).toBe(200); // everyone on option 0 of question 0
    expect(t.heads[1][1] - before.heads[1][1]).toBe(200); // and option 1 of question 1
    expect(t.pool[0][0] - before.pool[0][0]).toBeGreaterThanOrEqual(200 * 50);
    await getStore().crowd({ ...round, n: 200, lean: [.5, .5] });
    const mixed = (await tally()).heads[0][1] - t.heads[0][1];
    expect(mixed).toBeGreaterThan(50);
    expect(mixed).toBeLessThan(150);
    const after = await tally();
    const added = (q: number) => after.heads[q][0] + after.heads[q][1] - before.heads[q][0] - before.heads[q][1];
    expect([added(0), added(1)]).toEqual([400, 400]); // same number of people on each question
    expect(after.pool[0]).not.toEqual(after.pool[1]); // but each vote is its own: the two questions don't mirror each other
  }, 30_000);
});
