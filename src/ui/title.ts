// The title screen: a logo and a game menu over the living 3D world. Modals owns the layer and what
// the data-act / data-mode buttons do; this class draws them, swaps sub menus and handles the keys.
import { version } from '../../package.json';
import { DISTRICTS } from '../core';
import { PRESET_LABELS } from '../render/graphics';
import type { TitleInfo } from './api';
import { ICON, esc } from './dom';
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
  /** In the page for scripts to click, but not offered to the player. */
  hidden?: boolean;
}

const line = (d: string): string =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;

const ICONS = {
  play: line('<path d="M8 5.5v13l11-6.500z" fill="currentColor"/>'),
  flag: line('<path d="M5 21V4"/><path d="M5 4.500c5-2.500 8 2.500 14 0v9c-6 2.500-9-2.500-14 0z" fill="currentColor"/>'),
  star: line('<path d="M12 3l2.700 5.700 6.200.800-4.500 4.300 1.100 6.200-5.500-3-5.500 3 1.100-6.200-4.500-4.300 6.200-.800z" fill="currentColor"/>'),
  dice: ICON.dice,
  book: line('<path d="M12 6c-2-1.600-5-2-8-1.500V18c3-.500 6-.100 8 1.500 2-1.600 5-2 8-1.500V4.500c-3-.500-6-.100-8 1.500zM12 6v13.500"/>'),
  settings: ICON.graphics,
  island: line('<path d="M3 15l4.500-3h9l4.500 3-4.500 3h-9z"/><path d="M12 12V6M12 6c-1-2-3.500-2.500-5-1M12 6c1-2 3.500-2.500 5-1M12 6c-2-.500-4 .500-4.500 2.500M12 6c2-.500 4 .500 4.500 2.500"/>'),
  sun: line('<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.600 5.600l1.500 1.500M16.900 16.900l1.500 1.500M5.600 18.400l1.500-1.500M16.900 7.100l1.500-1.500"/>'),
  endless: line('<path d="M12 12c-2-3-3.500-4-5.500-4a4 4 0 0 0 0 8c2 0 3.500-1 5.500-4s3.500-4 5.500-4a4 4 0 0 1 0 8c-2 0-3.500-1-5.500-4z"/>'),
  fresh: line('<path d="M19 12a7 7 0 1 1-2.100-5"/><path d="M19 4v4h-4"/>'),
  house: line('<path d="M4 11l8-7 8 7"/><path d="M6 10v10h12V10"/><path d="M10 20v-5h4v5"/>'),
  cards: line('<rect x="8" y="4" width="11" height="15" rx="2"/><path d="M8 7.500L4.500 8.500 7.500 20l7-1.800"/>'),
  trophy: line('<path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 6H4c0 3 1.500 4 3.500 4M17 6h3c0 3-1.500 4-3.500 4M12 14v4M8 20h8"/>'),
  hexes: line('<path d="M8 3.500l4 2.300v4.600L8 12.700l-4-2.300V5.800zM16 3.500l4 2.300v4.600l-4 2.300-4-2.300V5.800zM12 11l4 2.300v4.600L12 20.200l-4-2.300v-4.600z"/>'),
  back: line('<path d="M19 12H5M11 6l-6 6 6 6"/>'),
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
  const back: MenuItem = { key: 'back', label: 'Back', sub: 'Main menu', icon: ICONS.back, attr: 'data-back' };
  const earned = info.achievements.filter((a) => a.earned).length;

  const main: MenuItem[] = [
    { key: 'campaign', label: 'Campaign', sub: info.hasCampaign ? info.campaignLabel ?? 'Back to your islands' : 'Five islands, four rivals', icon: ICONS.flag, attr: act('campaign') },
    { key: 'arcade', label: 'Arcade', sub: '30 levels, 12 riddles, 6 storms', icon: ICONS.star, attr: act('arcade') },
    { key: 'quick', label: 'Quick play', sub: 'One island, or endless', icon: ICONS.dice, attr: 'data-sub="quick"' },
    { key: 'collection', label: 'Collection', sub: 'Cards, awards, districts', icon: ICONS.book, attr: 'data-sub="collection"' },
    { key: 'gfx', label: 'Settings', sub: `Graphics: ${PRESET_LABELS[info.graphics.preset]}`, icon: ICONS.settings, attr: act('gfx') },
  ];
  if (info.canContinue) {
    main.unshift({ key: 'continue', label: 'Continue', sub: continueSub(info.continueLabel), icon: ICONS.play, attr: act('continue') });
  }

  const quick: MenuItem[] = [
    { key: 'random', label: 'New island', sub: 'A fresh island to fill', icon: ICONS.island, attr: mode('random') },
    { key: 'daily', label: 'Daily island', sub: 'Everyone gets the same one', icon: ICONS.sun, attr: mode('daily') },
    {
      key: 'endless',
      label: info.hasEndlessRun ? 'My endless run' : 'Endless',
      sub: info.hasEndlessRun ? 'Pick up where you left off' : 'Last as many seasons as you can',
      icon: ICONS.endless,
      attr: mode('endless'),
    },
  ];
  if (info.hasEndlessRun) quick.push({ key: 'endless-new', label: 'New endless', sub: 'Start over', icon: ICONS.fresh, attr: mode('endless-new') });
  // Free build is no longer offered, but a saved town stays playable.
  quick.push({ key: 'free', label: 'My free town', sub: 'Build at your own pace', icon: ICONS.house, attr: mode('free'), hidden: !info.hasFreeTown });
  if (info.hasFreeTown) quick.push({ key: 'free-new', label: 'New free town', sub: 'Start over', icon: ICONS.fresh, attr: mode('free-new') });
  quick.push(back);

  const collection: MenuItem[] = [
    { key: 'cards', label: 'Cards', sub: 'Every building', icon: ICONS.cards, attr: act('cards') },
    { key: 'ach', label: 'Achievements', sub: 'What you have earned', icon: ICONS.trophy, attr: act('ach'), badge: `${earned}/${info.achievements.length}` },
    { key: 'districts', label: 'District Book', sub: 'Districts you have formed', icon: ICONS.hexes, attr: act('districts'), badge: `${info.districts.length}/${DISTRICTS.length}` },
    back,
  ];

  return { main, quick, collection };
}

