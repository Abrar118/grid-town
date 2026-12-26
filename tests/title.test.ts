import { beforeAll, describe, expect, it, vi } from 'vitest';
import { DEFAULT_GRAPHICS } from '../src/render/graphics';
import type { TitleInfo } from '../src/ui/api';

// The menu is plain strings; only ui/dom.ts wants a window when it loads.
let title: typeof import('../src/ui/title');
beforeAll(async () => {
  vi.stubGlobal('window', { addEventListener: () => {} });
  title = await import('../src/ui/title');
});

const info = (over: Partial<TitleInfo> = {}): TitleInfo => ({
  canContinue: false,
  hasFreeTown: false,
  hasEndlessRun: false,
  bestOverall: 0,
  bestToday: 0,
  districts: [],
  unlocked: [],
  achievements: [{ id: 'a', name: 'A', text: '', earned: true }, { id: 'b', name: 'B', text: '', earned: false }],
  graphics: DEFAULT_GRAPHICS,
  ...over,
});
const keys = (i: TitleInfo, menu: 'main' | 'quick' | 'collection'): string[] =>
  title.titleMenus(i)[menu].filter((it) => !it.hidden).map((it) => it.key);

describe('title menu', () => {
  it('lists Continue first only with a saved run', () => {
    expect(keys(info(), 'main')).toEqual(['campaign', 'arcade', 'quick', 'free', 'collection', 'gfx']);
    const saved = info({ canContinue: true, continueLabel: 'Continue (Level 4)' });
    expect(keys(saved, 'main')[0]).toBe('continue');
    expect(title.titleMenus(saved).main[0].sub).toBe('Level 4');
  });

  it('keeps every clickable value in the page, open menu or not', () => {
    const html = title.menuHtml(info({ canContinue: true, hasEndlessRun: true, hasFreeTown: true }));
    for (const a of ['campaign', 'arcade', 'continue', 'ach', 'districts', 'cards', 'gfx']) expect(html).toContain(`data-act="${a}"`);
    for (const m of ['random', 'daily', 'endless', 'endless-new', 'free', 'free-new']) expect(html).toContain(`data-mode="${m}"`);
  });

  it('always offers Free build, worded for players with or without a saved town', () => {
    expect(keys(info(), 'quick')).toEqual(['random', 'daily', 'endless', 'free', 'back']);
    const freshFree = title.titleMenus(info()).quick.find((it) => it.key === 'free')!;
    expect(freshFree.label).toBe('Free build');
    expect(freshFree.hidden).toBeFalsy();
    expect(title.menuHtml(info())).not.toContain('data-mode="free-new"');
    const savedFree = title.titleMenus(info({ hasFreeTown: true })).quick.find((it) => it.key === 'free')!;
    expect(savedFree.label).toBe('My free town');
    expect(keys(info({ hasFreeTown: true }), 'quick')).toContain('free-new');
  });

  it('describes the campaign and counts the collection', () => {
    expect(title.titleMenus(info()).main[0].sub).toBe('Five islands, four rivals');
    expect(title.titleMenus(info({ hasCampaign: true, campaignLabel: 'Year 2' })).main[0].sub).toBe('Year 2');
    expect(title.titleMenus(info()).collection[1].badge).toBe('1/2');
  });

  it('shows best scores only when there are any', () => {
    expect(title.footHtml(info())).not.toContain('Best');
    expect(title.footHtml(info({ bestOverall: 90 }))).toContain('Best <b>90</b>');
    expect(title.footHtml(info({ bestOverall: 90 }))).not.toContain('Today');
  });
});
