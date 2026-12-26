import { describe, expect, it } from 'vitest';
import { playBot } from './bot';

const SEEDS = 50;

// One of the balance checks, in a file of its own so they run side by side.
describe('balance (chains)', () => {
  it('chains reach 3 or more in some games', () => {
    let longest = 0;
    for (let seed = 1; seed <= SEEDS; seed++) longest = Math.max(longest, playBot(seed, { targets: [0, 0, 0, 0] }).state.stats.longestChain);
    expect(longest).toBeGreaterThanOrEqual(3);
  }, 300000);
});
