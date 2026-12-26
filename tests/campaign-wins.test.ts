import { expect, it } from 'vitest';
import { play, type Plan } from './campaign-bots';

// Every way to win must really work, on Normal, for a simple player that follows it.
it.each<Plan>(['builder', 'friend', 'warlord'])('a %s can win a campaign', (plan) => {
  const won = [1, 2, 3, 4, 5, 6].filter((seed) => play(seed, 'normal', plan).c.phase === 'won');
  expect(won.length).toBeGreaterThanOrEqual(3);
}, 30_000);
