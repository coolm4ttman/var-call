import { describe, expect, it } from 'vitest';
import { DECISIONS } from '../../src/decisions';
import { canVote, crowdSize, driftLean, fansSay, percent, readState, roundSeconds, startLean } from '../../src/game';

describe('what fans say', () => {
  it('is the option with most fans', () => {
    expect(fansSay([1, 2])).toBe(1);
    expect(fansSay([5, 2])).toBe(0);
  });
  it('gives a tie to option 0 and nothing when nobody voted', () => {
    expect(fansSay([2, 2])).toBe(0);
    expect(fansSay([0, 0])).toBeNull();
  });
  it('shows whole percentages, 50 before any vote', () => {
    expect(percent([2, 1])).toBe(67);
    expect(percent([0, 3])).toBe(0);
    expect(percent([0, 0])).toBe(50);
  });
});

describe('phases', () => {
  it('let phones vote as soon as they have joined, in ready as well as check', () => {
    expect(canVote('ready', 'phone', true)).toBe(true);
    expect(canVote('check', 'phone', true)).toBe(true);
    expect(canVote('ready', 'phone', false)).toBe(false);
    for (const phase of ['shut', 'decide', 'over'] as const) expect(canVote(phase, 'phone', true)).toBe(false);
  });
  it('let the solo fan vote only during the check', () => {
    expect(canVote('ready', 'solo', true)).toBe(false);
    expect(canVote('check', 'solo', true)).toBe(true);
  });
  it('give every check the length of its clip plus 6 seconds, at least 30', () => {
    expect(roundSeconds(DECISIONS.find(d => d.id === 'williams')!)).toBe(52);
    expect(roundSeconds(DECISIONS.find(d => d.id === 'gravenberch')!)).toBe(30);
  });
});

describe('state from the TV', () => {
  const good = { r: 'round001', cur: 2, phase: 'check', left: 12, heads: [3, 4], w: null, t: false, n: 1 };
  it('is accepted when well formed', () => {
    expect(readState(good, 9)).toEqual({ r: 'round001', cur: 2, phase: 'check', left: 12, heads: [3, 4], here: 0, w: null, t: false });
  });
  it('is rejected when malformed', () => {
    expect(readState({ ...good, cur: 9 }, 9)).toBeNull();
    expect(readState({ ...good, phase: 'party' }, 9)).toBeNull();
    expect(readState({ ...good, heads: [1] }, 9)).toBeNull();
    expect(readState({ ...good, heads: [1, 'x'] }, 9)).toBeNull();
    expect(readState(null, 9)).toBeNull();
  });
});

describe('simulated crowd', () => {
  it('starts inside each decision\'s range and wanders no more than 20 points outside it', () => {
    for (const d of DECISIONS) {
      let lean = startLean(d);
      expect(lean).toBeGreaterThanOrEqual(d.lean[0]);
      expect(lean).toBeLessThanOrEqual(d.lean[1]);
      for (let i = 0; i < 200; i++) {
        lean = driftLean(lean, d);
        expect(lean).toBeGreaterThanOrEqual(Math.max(.03, d.lean[0] - .2) - 1e-9);
        expect(lean).toBeLessThanOrEqual(Math.min(.97, d.lean[1] + .2) + 1e-9);
      }
    }
  });
  it('swings enough to move the percentages during a check', () => {
    const d = DECISIONS[0];
    let lean = startLean(d), a = 0, n = 0, low = 100, high = 0;
    for (let tick = 0; tick < 60; tick++) {
      lean = driftLean(lean, d);
      const size = crowdSize(tick / 60);
      a += size * lean; n += size;
      if (tick > 3) { low = Math.min(low, (a / n) * 100); high = Math.max(high, (a / n) * 100); }
    }
    expect(high - low).toBeGreaterThan(2); // the shown share moves by more than two points
  });
  it('surges when the check starts and tails off', () => {
    expect(crowdSize(0, () => 0)).toBe(2700);
    expect(crowdSize(0, () => .999)).toBeLessThanOrEqual(5700);
    expect(crowdSize(1, () => 0)).toBeLessThan(950);
    expect(crowdSize(.5, () => .5)).toBeLessThan(crowdSize(.1, () => .5));
  });
  it('adds up to tens of thousands of fans over a check', () => {
    let fans = 0;
    for (let tick = 0; tick < 60; tick++) fans += crowdSize(tick / 60);
    expect(fans).toBeGreaterThan(40_000);
    expect(fans).toBeLessThan(200_000);
  });
});

describe('decisions', () => {
  it('has nine, each with a unique id', () => {
    expect(DECISIONS).toHaveLength(9);
    expect(new Set(DECISIONS.map(d => d.id)).size).toBe(9);
  });
  it('has no offside decisions', () => {
    for (const d of DECISIONS) expect(JSON.stringify(d).toLowerCase()).not.toContain('offside');
  });
  it('has a clip that ends before any referee announcement starts', () => {
    for (const d of DECISIONS) {
      expect(d.clip[1]).toBeGreaterThan(d.clip[0]);
      if (d.review) { expect(d.review[0]).toBeGreaterThan(d.clip[1]); expect(d.review[1]).toBeGreaterThan(d.review[0]); }
    }
  });
});
