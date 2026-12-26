// The title screen: a carved wooden ship's sign and engraved brass plates on a hanging walnut board.
import { version } from '../../package.json';
import { DISTRICTS } from '../core';
import { PRESET_LABELS } from '../render/graphics';
import type { TitleInfo } from './api';
import { esc } from './dom';
import './title.css';

export type MenuName = 'main' | 'quick' | 'collection';

export interface MenuItem {
  key: string;
  label: string;
  sub: string;
  icon: string;
  /** The data-* attribute that says what the button does. */
  attr: string;
  badge?: string;
  hidden?: boolean;
}

/** "Continue (Level 4)" reads as "Continue" over a small "Level 4". */
function continueSub(label = 'Continue'): string {
  const inner = /^Continue \((.+)\)$/.exec(label)?.[1];
  return inner ?? (label === 'Continue' ? 'Your island' : label);
}

/** What each menu offers. The first shown item of a menu is its primary one. */
export function titleMenus(info: TitleInfo): Record<MenuName, MenuItem[]> {
  const act = (name: string): string => `data-act="${name}"`;
  const mode = (name: string): string => `data-mode="${name}"`;
  const back: MenuItem = { key: 'back', label: 'Back', sub: 'Main menu', icon: '', attr: 'data-back' };
  const earned = info.achievements.filter((a) => a.earned).length;

  const main: MenuItem[] = [
    { key: 'campaign', label: 'Campaign', sub: info.hasCampaign ? info.campaignLabel ?? 'Back to your islands' : 'Five islands, four rivals', icon: '', attr: act('campaign') },
    { key: 'arcade', label: 'Arcade', sub: '35 levels, 12 riddles, 7 storms', icon: '', attr: act('arcade') },
    { key: 'quick', label: 'Quick play', sub: 'One island, endless, or free', icon: '', attr: 'data-sub="quick"' },
    { key: 'collection', label: 'Collection', sub: 'Cards, awards, districts', icon: '', attr: 'data-sub="collection"' },
    { key: 'gfx', label: 'Settings', sub: `Graphics: ${PRESET_LABELS[info.graphics.preset]}`, icon: '', attr: act('gfx') },
  ];
  if (info.canContinue) {
    main.unshift({ key: 'continue', label: 'Continue', sub: continueSub(info.continueLabel), icon: '', attr: act('continue') });
  }

  const quick: MenuItem[] = [
    { key: 'random', label: 'New island', sub: 'A fresh island to fill', icon: '', attr: mode('random') },
    { key: 'daily', label: 'Daily island', sub: 'Same island for all', icon: '', attr: mode('daily') },
    {
      key: 'endless',
      label: info.hasEndlessRun ? 'My endless run' : 'Endless',
      sub: info.hasEndlessRun ? 'Resume run' : 'Last as many seasons as you can',
      icon: '',
      attr: mode('endless'),
    },
  ];
  if (info.hasEndlessRun) quick.push({ key: 'endless-new', label: 'New endless', sub: 'Start over', icon: '', attr: mode('endless-new') });
  quick.push({
    key: 'free',
    label: info.hasFreeTown ? 'My free town' : 'Free build',
    sub: info.hasFreeTown ? 'Build at your own pace' : 'Build with no limits',
    icon: '',
    attr: mode('free'),
  });
  if (info.hasFreeTown) quick.push({ key: 'free-new', label: 'New free town', sub: 'Start over', icon: '', attr: mode('free-new') });
  quick.push(back);

  const collection: MenuItem[] = [
    { key: 'cards', label: 'Cards', sub: 'Every building', icon: '', attr: act('cards') },
    { key: 'ach', label: 'Achievements', sub: 'Awards earned', icon: '', attr: act('ach'), badge: `${earned}/${info.achievements.length}` },
    { key: 'districts', label: 'District Book', sub: 'Formed districts', icon: '', attr: act('districts'), badge: `${info.districts.length}/${DISTRICTS.length}` },
    back,
  ];

  return { main, quick, collection };
}

