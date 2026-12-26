import { beforeAll, describe, expect, it, vi } from 'vitest';
import { LEVELS, RELICS, RIDDLES } from '../src/core';
import type { RelicId } from '../src/core/types';
import { minimapSvg } from '../src/ui/minimap';
import { relicIcon } from '../src/ui/relic-icons';

describe('arcade rewards UI', () => {
  let arcade: typeof import('../src/ui/arcade');
  let modals: typeof import('../src/ui/modals');
  beforeAll(async () => {
    // ui/dom listens for window resizes as soon as it loads.
    vi.stubGlobal('window', { addEventListener() {} });
    arcade = await import('../src/ui/arcade');
    modals = await import('../src/ui/modals');
  });

  it('draws an icon for every relic', () => {
    for (const id of Object.keys(RELICS) as RelicId[]) {
      const svg = relicIcon(id, 40);
      expect(svg).toContain('viewBox="0 0 32 32" width="40"');
      expect(svg).toContain('aria-hidden="true"');
      expect(svg).not.toContain('undefined');
    }
  });

  it('draws the island of every level and riddle, with its special hexes', () => {
    for (const lvl of [...LEVELS, ...RIDDLES]) {
      const svg = minimapSvg(lvl.seeds?.[0] ?? lvl.id, lvl);
      expect(svg).toContain('<polygon');
      expect(svg).not.toMatch(/NaN|Infinity|undefined/);
      expect(svg.match(/<circle/g)?.length ?? 0).toBe(lvl.marvels?.length ?? 0);
    }
  });

  it('keeps two relics, dropping the oldest', () => {
    expect(arcade.pickRelic([], 'purse')).toEqual(['purse']);
    expect(arcade.pickRelic(['purse', 'compass'], 'quill')).toEqual(['compass', 'quill']);
    expect(arcade.pickRelic(['purse', 'compass'], 'purse')).toEqual(['compass']);
  });

  it('picks the loss tip from the first unfinished goal, else the score', () => {
    const goals = [{ type: 'grow', count: 2 }, { type: 'minBridges', count: 1 }] as const;
    expect(modals.loseTip([...goals], [true, false])).toContain('bridge');
    expect(modals.loseTip([...goals], [false, false])).toContain('grow');
    expect(modals.loseTip([...goals], [true, true])).toBe(modals.loseTip([], []));
  });
});
