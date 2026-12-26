import { describe, it } from 'vitest';
import { playBot } from './bot';

const SEEDS = 50;

// One of the balance checks, in a file of its own so they run side by side.
describe('balance (buying land)', () => {
  it('reports the win rate of a bot that also buys land whenever it can (no assertion)', () => {
    let all = 0;
    for (let seed = 1; seed <= SEEDS; seed++) if (playBot(seed, { buyAtWill: true }).seasonsCleared === 4) all++;
    console.log(`buy-land bot: all4 ${all}/${SEEDS}`);
  }, 300000);
});
