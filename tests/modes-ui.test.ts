import { describe, expect, it } from 'vitest';
import { CHAPTERS, LEVELS, getLevel, newGame } from '../src/core';
import {
  bridgeAvailable,
  bridgeCostBetween,
  chapterLevels,
  chapterNodePositions,
  chapterOfLevel,
  continueLabel,
  describeLevelObjective,
  formatHudBanner,
  levelSeasons,
  starText,
  windingPath,
} from '../src/ui/modes-logic';
import { FREE_POWER_IDS, targetError, validTargets } from '../src/ui/powers-logic';
import { blankState, terrain } from './helpers';

describe('UI mode helpers', () => {
  it('lays out chapter nodes along a smooth winding path', () => {
    for (const ch of CHAPTERS) {
      const lvls = chapterLevels(ch.id);
      expect(lvls).toHaveLength(5);
      const pts = chapterNodePositions(lvls.length);
      expect(pts).toHaveLength(5);
      for (let i = 1; i < pts.length; i++) expect(pts[i].x).toBeGreaterThan(pts[i - 1].x);
      expect(windingPath(pts).startsWith(`M ${pts[0].x} ${pts[0].y}`)).toBe(true);
    }
    expect(chapterOfLevel(1)).toBe(1);
    expect(chapterOfLevel(30)).toBe(6);
  });

  it('formats stars, seasons, and objective labels', () => {
    expect(starText(0)).toBe('\u2606\u2606\u2606');
    expect(starText(2)).toBe('\u2605\u2605\u2606');
    expect(starText(3)).toBe('\u2605\u2605\u2605');
    expect(levelSeasons(getLevel(1)!)).toEqual(['Spring', 'Summer']);
    expect(describeLevelObjective(getLevel(2)!)).toEqual(['Have 2 Houses']);
    expect(describeLevelObjective(getLevel(30)!).length).toBe(3);
  });

  it('formats HUD banners for arcade, endless, free, and classic', () => {
    const arcade = formatHudBanner(newGame(123, { mode: 'arcade', levelId: 6 }));
    expect(arcade.primary).toContain('Lv 6');
    expect(arcade.secondary).toContain('S1/2');
    expect(arcade.totalSeasons).toBe(2);

    const endless = formatHudBanner(newGame(123, { mode: 'endless' }));
    expect(endless.primary).toContain('Year 1');
    expect(endless.showPips).toBe(false);
    expect(endless.target).toBeGreaterThan(0);

    const free = formatHudBanner(newGame(123, { mode: 'free' }));
    expect(free.primary).toContain('Free build');
    expect(free.target).toBe(0);

    const classic = formatHudBanner(newGame(123));
    expect(classic.showPips).toBe(true);
    expect(classic.totalSeasons).toBe(4);
  });

  it('computes continue labels and bridge availability', () => {
    expect(continueLabel('classic')).toBe('Continue');
    expect(continueLabel('endless')).toBe('Continue (Endless)');
    expect(continueLabel('free')).toBe('Continue (Free build)');
    expect(continueLabel('arcade', newGame(1, { mode: 'arcade', levelId: 12 }))).toBe('Continue (Level 12)');

    expect(bridgeAvailable(newGame(1, { mode: 'arcade', levelId: 1 }))).toBe(false);
    expect(bridgeAvailable(newGame(1, { mode: 'arcade', levelId: 6 }))).toBe(true);
    expect(bridgeAvailable(newGame(1))).toBe(false);

    const s6 = newGame(1, { mode: 'arcade', levelId: 6 });
    expect(bridgeCostBetween(s6, { q: 0, r: 0 }, { q: 0, r: 0 })).toBeNull();
  });

  it('validates free-build powers without requiring held cards', () => {
    const s = { ...terrain(blankState(), 1, 0, 'forest'), mode: 'free' as const, powers: [] };
    expect(FREE_POWER_IDS).toEqual(['axe', 'blasting', 'drain', 'move', 'remodel']);
    expect(targetError(s, { id: 'axe', step: 'target', free: true }, { q: 1, r: 0 })).toBeNull();
    expect(validTargets(s, { id: 'axe', step: 'target', free: true })).toEqual([{ q: 1, r: 0 }]);
  });

  it('exposes all 30 levels across 6 chapters', () => {
    expect(LEVELS).toHaveLength(30);
    expect(CHAPTERS).toHaveLength(6);
  });
});
