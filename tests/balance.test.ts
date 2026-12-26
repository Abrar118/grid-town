import { describe, expect, it } from 'vitest';
import { SEASON_TARGETS } from '../src/core';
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
});
