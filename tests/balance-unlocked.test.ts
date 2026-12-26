import { describe, it } from 'vitest';
import { UNLOCKABLE_KINDS } from '../src/core';
import { playBot } from './bot';

const SEEDS = 50;

// One of the balance checks, in a file of its own so they run side by side.
describe('balance (all cards)', () => {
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
