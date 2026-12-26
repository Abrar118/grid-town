import { describe, expect, it, vi } from 'vitest';
import { bridgeSea, key, newGame, placeAny, raiseIsland } from '../src/core';
import type { GameState } from '../src/core/types';
import { bridgeCostBetween } from '../src/ui/modes-logic';
import {
  BRIDGE_TYPES,
  ISLAND_PLANS,
  LINK_TOOLS,
  TOOL_KEYS,
  arcadeNuclearHud,
  linkCostLabel,
  powerSummary,
  showsPowerHud,
} from '../src/ui/nuclear-ui';

const free = (seed = 7): GameState => newGame(seed, { mode: 'free' });

describe('nuclear UI metadata', () => {
  it('defines all 6 bridge types with inline SVG icons and descriptions', () => {
    expect(BRIDGE_TYPES.map((t) => t.id)).toEqual(['timber', 'stone', 'steel', 'road', 'rail', 'double']);
    for (const t of BRIDGE_TYPES) {
      expect(t.icon).toContain('<svg');
      expect(t.desc.length).toBeGreaterThan(5);
    }
  });

  it('defines all 4 island plans with inline SVG icons and descriptions', () => {
    expect(ISLAND_PLANS.map((p) => p.id)).toEqual(['natural', 'power', 'city', 'megacity']);
    for (const p of ISLAND_PLANS) {
      expect(p.icon).toContain('<svg');
      expect(p.desc.length).toBeGreaterThan(5);
    }
  });

  it('defines link tools with X for bridge and distinct free keys', () => {
    expect(LINK_TOOLS.map((t) => t.id)).toEqual(['bridge', 'road', 'rail', 'maglev', 'removeLink']);
    expect(TOOL_KEYS.bridge).toBe('x');
    const keys = Object.values(TOOL_KEYS);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe('powerSummary and HUD visibility', () => {
  it('hides power HUD in classic, daily, and non-nuclear arcade', () => {
    expect(showsPowerHud(newGame(1))).toBe(false);
    expect(showsPowerHud(newGame(1, { mode: 'daily', daily: true }))).toBe(false);
    expect(showsPowerHud(newGame(1, { mode: 'arcade', levelId: 1 }))).toBe(false);
    expect(showsPowerHud(newGame(1, { mode: 'free' }))).toBe(true);
    expect(showsPowerHud(newGame(1, { mode: 'endless' }))).toBe(true);
    expect(arcadeNuclearHud(newGame(1, { mode: 'free' }))).toBe(false);
    expect(arcadeNuclearHud(newGame(1, { mode: 'arcade', levelId: 6 }))).toBe(false);
  });

  it('stays hidden until a power building or user exists, then reports shortage and leak countdown', () => {
    const s0 = free();
    expect(powerSummary(s0)).toBeNull();

    // Place a Hab Block (uses 2 power) with no generator -> short!
    const grass = Object.values(s0.cells).find((c) => !c.locked && c.terrain === 'grass' && !c.building)!;
    const s1 = placeAny(s0, 'habspire', grass).state;
    const p1 = powerSummary(s1);
    expect(p1).not.toBeNull();
    expect(p1!.made).toBe(0);
    expect(p1!.used).toBe(2);
    expect(p1!.short).toBe(true);

    // Add a Coal Plant (makes 4 power) -> no longer short.
    const grass2 = Object.values(s1.cells).find((c) => !c.locked && c.terrain === 'grass' && !c.building && key(c) !== key(grass))!;
    const s2 = placeAny(s1, 'coalplant', grass2).state;
    const p2 = powerSummary(s2)!;
    expect(p2.made).toBe(4);
    expect(p2.used).toBe(2);
    expect(p2.short).toBe(false);

    // Leak countdown is carried through when set.
    const p3 = powerSummary({ ...s2, leakIn: 3 })!;
    expect(p3.leakIn).toBe(3);
    expect(p3.title).toContain('Leak in 3 turns');
  });

  it('formats coin cost labels for free vs non-free modes', () => {
    const f = free();
    expect(linkCostLabel(f, 'road')).toBe('');
    expect(linkCostLabel(f, 'maglev')).toBe('');
    const e = newGame(1, { mode: 'endless' });
    expect(linkCostLabel(e, 'road')).toBe('1');
    expect(linkCostLabel(e, 'rail')).toBe('1');
    expect(linkCostLabel(e, 'maglev')).toBe('4+');
  });
});

describe('bridgeCostBetween uses bridgeSea', () => {
  it('supports long (>3 sea hex) bridges in free build', () => {
    const s0 = free();
    const s1 = raiseIsland(s0, { q: 14, r: 0 }, 'natural').state;
    const isl0 = Object.values(s1.cells).filter((c) => (c.islandId ?? 0) === 0 && c.terrain !== 'water');
    const isl1 = Object.values(s1.cells).filter((c) => c.islandId === 1 && c.terrain !== 'water');
    const pair = isl0.flatMap((a) => isl1.map((b) => ({ a, b }))).find(({ a, b }) => {
      const sea = bridgeSea(s1, a, b);
      return sea !== null && sea.length > 3;
    });
    expect(pair).toBeDefined();
    expect(bridgeCostBetween(s1, pair!.a, pair!.b)).toBe(0);
  });
});

describe('nuclear tutorials', () => {
  it('includes the 4 new one-time tutorials and updates bridges text', async () => {
    vi.stubGlobal('window', { addEventListener: () => {} });
    const { HELP_KEYS, tutorialById } = await import('../src/ui/tutorials');
    for (const id of ['bridges-long', 'transit', 'power', 'islands-special']) {
      expect(tutorialById(id), id).toBeDefined();
    }
    expect(tutorialById('bridges')!.text).toContain('any direction');
    expect(tutorialById('bridges')!.text).not.toMatch(/straight line 1/);
    for (const keyHint of ['1\u20137 age', 'X bridge', 'O road', 'L railway', 'V maglev', 'C remove link', 'I island']) {
      expect(HELP_KEYS).toContain(keyHint);
    }
    vi.unstubAllGlobals();
  });
});
