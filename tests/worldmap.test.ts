import { describe, expect, it, vi } from 'vitest';
import type { ArcadeProgress } from '../src/storage';
import type { WorldNode } from '../src/ui/world';
import { chapterLocked, chapterReady, isCurrent, lockReason, pinAria, pinTag, popped, relicsHtml, stepPin } from '../src/ui/worldmap';

// No DOM here: dom.ts only needs window.addEventListener when it loads.
vi.hoisted(() => vi.stubGlobal('window', { addEventListener() {} }));

const progress = (over: Partial<ArcadeProgress> = {}): ArcadeProgress => ({ bestStars: {}, highestUnlocked: 1, fails: {}, chests: [], equipped: [], islands: {}, ...over });
const node = (over: Partial<WorldNode> = {}): WorldNode => ({ type: 'level', id: 1, at: { q: 0, r: 0 }, state: 'open', stars: 0, boss: false, ...over });

describe('world map', () => {
  it('says why a pin is locked', () => {
    expect(lockReason(node({ id: 4 }))).toBe('Beat level 3 first');
    expect(lockReason(node({ type: 'riddle', id: 102 }))).toBe('Beat level 4 first');
    expect(lockReason(node({ type: 'chest', id: 0 }))).toBe('Needs 5 \u2605 in this chapter');
    expect(pinAria(node({ id: 4, state: 'locked' }), progress(), false)).toContain('locked, Beat level 3 first');
  });

  it('tags chests with their price and unbeaten bosses with their storm', () => {
    const p = progress({ bestStars: { 1: 3 } });
    expect(pinTag(node({ type: 'chest', id: 0, state: 'locked' }), p)).toBe('3/5 \u2605');
    expect(pinTag(node({ type: 'chest', id: 0, state: 'open' }), p)).toBe('Open!');
    expect(pinTag(node({ type: 'chest', id: 0, state: 'done' }), p)).toBe('');
    expect(pinTag(node({ id: 5, boss: true, state: 'locked' }), p)).toBe('Old Gale');
    expect(pinTag(node({ id: 5, boss: true, state: 'done', stars: 2 }), p)).toBe('');
  });

  it('marks the current level, chapter locks and ready chests', () => {
    const p = progress({ highestUnlocked: 2, bestStars: { 1: 3, 101: 2 } });
    expect(isCurrent(node({ id: 2 }), p)).toBe(true);
    expect(isCurrent(node({ id: 1, stars: 3 }), p)).toBe(false);
    expect([chapterLocked(p, 1), chapterLocked(p, 2)]).toEqual([false, true]);
    expect(chapterReady(p, 1)).toBe(true);
    expect(chapterReady({ ...p, chests: [0] }, 1)).toBe(false);
    const oldDone = progress({ highestUnlocked: 30, bestStars: { 30: 1 } });
    expect(chapterLocked(oldDone, 7)).toBe(false);
    expect(isCurrent(node({ id: 31 }), oldDone)).toBe(true);
    expect(isCurrent(node({ id: 30, stars: 1 }), oldDone)).toBe(false);
  });

  it('pops on unlock or more stars, and walks the pins without running off', () => {
    expect(popped(node({ state: 'locked' }), node())).toBe(true);
    expect(popped(node({ stars: 1 }), node({ stars: 2 }))).toBe(true);
    expect(popped(node(), node())).toBe(false);
    expect([stepPin(0, 'arrowleft', 9), stepPin(0, 'arrowdown', 9), stepPin(8, 'arrowright', 9)]).toEqual([0, 1, 8]);
  });

  it('lists owned relics, or says how to get them', () => {
    expect(relicsHtml(progress())).toContain('No relics yet: open chests');
    const html = relicsHtml(progress({ chests: [0], equipped: ['purse'] }));
    expect(html).toContain('gt-wm-relic on');
    expect(html).toContain('Traveller&#39;s Purse: Start each level');
  });
});