const TITLES: Record<MenuName, string> = { main: 'Main menu', quick: 'Quick play', collection: 'Collection' };

function itemHtml(item: MenuItem, i: number, primary: boolean): string {
  const name = [item.label, item.badge?.replace('/', ' of '), item.sub].filter(Boolean).join(', ');
  return (
    `<button type="button" class="gtl-item fr-plate${primary ? ' primary' : ''}" ${item.attr} data-key="${item.key}" style="--i:${i}"` +
    ` aria-label="${esc(name)}" title="${esc(item.sub)}"${item.hidden ? ' hidden' : ''}>` +
    `<span class="gtl-name">${esc(item.label)}</span>` +
    (item.badge ? `<span class="gtl-badge">${esc(item.badge)}</span>` : '') +
    `</button>`
  );
}

/** All menus are in the page at once, stacked in one place; only the open one is visible. */
export function menuHtml(info: TitleInfo): string {
  return Object.entries(titleMenus(info))
    .map(([name, items]) => {
      const first = items.find((it) => !it.hidden);
      return (
        `<div class="gtl-menu${name === 'main' ? ' on' : ''}" data-menu="${name}" role="group" aria-label="${TITLES[name as MenuName]}">` +
        items.map((it, i) => itemHtml(it, i, it === first)).join('') +
        `</div>`
      );
    })
    .join('');
}

export function footHtml(info: TitleInfo): string {
  const score = (label: string, v: number): string => (v > 0 ? `<span>${label} <b>${v}</b></span>` : '');
  return score('Best', info.bestOverall) + score('Today', info.bestToday) + `<span>v${esc(version)}</span>`;
}

/** Pages that sit on top of the title and take the keys. */
const OVERLAYS = '.gt-settings-layer.show, .gt-story-layer.show, .gt-level-layer.show, .gt-chest-layer.show';

const SIGN_CREST = `<svg class="gtl-emblem" viewBox="0 0 84 62" aria-hidden="true">
  <defs>
    <linearGradient id="gtl-b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f8e4a8"/><stop offset="0.55" stop-color="#d8a84e"/><stop offset="1" stop-color="#7c5418"/></linearGradient>
    <linearGradient id="gtl-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8ca450"/><stop offset="1" stop-color="#4e622a"/></linearGradient>
  </defs>
  <polygon points="42,4 74,20 74,42 42,58 10,42 10,20" fill="#2a1c10" stroke="url(#gtl-b)" stroke-width="3.2"/>
  <polygon points="42,10 66,22 66,38 42,50 18,38 18,22" fill="url(#gtl-g)" stroke="#2a1a0c" stroke-width="1.5"/>
  <polygon points="42,15 58,23 58,35 42,43 26,35 26,23" fill="#1c3c4a" opacity="0.22"/>
  <path d="M35 37V22l7-6 7 6v15z" fill="url(#gtl-b)" stroke="#2b1908" stroke-width="1.5"/>
  <path d="M32 23l10-9 10 9" fill="none" stroke="#f8e4a8" stroke-width="2.4" stroke-linejoin="round"/>
  <rect x="40" y="29" width="4" height="8" fill="#2a1a0c"/>
  <circle cx="42" cy="11" r="2.2" fill="#fff0b8"/>
</svg>`;

export class TitleScreen {
  private menus: HTMLElement;
  private foot: HTMLElement;
  private open: MenuName = 'main';
  private seen = false;

