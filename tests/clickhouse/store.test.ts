import { describe, expect, it } from 'vitest';
import { getStore, readVote } from '../../api/_store';

/* Runs the real queries against the ClickHouse in .env.local. Skipped when CLICKHOUSE_URL isn't set. */
describe.skipIf(!process.env.CLICKHOUSE_URL || process.env.VAR_STORE === 'memory')('ClickHouse', () => {
  const id = () => Math.random().toString(36).slice(2, 10).padEnd(8, 'a');
  const round = { room: 'test' + id().slice(0, 4), round: id(), decision: 'gyokeres' };
  const cast = (voter: string, i: number) => getStore().vote(readVote({ ...round, id: voter, i })!);
  const heads = async () => (await getStore().tally(round.room, round.round)).heads;
  const pause = () => new Promise(r => setTimeout(r, 5));

  it('is the store in use', () => expect(getStore().name).toBe('clickhouse'));

  it('counts fans per option, latest vote per fan', async () => {
    await cast('aaaaaa', 0);
    await cast('bbbbbb', 1);
    await cast('cccccc', 1);
    expect(await heads()).toEqual([1, 2]);
    await pause();
    await cast('aaaaaa', 1); // changes their mind
    expect(await heads()).toEqual([0, 3]);
    await pause();
    await cast('aaaaaa', -1); // withdraws
    expect(await heads()).toEqual([0, 2]);
  }, 30_000);

  it('generates the simulated crowd in SQL, following the lean', async () => {
    const before = await heads();
    await getStore().crowd({ ...round, n: 500, lean: 1 });
    expect(await heads()).toEqual([before[0] + 500, before[1]]); // everyone on option 0
    expect((await getStore().tally(round.room, round.round)).here).toBe(2); // only the two real fans
    await getStore().crowd({ ...round, n: 10_000, lean: .7 });
    const after = await heads(), added = after[0] + after[1] - before[0] - before[1] - 500;
    expect(added).toBe(10_000);
    expect((after[0] - before[0] - 500) / added).toBeGreaterThan(.67); // 70% within a few points
    expect((after[0] - before[0] - 500) / added).toBeLessThan(.73);
  }, 30_000);
});
