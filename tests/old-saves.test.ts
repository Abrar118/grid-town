import { describe, expect, it } from 'vitest';
import { canPlace, powerError, choosePolicy, currentAge, currentSeason, gameMode, hasPlayableAction, newGame, objectiveProgress, place, reroll, turnInSeason } from '../src/core';
import type { GameState } from '../src/core';
import { continueLabel, formatHudBanner } from '../src/ui/modes-logic';

/** What a classic or daily run saved before Blessings, bridges, modes and the bag existed. */
function oldSave(seed: number, daily: boolean): GameState {
  const fresh = JSON.parse(JSON.stringify(newGame(seed, { daily, unlocked: daily ? [] : ['harbor'] }))) as Record<string, unknown>;
  for (const f of ['mode', 'levelId', 'year', 'freeHazards', 'bridges', 'connectedIslands', 'bag', 'seasonsCompleted', 'blessingProgress', 'blessingHigh', 'blessings', 'powers', 'powerOffer', 'rainCharm']) delete fresh[f];
  const cells = fresh.cells as Record<string, Record<string, unknown>>;
  for (const c of Object.values(cells)) delete c.islandId;
  const stats = fresh.stats as Record<string, unknown>;
  for (const f of ['sandPlaced', 'fires', 'summerBurned', 'cottageDropped', 'floodShrank']) delete stats[f];
  return { ...(fresh as unknown as GameState), turnsPerSeason: 10, seasonTargets: [0, 0, 0, 0], hand: (fresh.hand as GameState['hand']).slice(0, 3) };
}
describe('saves from before the new fields', () => {
  for (const daily of [false, true]) {
    it(`${daily ? 'daily' : 'classic'} old save plays to the end without throwing`, () => {
      let s = oldSave(21, daily);
      expect(gameMode(s)).toBe(daily ? 'daily' : 'classic');
      // Everything the UI reads on load.
      expect(currentSeason(s)).toBeDefined();
      expect(currentAge(s)).toBeDefined();
      expect(turnInSeason(s)).toBe(1);
      expect(objectiveProgress(s)).toEqual([]);
      expect(hasPlayableAction(s)).toBe(true);
      expect(continueLabel(gameMode(s), s)).toBeTruthy();
      expect(() => formatHudBanner(s)).not.toThrow();
      s = reroll(s).state;
      let guard = 0;
      while ((s.phase === 'placing' || s.phase === 'choosingPolicy') && guard++ < 200) {
        if (s.phase === 'choosingPolicy') {
          s = choosePolicy(s, s.policyOffer[0]).state;
          continue;
        }
        const cells = Object.values(s.cells);
        let moved = false;
        for (let i = 0; i < s.hand.length && !moved; i++) {
          const at = cells.find((c) => canPlace(s, c, s.hand[i].kind));
          if (at) {
            s = place(s, i, at).state;
            moved = true;
          }
        }
        if (!moved) break;
      }
      expect(s.phase).toBe('won');
      expect(s.bag.length).toBeGreaterThan(0);
    });
  }
});

describe('powers respect island connectivity', () => {
  it('wild-plot cannot build on an island that is not connected to home', () => {
    let s = newGame(3, { mode: 'arcade', levelId: 6 });
    s = { ...s, powers: ['wild-plot'] };
    const far = Object.values(s.cells).find((c) => (c.islandId ?? 0) !== 0 && c.terrain === 'grass' && !c.building && !c.locked)!;
    expect(far).toBeDefined();
    expect(powerError(s, 'wild-plot', { at: far, kind: 'cottage' })).toMatch(/not connected/);
    const home = Object.values(s.cells).find((c) => (c.islandId ?? 0) === 0 && canPlace(s, c, 'cottage'))!;
    expect(powerError(s, 'wild-plot', { at: home, kind: 'cottage' })).toBeNull();
  });
});
