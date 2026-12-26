import { describe, expect, it } from 'vitest';
import { LEVELS } from '../src/core';
import { playArcadeBot } from './bot';

/**
 * The promise to the player: every island a level is played on allows 3 stars. The bot follows the game's own hints.
 * Split over three test files so they run side by side. If a rule change breaks this, run scripts/tune-levels.mjs.
 */
export function proveLevels(chapters: number[]): void {
  describe(`levels of chapters ${chapters.join(' and ')} can be won with 3 stars`, () => {
    for (const lvl of LEVELS.filter((l) => chapters.includes(l.chapter))) {
      it(`${lvl.id} ${lvl.name}`, () => {
        expect(lvl.seeds!.length).toBeGreaterThanOrEqual(3);
        for (const seed of lvl.seeds!) {
          const r = playArcadeBot(lvl.id, seed);
          expect({ seed, won: r.won, stars: r.stars }).toEqual({ seed, won: true, stars: 3 });
        }
      }, 60000);
    }
  });
}
