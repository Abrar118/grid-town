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
const keys = (i: TitleInfo, menu: 'main' | 'quick' | 'free' | 'collection'): string[] =>
  title.titleMenus(i)[menu].filter((it) => !it.hidden).map((it) => it.key);

describe('title menu', () => {
  it('lists Continue first only with a saved run', () => {
    expect(keys(info(), 'main')).toEqual(['campaign', 'arcade', 'quick', 'free', 'collection', 'gfx', 'credits']);
    const saved = info({ canContinue: true, continueLabel: 'Continue (Level 4)' });
    expect(keys(saved, 'main')[0]).toBe('continue');
    expect(title.titleMenus(saved).main[0].sub).toBe('Level 4');
  });

  it('keeps every clickable value in the page, open menu or not', () => {
    const html = title.menuHtml(info({ canContinue: true, hasEndlessRun: true, hasFreeTown: true }));
    for (const a of ['campaign', 'arcade', 'continue', 'ach', 'districts', 'cards', 'gfx', 'credits']) expect(html).toContain(`data-act="${a}"`);
    for (const m of ['random', 'daily', 'endless', 'endless-new', 'free', 'free-new']) expect(html).toContain(`data-mode="${m}"`);
  });

  it('starts Free build straight away without a saved town', () => {
    const main = title.titleMenus(info()).main.find((it) => it.key === 'free')!;
    expect(main.attr).toBe('data-mode="free"');
    expect(keys(info(), 'free')).toEqual([]);
    expect(keys(info(), 'quick')).toEqual(['random', 'daily', 'endless', 'back']);
    expect(title.menuHtml(info())).not.toContain('data-mode="free-new"');
  });

  it('asks Continue or New once a free town is saved', () => {
    const saved = info({ hasFreeTown: true });
    expect(title.titleMenus(saved).main.find((it) => it.key === 'free')!.attr).toBe('data-sub="free"');
    expect(keys(saved, 'free')).toEqual(['free', 'free-new', 'back']);
  });

  it('offers Exit game only in the desktop app', () => {
    expect(keys(info(), 'main')).not.toContain('exit');
    expect(keys(info({ canExit: true }), 'main').at(-1)).toBe('exit');
  });

  it('describes the campaign and counts the collection', () => {
    expect(title.titleMenus(info()).main[0].sub).toBe('Five islands, four rivals');
    expect(title.titleMenus(info({ hasCampaign: true, campaignLabel: 'Year 2' })).main[0].sub).toBe('Year 2');
    expect(title.titleMenus(info()).collection[1].badge).toBe('1/2');
  });

  it('credits NVIDIA on the Credits page, and only in a DLSS build', async () => {
    const { creditsHtml } = await import('../src/ui/collection');
    expect(creditsHtml()).not.toContain('NVIDIA');
    vi.stubEnv('VITE_DLSS', '1');
    expect(creditsHtml()).toContain('NVIDIA DLSS');
    expect(title.footHtml(info())).not.toContain('NVIDIA');
    vi.unstubAllEnvs();
  });

  it('shows no splash without DLSS', async () => {
    const { showSplash } = await import('../src/ui/splash');
    const appendChild = vi.fn();
    showSplash({ appendChild } as unknown as HTMLElement);
    expect(appendChild).not.toHaveBeenCalled();
  });

  it('shows best scores only when there are any', () => {
    expect(title.footHtml(info())).not.toContain('Best');
    expect(title.footHtml(info({ bestOverall: 90 }))).toContain('Best <b>90</b>');
    expect(title.footHtml(info({ bestOverall: 90 }))).not.toContain('Today');
  });
});
