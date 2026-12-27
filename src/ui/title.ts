// The title screen: Toybox offset logo and chunky navy-outlined block buttons over the live islands.
import { version } from '../../package.json';
import { DISTRICTS } from '../core';
import { PRESET_LABELS } from '../render/graphics';
import { exitApp } from '../shell';
import type { TitleInfo } from './api';
import { esc } from './dom';
import './title.css';

export type MenuName = 'main' | 'quick' | 'free' | 'collection';

export interface MenuItem {
  key: string;
  label: string;
  sub: string;
  icon: string;
  /** The data-* attribute that says what the button does. */
  attr: string;
  badge?: string;
  hidden?: boolean;
  tone?: 'hero' | 'green' | 'sky';
}

const ICO = {
  continue: `<svg viewBox="0 0 24 24" class="gtl-ico" aria-hidden="true"><path d="M6.5 4.2a1.8 1.8 0 0 1 2.7-1.5l11.2 7.8a1.8 1.8 0 0 1 0 3L9.2 21.3a1.8 1.8 0 0 1-2.7-1.5z" fill="#162E4E"/></svg>`,
  campaign: `<svg viewBox="0 0 24 24" class="gtl-ico" aria-hidden="true"><rect x="4" y="3" width="3.5" height="18.5" rx="1.7" fill="#162E4E"/><path d="M7.5 4h11.8a1 1 0 0 1 .8 1.6l-2.6 3.9 2.6 3.9a1 1 0 0 1-.8 1.6H7.5z" fill="#E6392E" stroke="#162E4E" stroke-width="2" stroke-linejoin="round"/></svg>`,
  arcade: `<svg viewBox="0 0 24 24" class="gtl-ico" aria-hidden="true"><path d="M3.5 18L2 7l5.5 4.5L12 4.5l4.5 7L22 7l-1.5 11a1.5 1.5 0 0 1-1.5 1.3H5A1.5 1.5 0 0 1 3.5 18z" fill="#FFD426" stroke="#162E4E" stroke-width="2.1" stroke-linejoin="round"/><rect x="4" y="18.2" width="16" height="3" rx="1.2" fill="#162E4E"/></svg>`,
  quick: `<svg viewBox="0 0 24 24" class="gtl-ico" aria-hidden="true"><path d="M13.8 2L4.5 13.4h6.3L9.8 22l9.7-11.6h-6.4z" fill="#2BA8FF" stroke="#162E4E" stroke-width="2.1" stroke-linejoin="round"/></svg>`,
  free: `<svg viewBox="0 0 24 24" class="gtl-ico" aria-hidden="true"><rect x="3" y="12.5" width="8.5" height="8.5" rx="2" fill="#57D145" stroke="#162E4E" stroke-width="2"/><rect x="12.5" y="12.5" width="8.5" height="8.5" rx="2" fill="#FFD426" stroke="#162E4E" stroke-width="2"/><rect x="7.8" y="3.2" width="8.5" height="8.5" rx="2" fill="#2BA8FF" stroke="#162E4E" stroke-width="2"/></svg>`,
  collection: `<svg viewBox="0 0 24 24" class="gtl-ico" aria-hidden="true"><rect x="3" y="3" width="8" height="8" rx="2" fill="#FFFFFF" stroke="#162E4E" stroke-width="2"/><rect x="13" y="3" width="8" height="8" rx="2" fill="#FFD426" stroke="#162E4E" stroke-width="2"/><rect x="3" y="13" width="8" height="8" rx="2" fill="#57D145" stroke="#162E4E" stroke-width="2"/><rect x="13" y="13" width="8" height="8" rx="2" fill="#FFFFFF" stroke="#162E4E" stroke-width="2"/></svg>`,
  gfx: `<svg viewBox="0 0 24 24" class="gtl-ico" aria-hidden="true"><path d="M9.7 2.5h4.6l.8 2.8a7.4 7.4 0 0 1 1.9 1.1l2.8-.9 2.3 4-2.1 1.9a7.8 7.8 0 0 1 0 2.2l2.1 1.9-2.3 4-2.8-.9a7.4 7.4 0 0 1-1.9 1.1l-.8 2.8H9.7l-.8-2.8a7.4 7.4 0 0 1-1.9-1.1l-2.8.9-2.3-4L4 13.6a7.8 7.8 0 0 1 0-2.2L1.9 9.5l2.3-4 2.8.9a7.4 7.4 0 0 1 1.9-1.1z" fill="#FFFFFF" stroke="#162E4E" stroke-width="2" stroke-linejoin="round"/><circle cx="12" cy="12" r="3.4" fill="#162E4E"/></svg>`,
  exit: `<svg viewBox="0 0 24 24" class="gtl-ico" aria-hidden="true"><path d="M13 3H5.5A1.5 1.5 0 0 0 4 4.5v15A1.5 1.5 0 0 0 5.5 21H13" fill="none" stroke="#162E4E" stroke-width="2.4" stroke-linecap="round"/><path d="M10 9.5h5.5V6l6 6-6 6v-3.5H10z" fill="#E6392E" stroke="#162E4E" stroke-width="2" stroke-linejoin="round"/></svg>`,
  credits: `<svg viewBox="0 0 24 24" class="gtl-ico" aria-hidden="true"><path d="M12 2.8l2.8 5.8 6.3.9-4.6 4.4 1.1 6.3-5.6-3-5.6 3 1.1-6.3-4.6-4.4 6.3-.9z" fill="#FFD426" stroke="#162E4E" stroke-width="2" stroke-linejoin="round"/></svg>`,
  back: `<svg viewBox="0 0 24 24" class="gtl-ico" aria-hidden="true"><path d="M10.5 5L3.5 12l7 7v-4.2h9.5v-5.6h-9.5z" fill="#162E4E"/></svg>`,
};

