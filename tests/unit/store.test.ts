import { describe, expect, it } from 'vitest';
import { memory, readCrowd, readVote } from '../../api/_store';

/* These cover the in-memory stand-in and the input checks. The ClickHouse queries are tested in tests/clickhouse. */

const round = { room: 'room01', round: 'round001', decision: 'gyokeres' };
const vote = (over = {}) => ({ ...round, id: 'phone00001', i: 0, ...over });

describe('votes coming in', () => {
  it('are accepted when well formed', () => {
    expect(readVote(vote())).toEqual({ ...round, voter: 'phone00001', choice: 0 });
  });
  it('are withdrawn by any other choice', () => {
    expect(readVote(vote({ i: -1 }))!.choice).toBe(-1);
    expect(readVote(vote({ i: 7 }))!.choice).toBe(-1);
  });
  it('are rejected with a bad id, room, round or decision', () => {
    for (const bad of [{ id: 'no' }, { id: '__proto__' }, { room: "x' OR 1=1" }, { round: '' }, { decision: 'DROP TABLE' }]) expect(readVote(vote(bad))).toBeNull();
    expect(readVote(null)).toBeNull();
  });
});

describe('crowd bursts coming in', () => {
  it('are capped at 10,000 fans', () => {
    expect(readCrowd({ ...round, crowd: { n: 5_000_000, lean: .5 } })!.n).toBe(10_000);
  });
  it('are ignored when empty or malformed', () => {
    expect(readCrowd({ ...round })).toBeNull();
    expect(readCrowd({ ...round, crowd: { n: 0, lean: .5 } })).toBeNull();
    expect(readCrowd({ ...round, crowd: { n: 10, lean: 2 } })).toBeNull();
    expect(readCrowd({ ...round, crowd: { n: 10, lean: 'a' } })).toBeNull();
  });
});

describe('counting', () => {
  const cast = (s: ReturnType<typeof memory>, over: object) => s.vote(readVote(vote(over))!);
  const heads = async (s: ReturnType<typeof memory>, room = 'room01', r = 'round001') => (await s.tally(room, r)).heads;
  it('counts fans per option', async () => {
    const s = memory();
    await cast(s, { id: 'aaaaaa', i: 0 });
    await cast(s, { id: 'bbbbbb', i: 1 });
    await cast(s, { id: 'cccccc', i: 1 });
    expect(await heads(s)).toEqual([1, 2]);
  });
  it('keeps one vote per fan: the latest', async () => {
    const s = memory();
    await cast(s, {});
    await cast(s, {});
    await cast(s, { i: 1 });
    expect(await heads(s)).toEqual([0, 1]);
  });
  it('drops a withdrawn vote', async () => {
    const s = memory();
    await cast(s, {});
    await cast(s, { i: -1 });
    expect(await heads(s)).toEqual([0, 0]);
  });
  it('keeps rooms and rounds apart', async () => {
    const s = memory();
    await cast(s, {});
    expect(await heads(s, 'room01', 'round002')).toEqual([0, 0]);
    expect(await heads(s, 'room02', 'round001')).toEqual([0, 0]);
  });
  it('adds the simulated crowd alongside real votes', async () => {
    const s = memory();
    await cast(s, { i: 1 });
    await s.crowd({ ...round, n: 100, lean: 1 });
    expect(await s.tally('room01', 'round001')).toEqual({ heads: [100, 1], here: 1 });
  });
});
