import { describe, expect, it } from 'vitest';
import { DECISIONS } from '../../src/decisions';
import { canVote, carryOver, crowdBurst, emptyState, fansSay, odds, payout, percent, placeStake, potentialReturn, readState, roundSeconds, startLean, winner, type State } from '../../src/game';

const state = (over: Partial<State> = {}): State => ({ ...emptyState(), r: 'round001', ...over });

describe('odds', () => {
  it('are pooled with no cut: total points / points on that side', () => {
    expect(odds([100, 300], 0)).toBe(4);
    expect(odds([100, 300], 1)).toBeCloseTo(400 / 300);
    expect(odds([250, 250], 0)).toBe(2);
  });
  it('are 2 when nothing is on that side yet', () => {
    expect(odds([0, 500], 0)).toBe(2);
    expect(odds([0, 0], 1)).toBe(2);
  });
  it('pay the whole pool back to the winners, nothing kept', () => {
    const pool: [number, number] = [100 + 250, 500];
    expect(payout({ i: 0, v: 100 }, 0, pool) + payout({ i: 0, v: 250 }, 0, pool)).toBe(850);
  });
});

describe('potential return', () => {
  it('counts a new stake in the pool before working out the odds', () => {
    expect(potentialReturn([100, 300], 0, 100, false)).toBe(250); // 500 total / 200 on the side
  });
  it('does not count a stake twice once it is in the pool', () => {
    expect(potentialReturn([200, 300], 0, 100, true)).toBe(250);
  });
  it('returns the stake when you are the only one in', () => {
    expect(potentialReturn([0, 0], 1, 250, false)).toBe(250);
  });
});

describe('payouts', () => {
  it('pay stake x odds, rounded, for a winning bet', () => {
    expect(payout({ i: 1, v: 100 }, 1, [100, 350])).toBe(129); // 450 / 350
    expect(payout({ i: 1, v: 250 }, 1, [100, 350])).toBe(321);
  });
  it('pay nothing for a losing bet or no bet', () => {
    expect(payout({ i: 0, v: 500 }, 1, [500, 100])).toBe(0);
    expect(payout(null, 1, [500, 100])).toBe(0);
  });
  it('never pay a winner less than the stake', () => {
    expect(payout({ i: 0, v: 100 }, 0, [100, 0])).toBe(100);
  });
  it('settle question 0 on VAR and question 1 on what fans say', () => {
    const d = DECISIONS[0]; // VAR gave option 1
    expect(winner(0, state({ phase: 'check' }), d)).toBeNull();
    expect(winner(0, state({ phase: 'shut' }), d)).toBeNull();
    expect(winner(0, state({ phase: 'decide' }), d)).toBe(1);
    expect(winner(1, state({ phase: 'decide' }), d)).toBeNull();
    expect(winner(1, state({ phase: 'over', w: 0 }), d)).toBe(0);
  });
});

describe('stakes', () => {
  it('take the stake from your points', () => {
    expect(placeStake(1000, null, 250)).toEqual({ v: 250, pts: 750 });
  });
  it('give the old stake back when a bet is changed', () => {
    expect(placeStake(500, { i: 0, v: 500 }, 100)).toEqual({ v: 100, pts: 900 });
  });
  it('are capped at what you have', () => {
    expect(placeStake(80, null, 500)).toEqual({ v: 80, pts: 0 });
    expect(placeStake(0, null, 50)).toEqual({ v: 0, pts: 0 });
  });
});

describe('refunds and resets', () => {
  it('refund open bets if the round is skipped before the decision', () => {
    for (const phase of ['ready', 'check', 'shut'] as const) expect(carryOver(600, [{ i: 0, v: 250 }, { i: 1, v: 150 }], phase)).toBe(1000);
  });
  it('do not refund once the round is decided', () => {
    expect(carryOver(600, [{ i: 0, v: 250 }, { i: 1, v: 150 }], 'decide')).toBe(600);
    expect(carryOver(600, [{ i: 0, v: 250 }, null], 'over')).toBe(600);
  });
  it('reset to 1,000 when below 50', () => {
    expect(carryOver(49, [null, null], 'over')).toBe(1000);
    expect(carryOver(0, [{ i: 0, v: 500 }, null], 'over')).toBe(1000);
    expect(carryOver(50, [null, null], 'over')).toBe(50);
  });
  it('refund before deciding whether to reset', () => {
    expect(carryOver(0, [{ i: 0, v: 500 }, null], 'check')).toBe(500);
  });
});

describe('what fans say', () => {
  it('counts people, not points', () => {
    expect(fansSay([1, 2])).toBe(1);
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
  it('let the solo player bet only during the check', () => {
    expect(canVote('ready', 'solo', true)).toBe(false);
    expect(canVote('check', 'solo', true)).toBe(true);
  });
  it('give every check the length of its clip plus 6 seconds, at least 30', () => {
    expect(roundSeconds(DECISIONS.find(d => d.id === 'williams')!)).toBe(52);
    expect(roundSeconds(DECISIONS.find(d => d.id === 'gravenberch')!)).toBe(30);
  });
});

describe('state from the TV', () => {
  const good = { r: 'round001', cur: 2, phase: 'check', left: 12, heads: [[1, 2], [3, 4]], pool: [[100, 200], [300, 400]], w: null, t: false, n: 1 };
  it('is accepted when well formed', () => {
    expect(readState(good, 9)).toEqual({ r: 'round001', cur: 2, phase: 'check', left: 12, heads: good.heads, pool: good.pool, w: null, t: false });
  });
  it('is rejected when malformed', () => {
    expect(readState({ ...good, cur: 9 }, 9)).toBeNull();
    expect(readState({ ...good, phase: 'party' }, 9)).toBeNull();
    expect(readState({ ...good, heads: [[1, 2]] }, 9)).toBeNull();
    expect(readState({ ...good, pool: [[1, 'x'], [0, 0]] }, 9)).toBeNull();
    expect(readState(null, 9)).toBeNull();
  });
});

describe('simulated crowd', () => {
  it('stays within each decision\'s lean', () => {
    for (const d of DECISIONS) {
      const lean = startLean(d);
      for (let i = 0; i < 50; i++) {
        crowdBurst(lean, d, i / 50);
        expect(lean[0]).toBeGreaterThanOrEqual(d.refLean[0]);
        expect(lean[0]).toBeLessThanOrEqual(d.refLean[1]);
        expect(lean[1]).toBeGreaterThanOrEqual(d.pubLean[0]);
        expect(lean[1]).toBeLessThanOrEqual(d.pubLean[1]);
      }
    }
  });
  it('surges when the check starts and tails off', () => {
    const d = DECISIONS[0], lean = startLean(d);
    expect(crowdBurst(lean, d, 0, () => 0)).toBe(3600);
    expect(crowdBurst(lean, d, 0, () => .999)).toBeLessThanOrEqual(9600);
    expect(crowdBurst(lean, d, 1, () => 0)).toBeLessThan(620);
    expect(crowdBurst(lean, d, .5, () => .5)).toBeLessThan(crowdBurst(lean, d, .1, () => .5));
  });
  it('adds up to tens of thousands of fans over a check', () => {
    const d = DECISIONS[0], lean = startLean(d);
    let fans = 0;
    for (let tick = 0; tick < 60; tick++) fans += crowdBurst(lean, d, tick / 60);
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