  constructor(private layer: HTMLElement) {
    layer.innerHTML =
      `<div class="gtl">` +
      `<div class="gtl-col">` +
      `<h1 class="gtl-sign" aria-label="Grid Town, islands, bridges, seven ages">` +
      SIGN_CREST +
      `<span class="gtl-title-wrap">` +
      `<span class="gtl-title" data-text="Grid Town">Grid Town</span>` +
      `<span class="gtl-subline">Islands \u00b7 Bridges \u00b7 Seven Ages</span>` +
      `</span>` +
      `</h1>` +
      `<div class="gtl-chains" aria-hidden="true"><span></span><span></span></div>` +
      `<nav class="gtl-board" aria-label="Game menu"><div class="gtl-menus"></div></nav>` +
      `</div>` +
      `<div class="gtl-foot fr-plate" data-slot="best"></div>` +
      `</div>`;
    this.menus = layer.querySelector<HTMLElement>('.gtl-menus')!;
    this.foot = layer.querySelector<HTMLElement>('.gtl-foot')!;
    layer.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('.gtl-item');
      if (b?.dataset.sub) this.go(b.dataset.sub as MenuName);
      else if (b?.hasAttribute('data-back')) this.back();
    });
    window.addEventListener('keydown', this.onKey, true);
  }

  /** `fresh`: the title is appearing, as opposed to being redrawn while already on screen. */
  render(info: TitleInfo, fresh: boolean): void {
    if (fresh) this.open = 'main';
    const had = this.menus.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.key : undefined;
    this.menus.innerHTML = menuHtml(info);
    this.showMenu();
    this.foot.innerHTML = footHtml(info);
    this.layer.classList.remove('gtl-enter', 'gtl-return');
    if (fresh) {
      void this.layer.offsetWidth;
      this.layer.classList.add(this.seen ? 'gtl-return' : 'gtl-enter');
      this.seen = true;
    } else if (had) this.focus(had);
  }

  /** First click on a "new" button that would delete a save: ask on the button itself. */
  arm(button: HTMLElement): void {
    button.classList.add('armed');
    const text = button.dataset.mode === 'endless-new' ? 'Replace run?' : 'Replace town?';
    button.setAttribute('aria-label', `${text} Press again to confirm`);
    button.querySelector('.gtl-name')!.textContent = text;
  }

  private items(): HTMLButtonElement[] {
    return [...this.menus.querySelectorAll<HTMLButtonElement>(`[data-menu="${this.open}"] .gtl-item:not([hidden])`)];
  }

  private focus(key: string): void {
    this.items().find((b) => b.dataset.key === key)?.focus({ preventScroll: true });
  }

  private showMenu(): void {
    for (const m of this.menus.querySelectorAll<HTMLElement>('.gtl-menu')) m.classList.toggle('on', m.dataset.menu === this.open);
  }

  private go(name: MenuName): void {
    for (const b of this.menus.querySelectorAll<HTMLElement>('.armed')) this.disarm(b);
    this.open = name;
    this.layer.classList.remove('gtl-enter', 'gtl-return');
    this.showMenu();
    this.items()[0]?.focus({ preventScroll: true });
  }

  private disarm(b: HTMLElement): void {
    const endless = b.dataset.mode === 'endless-new';
    b.classList.remove('armed');
    b.querySelector('.gtl-name')!.textContent = endless ? 'New endless' : 'New free town';
    b.setAttribute('aria-label', `${endless ? 'New endless' : 'New free town'}, Start over`);
  }

  private back(): void {
    const from = this.open;
    this.go('main');
    this.focus(from);
  }

  private onKey = (e: KeyboardEvent): void => {
    if (!this.layer.classList.contains('show') || e.altKey || e.ctrlKey || e.metaKey) return;
    if (this.layer.parentElement?.querySelector(OVERLAYS)) return;
    const items = this.items();
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const step = e.key === 'ArrowDown' ? 1 : -1;
      const i = items.indexOf(document.activeElement as HTMLButtonElement);
      const next = i < 0 ? (step > 0 ? 0 : items.length - 1) : (i + step + items.length) % items.length;
      items[next]?.focus({ preventScroll: true });
    } else if (e.key === 'Escape' && this.open !== 'main') {
      this.back();
    } else if (e.key === 'Enter' && !e.repeat && (e.target === this.layer || e.target === document.body)) {
      items[0]?.click();
    } else return;
    e.preventDefault();
    e.stopPropagation();
  };
}