const TITLES: Record<MenuName, string> = { main: 'Main menu', quick: 'Quick play', collection: 'Collection' };

function itemHtml(item: MenuItem, i: number, primary: boolean): string {
  const name = [item.label, item.badge?.replace('/', ' of '), item.sub].filter(Boolean).join(', ');
  return (
    `<button type="button" class="gtl-item${primary ? ' primary' : ''}" ${item.attr} data-key="${item.key}" style="--i:${i}"` +
    ` aria-label="${esc(name)}"${item.hidden ? ' hidden' : ''}>` +
    `<span class="gtl-ico" aria-hidden="true">${item.icon}</span>` +
    `<span class="gtl-words"><span class="gtl-name">${esc(item.label)}</span><span class="gtl-sub">${esc(item.sub)}</span></span>` +
    (item.badge ? `<span class="gtl-badge">${item.badge}</span>` : '') +
    (item.attr.startsWith('data-sub') ? `<span class="gtl-more" aria-hidden="true">\u203a</span>` : '') +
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

const word = (attrs: string): string =>
  `<text ${attrs}><textPath href="#gtl-arc" startOffset="50%" textLength="456" lengthAdjust="spacingAndGlyphs">Grid Town</textPath></text>`;

const LOGO = `<svg viewBox="0 0 520 310" aria-hidden="true" focusable="false">
<defs>
  <path id="gtl-arc" d="M32 257Q260 211 488 257"/>
  <linearGradient id="gtl-face" x1="0" y1="161" x2="0" y2="261" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fffef6"/><stop offset="0.55" stop-color="#fff0c4"/><stop offset="1" stop-color="#f4cf7c"/></linearGradient>
  <linearGradient id="gtl-grass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a6dc52"/><stop offset="1" stop-color="#5aa53a"/></linearGradient>
  <radialGradient id="gtl-sun"><stop offset="0" stop-color="#fff6b8"/><stop offset="1" stop-color="#ffc13d"/></radialGradient>
</defs>
<g stroke="#3a2210" stroke-width="4" stroke-linejoin="round">
  <g class="gtl-sun">
    <path d="M330 8v12M372 24l-9 9M390 66h-12M372 108l-9-9M288 24l9 9" stroke="#ffd36a" stroke-width="7" stroke-linecap="round"/>
    <circle cx="330" cy="66" r="36" fill="url(#gtl-sun)"/>
  </g>
  <path d="M142 128l58 38h120l58-38v18l-58 36H200l-58-36z" fill="#8a5a30"/>
  <path d="M142 128l58-36h120l58 36-58 38H200z" fill="url(#gtl-grass)"/>
  <path d="M176 122v-14h10v14z" fill="#7a4a24"/>
  <path d="M181 62l22 34h-11l17 22h-56l17-22h-11z" fill="#2f7d45"/>
  <path d="M317 128v-28h10v28z" fill="#7a4a24"/>
  <circle cx="322" cy="86" r="25" fill="#4f9e3c"/>
  <circle cx="312" cy="80" r="7" fill="#8fcf58" stroke="none"/>
  <path d="M270 42h15v30h-15z" fill="#a9684a"/>
  <path d="M220 74h70v56h-70z" fill="#fbecc6"/>
  <path d="M207 80l48-44 48 44z" fill="#d65f3c"/>
  <path d="M226 68l30-27" stroke="#f59a74" stroke-width="5" stroke-linecap="round"/>
  <path d="M244 130v-24a11 11 0 0 1 22 0v24z" fill="#9a5f30"/>
  <path d="M228 94h11v13h-11zM271 94h11v13h-11z" fill="#ffd75e" stroke-width="3"/>
</g>
<g class="gtl-word" text-anchor="middle">
  ${word('transform="translate(0 15)" fill="#1c0f04" stroke="#1c0f04" stroke-width="20" opacity="0.35"')}
  ${word('transform="translate(0 8)" fill="#3a2210" stroke="#3a2210" stroke-width="20"')}
  ${word('fill="#3a2210" stroke="#3a2210" stroke-width="18"')}
  ${word('transform="translate(0 6)" fill="#e2a232" stroke="#e2a232" stroke-width="3"')}
  ${word('fill="url(#gtl-face)" stroke="#b77a28" stroke-width="1.5"')}
</g>
<g stroke="#3a2210" stroke-width="3.5" stroke-linejoin="round">
  <path d="M112 269h296l-16 18 16 18H112l16-18z" fill="#c4573a"/>
  <path d="M133 274h254M133 300h254" stroke="#f3c46a" stroke-width="2" fill="none"/>
</g>
<text class="gtl-tag" x="260" y="294" text-anchor="middle" textLength="224" lengthAdjust="spacingAndGlyphs">A cozy island builder</text>
</svg>`;

/** Pages that sit on top of the title and take the keys. */
const OVERLAYS = '.gt-settings-layer.show, .gt-story-layer.show, .gt-level-layer.show, .gt-chest-layer.show';

export class TitleScreen {
  private menus: HTMLElement;
  private foot: HTMLElement;
  private open: MenuName = 'main';
  private seen = false;

  constructor(private layer: HTMLElement) {
    layer.innerHTML =
      `<div class="gtl">` +
      `<h1 class="gtl-logo" aria-label="Grid Town, a cozy island builder"><span class="gtl-float">${LOGO}</span></h1>` +
      `<nav class="gtl-menus" aria-label="Game menu"></nav>` +
      `<div class="gtl-foot" data-slot="best"></div>` +
      `</div>`;
    this.menus = layer.querySelector<HTMLElement>('.gtl-menus')!;
    this.foot = layer.querySelector<HTMLElement>('.gtl-foot')!;
    layer.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('.gtl-item');
      if (b?.dataset.sub) this.go(b.dataset.sub as MenuName);
      else if (b?.hasAttribute('data-back')) this.back();
    });
    // Capture, so the camera's arrow-key panning never sees keys the menu uses.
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
      void this.layer.offsetWidth; // restarts the animation
      // The full entrance once per launch; coming back from a run is only a short fade.
      this.layer.classList.add(this.seen ? 'gtl-return' : 'gtl-enter');
      this.seen = true;
    } else if (had) this.focus(had);
  }

  /** First click on a "new" button that would delete a save: ask on the button itself. */
  arm(button: HTMLElement): void {
    button.classList.add('armed');
    const text = button.dataset.mode === 'endless-new' ? 'Replace old run?' : 'Replace old town?';
    button.setAttribute('aria-label', text);
    button.querySelector('.gtl-name')!.textContent = text;
    button.querySelector('.gtl-sub')!.textContent = 'Press again to confirm';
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
    // Leaving a menu takes back a half-made "replace" click.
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
    b.querySelector('.gtl-sub')!.textContent = 'Start over';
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
      items[0]?.click(); // nothing picked yet: Enter takes the primary item
    } else return;
    e.preventDefault();
    e.stopPropagation();
  };
}
