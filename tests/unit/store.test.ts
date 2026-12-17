import { describe, expect, it } from 'vitest';
import { memory, readCrowd, readVote } from '../../api/_store';

/* These cover the in-memory stand-in and the input checks. The ClickHouse queries need a real ClickHouse: see `npm run test:clickhouse`. */

const round = { room: 'room01', round: 'round001', decision: 'gyokeres' };
const vote = (over = {}) => ({ ...round, id: 'phone00001', k: 1, i: 0, v: 100, ...over });

describe('votes coming in', () => {
  it('are accepted when well formed', () => {
    expect(readVote(vote())).toEqual({ ...round, question: 1, voter: 'phone00001', choice: 0, stake: 100 });
  });
  it('are withdrawn by any other choice', () => {
    expect(readVote(vote({ i: -1, v: 0 }))).toMatchObject({ choice: -1, stake: 0 });
  });
  it('have their stake held between 1 and 500', () => {
    expect(readVote(vote({ v: 999999 }))!.stake).toBe(500);
    expect(readVote(vote({ v: -5 }))!.stake).toBe(1);
    expect(readVote(vote({ v: 'lots' }))!.stake).toBe(1);
  });
  it('are rejected with a bad id, room, round, decision or question', () => {
    for (const bad of [{ id: 'no' }, { id: '__proto__' }, { room: "x' OR 1=1" }, { round: '' }, { decision: 'DROP TABLE' }, { k: 2 }]) expect(readVote(vote(bad))).toBeNull();
    expect(readVote(null)).toBeNull();
  });
});

describe('crowd bursts coming in', () => {
  it('are capped at 10,000 voters', () => {
    expect(readCrowd({ ...round, crowd: { n: 5_000_000, lean: [.5, .5] } })!.n).toBe(10_000);
  });
  it('are ignored when empty or malformed', () => {
    expect(readCrowd({ ...round })).toBeNull();
    expect(readCrowd({ ...round, crowd: { n: 0, lean: [.5, .5] } })).toBeNull();
    expect(readCrowd({ ...round, crowd: { n: 10, lean: [2, .5] } })).toBeNull();
    expect(readCrowd({ ...round, crowd: { n: 10, lean: ['a', 'b'] } })).toBeNull();
  });
});

describe('counting', () => {
  const cast = (s: ReturnType<typeof memory>, over: object) => s.vote(readVote(vote(over))!);
  it('counts people in heads and points in pool', async () => {
    const s = memory();
    await cast(s, { id: 'aaaaaa', k: 0, i: 0, v: 500 });
    await cast(s, { id: 'bbbbbb', k: 0, i: 1, v: 50 });
    await cast(s, { id: 'cccccc', k: 0, i: 1, v: 50 });
    await cast(s, { id: 'aaaaaa', k: 1, i: 0, v: 100 });
    expect(await s.tally('room01', 'round001')).toEqual({ heads: [[1, 2], [1, 0]], pool: [[500, 100], [100, 0]] });
  });
  it('keeps one vote per person per question: the latest', async () => {
    const s = memory();
    await cast(s, {});
    await cast(s, {});
    await cast(s, { i: 1, v: 250 });
    expect(await s.tally('room01', 'round001')).toEqual({ heads: [[0, 0], [0, 1]], pool: [[0, 0], [0, 250]] });
  });
  it('drops a withdrawn vote', async () => {
    const s = memory();
    await cast(s, {});
    await cast(s, { i: -1 });
    expect((await s.tally('room01', 'round001')).heads).toEqual([[0, 0], [0, 0]]);
  });
  it('keeps rooms and rounds apart', async () => {
    const s = memory();
    await cast(s, {});
    expect((await s.tally('room01', 'round002')).heads[1]).toEqual([0, 0]);
    expect((await s.tally('room02', 'round001')).heads[1]).toEqual([0, 0]);
  });
  it('adds the simulated crowd to both questions alongside real votes', async () => {
    const s = memory();
    await cast(s, {});
    await s.crowd({ ...round, n: 100, lean: [1, 0] });
    const t = await s.tally('room01', 'round001');
    expect(t.heads).toEqual([[100, 0], [1, 100]]);
    expect(t.pool[0][0]).toBeGreaterThanOrEqual(5000);
  });
});
