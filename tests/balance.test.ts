import { describe, expect, it } from 'vitest';
import { SEASON_TARGETS, UNLOCKABLE_KINDS } from '../src/core';
import { playBot } from './bot';

const SEEDS = 50;

describe('balance (greedy bot over 50 seeds)', () => {
  it('clears season 1 in >= 90% and all 4 seasons in 50-75% of seeds', () => {
    let first = 0;
    let all = 0;
    let longest = 0;
    const out: string[] = [];
    for (let seed = 1; seed <= SEEDS; seed++) {
      const { seasonsCleared, state } = playBot(seed);
      if (seasonsCleared >= 1) first++;
      if (seasonsCleared === 4) all++;
      longest = Math.max(longest, state.stats.longestChain);
      out.push(`${seed}:${seasonsCleared}/${state.score}`);
    }
    console.log(`targets ${SEASON_TARGETS}  season1 ${first}/${SEEDS}  all4 ${all}/${SEEDS}  longest chain ${longest}\n${out.join(' ')}`);
    expect(first / SEEDS).toBeGreaterThanOrEqual(0.9);
    expect(all / SEEDS).toBeGreaterThanOrEqual(0.5);
    expect(all / SEEDS).toBeLessThanOrEqual(0.75);
  }, 300000);

  it('chains reach 3 or more in some games', () => {
    let longest = 0;
    for (let seed = 1; seed <= SEEDS; seed++) longest = Math.max(longest, playBot(seed, { targets: [0, 0, 0, 0] }).state.stats.longestChain);
    expect(longest).toBeGreaterThanOrEqual(3);
  }, 300000);

  it('reports the win rate of a bot that also buys land whenever it can (no assertion)', () => {
    let all = 0;
    for (let seed = 1; seed <= SEEDS; seed++) if (playBot(seed, { buyAtWill: true }).seasonsCleared === 4) all++;
    console.log(`buy-land bot: all4 ${all}/${SEEDS}`);
  }, 300000);

  it('reports the win rate with every card unlocked (no assertion)', () => {
    let all = 0;
    let first = 0;
    for (let seed = 1; seed <= SEEDS; seed++) {
      const r = playBot(seed, { unlocked: UNLOCKABLE_KINDS });
      if (r.seasonsCleared === 4) all++;
      if (r.seasonsCleared >= 1) first++;
    }
    console.log(`all-unlocked bot: season1 ${first}/${SEEDS}  all4 ${all}/${SEEDS}`);
  }, 300000);
});