/** "Continue (Level 4)" reads as "Continue" over a small "Level 4". */
function continueSub(label = 'Continue'): string {
  const inner = /^Continue \((.+)\)$/.exec(label)?.[1];
  return inner ?? (label === 'Continue' ? 'Your island' : label);
}

/** What each menu offers. The first shown item of a menu is its primary one. */
export function titleMenus(info: TitleInfo): Record<MenuName, MenuItem[]> {
  const act = (name: string): string => `data-act="${name}"`;
  const mode = (name: string): string => `data-mode="${name}"`;
  const back: MenuItem = { key: 'back', label: 'Back', sub: 'Main menu', icon: ICO.back, attr: 'data-back', tone: 'sky' };
  const earned = info.achievements.filter((a) => a.earned).length;

  const main: MenuItem[] = [
    { key: 'campaign', label: 'Campaign', sub: info.hasCampaign ? info.campaignLabel ?? 'Back to your islands' : 'Five islands, four rivals', icon: ICO.campaign, attr: act('campaign') },
    { key: 'arcade', label: 'Arcade', sub: '35 levels, 12 riddles, 7 storms', icon: ICO.arcade, attr: act('arcade') },
    { key: 'quick', label: 'Quick play', sub: 'One island or endless', icon: ICO.quick, attr: 'data-sub="quick"' },
    {
      key: 'free',
      label: 'Free build',
      sub: info.hasFreeTown ? 'Continue or start over' : 'Build with no limits',
      icon: ICO.free,
      attr: info.hasFreeTown ? 'data-sub="free"' : mode('free'),
      tone: 'green',
    },
    { key: 'collection', label: 'Collection', sub: 'Cards, awards, districts', icon: ICO.collection, attr: 'data-sub="collection"', tone: 'sky' },
    { key: 'gfx', label: 'Settings', sub: `Graphics: ${PRESET_LABELS[info.graphics.preset]}`, icon: ICO.gfx, attr: act('gfx'), tone: 'sky' },
  ];
  main.push({ key: 'credits', label: 'Credits', sub: 'Who and what made this', icon: ICO.credits, attr: act('credits'), tone: 'sky' });
  if (info.canExit) main.push({ key: 'exit', label: 'Exit game', sub: 'Your game is saved', icon: ICO.exit, attr: act('exit'), tone: 'sky' });
  if (info.canContinue) {
    main.unshift({ key: 'continue', label: 'Continue', sub: continueSub(info.continueLabel), icon: ICO.continue, attr: act('continue'), tone: 'hero' });
  }

  const quick: MenuItem[] = [
    { key: 'random', label: 'New island', sub: 'A fresh island to fill', icon: ICO.quick, attr: mode('random'), tone: 'hero' },
    { key: 'daily', label: 'Daily island', sub: 'Same island for all', icon: ICO.arcade, attr: mode('daily') },
    {
      key: 'endless',
      label: info.hasEndlessRun ? 'My endless run' : 'Endless',
      sub: info.hasEndlessRun ? 'Resume run' : 'Last as many seasons as you can',
      icon: ICO.campaign,
      attr: mode('endless'),
    },
  ];
  if (info.hasEndlessRun) quick.push({ key: 'endless-new', label: 'New endless', sub: 'Start over', icon: '', attr: mode('endless-new') });
  quick.push(back);

  // Only reached with a saved town; without one, Free build starts straight away.
  const free: MenuItem[] = info.hasFreeTown
    ? [
        { key: 'free', label: 'Continue my town', sub: 'Build at your own pace', icon: ICO.free, attr: mode('free'), tone: 'green' },
        { key: 'free-new', label: 'New free town', sub: 'Start over', icon: '', attr: mode('free-new') },
        back,
      ]
    : [];

  const collection: MenuItem[] = [
    { key: 'cards', label: 'Cards', sub: 'Every building', icon: ICO.collection, attr: act('cards'), tone: 'hero' },
    { key: 'ach', label: 'Achievements', sub: 'Awards earned', icon: ICO.arcade, attr: act('ach'), badge: `${earned}/${info.achievements.length}` },
    { key: 'districts', label: 'District Book', sub: 'Formed districts', icon: ICO.free, attr: act('districts'), badge: `${info.districts.length}/${DISTRICTS.length}` },
    back,
  ];

  return { main, quick, free, collection };
}

const TITLES: Record<MenuName, string> = { main: 'Main menu', quick: 'Quick play', free: 'Free build', collection: 'Collection' };

function itemHtml(item: MenuItem, i: number, primary: boolean): string {
  const name = [item.label, item.badge?.replace('/', ' of '), item.sub].filter(Boolean).join(', ');
  const toneCls = primary && !item.tone ? ' hero' : item.tone ? ` ${item.tone}` : '';
  return (
    `<button type="button" class="gtl-item${primary ? ' primary' : ''}${toneCls}" ${item.attr} data-key="${item.key}" style="--i:${i}"` +
    ` aria-label="${esc(name)}" title="${esc(item.sub)}"${item.hidden ? ' hidden' : ''}>` +
    (item.icon ? item.icon : '') +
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
const OVERLAYS = '.gt-settings-layer.show, .gt-story-layer.show, .gt-level-layer.show, .gt-chest-layer.show, .gt-splash.show';

const LOGO_EMBLEM = `<svg viewBox="0 0 52 54" class="gtl-emblem" aria-hidden="true">
  <polygon points="26,7.5 45.5,18.8 45.5,41.2 26,52.5 6.5,41.2 6.5,18.8" fill="#162E4E"/>
  <polygon points="26,2.5 45.5,13.8 45.5,36.2 26,47.5 6.5,36.2 6.5,13.8" fill="#57D145" stroke="#162E4E" stroke-width="3.6" stroke-linejoin="round"/>
  <polygon points="26,4.5 43.5,14.8 43.5,29.5 26,39.5 8.5,29.5 8.5,14.8" fill="#6EE05C"/>
  <path d="M15 23.5L26 13.5l11 10v10.5H15z" fill="#FFFFFF" stroke="#162E4E" stroke-width="3" stroke-linejoin="round"/>
  <path d="M12.5 24.5L26 12l13.5 12.5h-4L26 15.8l-9.5 8.7z" fill="#FFD426" stroke="#162E4E" stroke-width="2.5" stroke-linejoin="round"/>
  <rect x="22.5" y="25.5" width="7" height="8.5" rx="1.5" fill="#E6392E" stroke="#162E4E" stroke-width="2"/>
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
      `<h1 class="gtl-logo" aria-label="Grid Town">` +
      LOGO_EMBLEM +
      `<span class="gtl-words"><span class="gtl-grid-word">Grid</span><span class="gtl-town-word">Town</span></span>` +
      `</h1>` +
      `<nav class="gtl-board" aria-label="Game menu"><div class="gtl-menus"></div></nav>` +
      `</div>` +
      `<div class="gtl-foot" data-slot="best"></div>` +
      `</div>`;
    this.menus = layer.querySelector<HTMLElement>('.gtl-menus')!;
    this.foot = layer.querySelector<HTMLElement>('.gtl-foot')!;
    layer.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('.gtl-item');
      if (b?.dataset.sub) this.go(b.dataset.sub as MenuName);
      else if (b?.hasAttribute('data-back')) this.back();
      else if (b?.dataset.act === 'exit') exitApp();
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
