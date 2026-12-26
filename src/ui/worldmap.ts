// The Arcade level map: pins, header and chapter strip over the islets the 3D renderer draws.
import './worldmap.css';
import { CHAPTERS, RELICS, STORMS, getChapter, getLevel } from '../core';
import type { Hex } from '../core/types';
import type { ArcadeProgress } from '../storage';
import { el, esc, setText } from './dom';
import { AGE_ICONS, STAT_ICONS, UTIL_ICONS, spriteImg } from './frame/icons';
import chestClosed from './frame/chest-closed.webp';
import chestOpen from './frame/chest-open.webp';
import { CHESTS, MAX_STARS, chapterAll, chapterMax, chapterStars, chestState, levelOpen, ownedRelics, totalStars } from './journey';
import { ageName } from './modes-logic';
import { relicIcon } from './relic-icons';
import type { World, WorldNode } from './world';

export interface MapHandlers {
  onPickLevel(id: number): void;
  onOpenChest(id: number): void;
  onShowChapter(chapter: number): void;
  onReadChapter(chapter: number): void;
  onClose(): void;
}

const svg = (body: string, box = '0 0 24 24'): string => `<svg viewBox="${box}" aria-hidden="true" focusable="false">${body}</svg>`;
const LOCK = svg('<path d="M7.5 11V8a4.5 4.5 0 0 1 9 0v3" fill="none" stroke="currentColor" stroke-width="2.4"/><rect x="5" y="10.5" width="14" height="10.5" rx="2.5" fill="currentColor"/>');
const CROWN = svg('<path d="M3 17L2 6l6 4.5L12 3l4 7.5L22 6l-1 11z" fill="#f6d77a" stroke="#7a5210" stroke-width="1.4" stroke-linejoin="round"/>', '0 0 24 20');
const CHEST = `<img class="gt-pin-chest-img" src="${chestClosed}" width="32" height="32" alt="" draggable="false" aria-hidden="true">`;
const CHEST_OPEN = `<img class="gt-pin-chest-img" src="${chestOpen}" width="32" height="32" alt="" draggable="false" aria-hidden="true">`;

export const chapterLocked = (p: ArcadeProgress, chapter: number): boolean => {
  const first = chapterAll(chapter)[0];
  return first ? !levelOpen(p, first) : false;
};
export const chapterReady = (p: ArcadeProgress, chapter: number): boolean => CHESTS.some((c) => c.chapter === chapter && chestState(p, c) === 'ready');
export const isCurrent = (n: WorldNode, p: ArcadeProgress): boolean =>
  n.type === 'level' && n.state === 'open' && !n.stars && (n.id === p.highestUnlocked || (n.id > 1 && (p.bestStars[n.id - 1] ?? 0) > 0));
/** Worth a little celebration: the node just opened or won more stars. */
export const popped = (before: WorldNode, after: WorldNode): boolean => after.stars > before.stars || (before.state === 'locked' && after.state !== 'locked');
export const stepPin = (i: number, k: string, count: number): number => Math.max(0, Math.min(count - 1, i + (k === 'arrowleft' || k === 'arrowup' ? -1 : 1)));

const pinName = (n: WorldNode): string => (n.type === 'chest' ? 'Chest' : (getLevel(n.id)?.name ?? ''));

export function lockReason(n: WorldNode): string {
  if (n.type === 'chest') return `Needs ${CHESTS[n.id].cost} \u2605 in this chapter`;
  return `Beat level ${n.type === 'riddle' ? (getLevel(n.id)?.after ?? 1) : n.id - 1} first`;
}

/** The small tag under a pin: an unbeaten boss's storm, or what a chest still needs. */
export function pinTag(n: WorldNode, p: ArcadeProgress): string {
  if (n.type === 'chest') {
    if (n.state !== 'locked') return n.state === 'open' ? 'Open!' : '';
    const c = CHESTS[n.id];
    return `${Math.min(chapterStars(p, c.chapter), c.cost)}/${c.cost} \u2605`;
  }
  const storm = n.boss && n.state !== 'done' ? getLevel(n.id)?.storm : undefined;
  return storm ? STORMS[storm.id].name : '';
}

export function pinAria(n: WorldNode, p: ArcadeProgress, saved: boolean): string {
  const kind = n.boss ? `Boss level ${n.id}` : n.type === 'riddle' ? 'Riddle' : `Level ${n.id}`;
  const parts = [n.type === 'chest' ? 'Chest' : `${kind}: ${pinName(n)}`];
  if (n.state === 'locked') parts.push('locked', lockReason(n));
  if (n.type === 'chest') {
    if (n.state === 'locked') parts.push(`you have ${pinTag(n, p)}`);
    else parts.push(n.state === 'open' ? 'ready to open' : 'opened');
  } else {
    if (n.state !== 'locked') parts.push(`${n.stars} of 3 stars`);
    if (pinTag(n, p)) parts.push(`storm: ${pinTag(n, p)}`);
  }
  if (saved) parts.push('saved run');
  return parts.join(', ');
}

export function relicsHtml(p: ArcadeProgress): string {
  const list = ownedRelics(p).map((id) => {
    const tip = esc(`${RELICS[id].name}: ${RELICS[id].text}${p.equipped.includes(id) ? ' (equipped)' : ''}`);
    return `<span class="gt-wm-relic${p.equipped.includes(id) ? ' on' : ''}" role="img" title="${tip}" aria-label="${tip}">${relicIcon(id, 22)}</span>`;
  });
  return (
    `<div class="gt-wm-total">${spriteImg(STAT_ICONS.score, 18)} <span>Stars</span> <b>${totalStars(p)} / ${MAX_STARS} \u2605</b></div>` +
    (list.length ? `<div class="gt-wm-relics">${list.join('')}</div>` : '<div class="gt-wm-none">No relics yet: open chests</div>')
  );
}

const faceHtml = (n: WorldNode): string => {
  if (n.type === 'chest') return n.state === 'done' ? CHEST_OPEN : CHEST;
  if (n.state === 'locked') return LOCK;
  if (n.type === 'riddle') return '<b>?</b>';
  return `${n.boss ? CROWN : ''}<b>${n.id}</b>`;
};

interface Pin {
  node: WorldNode;
  btn: HTMLButtonElement;
  face: HTMLElement;
  stars: HTMLElement[];
  name: HTMLElement;
  tag: HTMLElement;
  x?: number;
  y?: number;
  popTimer?: ReturnType<typeof setTimeout>;
  sayTimer?: ReturnType<typeof setTimeout>;
}

const pinKey = (n: WorldNode): string => `${n.type}:${n.id}`;

export class WorldMap {
  private root = el('div', 'gt-world');
  private pins = new Map<string, Pin>();
  private layer: HTMLElement;
  private title: HTMLElement;
  private side: HTMLElement;
  private prev: HTMLElement;
  private next: HTMLElement;
  private medals: HTMLElement[];
  private live: HTMLElement;
  private chapter = 0;
  private opener: HTMLElement | null = null;
  private open = false;

  constructor(
    parent: HTMLElement,
    private handlers: MapHandlers,
  ) {
    const root = this.root;
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', 'Arcade map');
    root.setAttribute('aria-hidden', 'true');
    root.tabIndex = -1;
    const medals = CHAPTERS.map(
      (ch) =>
        `<button type="button" class="fr-medallion gt-wm-medal" data-ch="${ch.id}"><span class="fr-medallion-disk gt-wm-ring"><span class="gt-wm-ico">${spriteImg(AGE_ICONS[ch.age], 20)}</span><span class="gt-wm-disc"></span></span><span class="gt-wm-age">${esc(ageName(ch.age))}</span></button>`,
    ).join('');
    root.innerHTML =
      `<div class="gt-wm-pins"></div>` +
      `<header class="gt-wm-head fr-bar fr-bar-top">` +
      `<button type="button" class="fr-tool-btn gt-wm-menu" data-wm="menu">${spriteImg(UTIL_ICONS.menu, 18)}<span>Menu</span><kbd class="fr-kbd">Esc</kbd></button>` +
      `<div class="gt-wm-title"></div>` +
      `<div class="gt-wm-side"></div>` +
      `</header>` +
      `<nav class="gt-wm-strip fr-bar fr-bar-bottom" aria-label="Chapters">` +
      `<button type="button" class="fr-tool-btn gt-wm-arrow" data-wm="prev" aria-label="Previous chapter">\u2039</button>` +
      `<div class="gt-wm-medals">${medals}</div>` +
      `<button type="button" class="fr-tool-btn gt-wm-arrow" data-wm="next" aria-label="Next chapter">\u203a</button>` +
      `<button type="button" class="fr-plate gt-wm-story" data-wm="story">Story</button>` +
      `</nav>` +
      `<div class="gt-wm-live" aria-live="polite"></div>`;
    parent.appendChild(root);
    const q = (s: string): HTMLElement => root.querySelector<HTMLElement>(s)!;
    this.layer = q('.gt-wm-pins');
    this.title = q('.gt-wm-title');
    this.side = q('.gt-wm-side');
    this.prev = q('[data-wm="prev"]');
    this.next = q('[data-wm="next"]');
    this.live = q('.gt-wm-live');
    this.medals = [...root.querySelectorAll<HTMLElement>('.gt-wm-medal')];

    root.addEventListener('click', (e) => {
      const b = (e.target as Element).closest<HTMLElement>('button');
      if (!b || !this.open) return;
      const { pin, wm, ch } = b.dataset;
      if (pin) this.activate(this.pins.get(pin)!);
      else if (ch) {
        if (Number(ch) !== this.chapter) this.handlers.onShowChapter(Number(ch));
      } else if (wm === 'menu') this.handlers.onClose();
      else if (wm === 'prev') this.step(-1);
      else if (wm === 'next') this.step(1);
      else if (wm === 'story') this.handlers.onReadChapter(this.chapter);
    });
  }

  get isOpen(): boolean {
    return this.open;
  }

  show(world: World, progress: ArcadeProgress, savedLevelId: number | null): void {
    const opening = !this.open;
    const hadFocus = this.root.contains(document.activeElement);
    if (opening) {
      this.opener = document.activeElement as HTMLElement | null;
      this.open = true;
      this.root.classList.add('show');
      this.root.setAttribute('aria-hidden', 'false');
    }
    if (world.chapter !== this.chapter) {
      for (const p of this.pins.values()) p.btn.remove();
      this.pins.clear();
      this.chapter = world.chapter;
    }
    this.renderHead(progress);
    this.renderStrip(progress);
    for (const n of world.nodes) this.drawPin(n, progress, savedLevelId);
    // Don't steal focus from a card opened on top of the map.
    if (opening || (hadFocus && !this.root.contains(document.activeElement))) this.root.focus({ preventScroll: true });
  }

  hide(): void {
    if (!this.open) return;
    this.open = false;
    if (this.opener?.isConnected) this.opener.focus({ preventScroll: true });
    this.opener = null;
    if (this.root.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
    this.root.classList.remove('show');
    this.root.setAttribute('aria-hidden', 'true');
  }

  place(project: (h: Hex) => { x: number; y: number }): void {
    if (!this.open) return;
    for (const p of this.pins.values()) {
      const at = project(p.node.at);
      const x = Math.round(at.x);
      const y = Math.round(at.y);
      if (x === p.x && y === p.y) continue;
      if (p.x === undefined) p.btn.classList.add('placed');
      p.x = x;
      p.y = y;
      p.btn.style.transform = `translate(${x}px, ${y}px)`;
      p.btn.style.zIndex = `${Math.max(1, 1000 + y)}`;
    }
  }

  pick(node: WorldNode): void {
    const pin = this.pins.get(pinKey(node));
    if (this.open && pin) this.activate(pin);
  }

  key(k: string): boolean {
    if (!this.open) return false;
    if (k === 'escape') {
      this.handlers.onClose();
      return true;
    }
    if (!k.startsWith('arrow')) return false;
    const list = [...this.pins.values()];
    const i = list.findIndex((p) => p.btn === document.activeElement);
    if (i >= 0) list[stepPin(i, k, list.length)].btn.focus({ preventScroll: true });
    else if (k === 'arrowleft') this.step(-1);
    else if (k === 'arrowright') this.step(1);
    else return false;
    return true;
  }

  private step(by: number): void {
    const c = this.chapter + by;
    if (c >= 1 && c <= CHAPTERS.length) this.handlers.onShowChapter(c);
  }

  private activate(pin: Pin): void {
    const n = pin.node;
    if (n.state === 'locked') this.refuse(pin);
    else if (n.type !== 'chest') this.handlers.onPickLevel(n.id);
    else if (n.state === 'open') this.handlers.onOpenChest(n.id);
  }

  private refuse(pin: Pin): void {
    const why = lockReason(pin.node);
    setText(pin.name, why);
    setText(this.live, why);
    pin.btn.classList.remove('shake');
    void pin.btn.offsetWidth; // restart the shake
    pin.btn.classList.add('shake', 'say');
    clearTimeout(pin.sayTimer);
    pin.sayTimer = setTimeout(() => {
      pin.btn.classList.remove('shake', 'say');
      setText(pin.name, pinName(pin.node));
      setText(this.live, '');
    }, 2000);
  }

  private renderHead(p: ArcadeProgress): void {
    const ch = getChapter(this.chapter) ?? CHAPTERS[0];
    this.title.innerHTML =
      `<div class="gt-wm-ch">Chapter ${ch.id} \u00b7 ${esc(ageName(ch.age))}</div>` +
      `<h2>${esc(ch.name)}</h2>` +
      `<div class="gt-wm-count">${chapterStars(p, ch.id)} / ${chapterMax(ch.id)} \u2605</div>`;
    this.side.innerHTML = relicsHtml(p);
  }

  private renderStrip(p: ArcadeProgress): void {
    CHAPTERS.forEach((ch, i) => {
      const m = this.medals[i];
      const stars = chapterStars(p, ch.id);
      const max = chapterMax(ch.id);
      const locked = chapterLocked(p, ch.id);
      const ready = chapterReady(p, ch.id);
      m.classList.toggle('on', ch.id === this.chapter);
      m.classList.toggle('active', ch.id === this.chapter);
      m.classList.toggle('locked', locked);
      m.classList.toggle('ready', ready);
      if (ch.id === this.chapter) m.setAttribute('aria-current', 'true');
      else m.removeAttribute('aria-current');
      m.setAttribute('aria-label', `Chapter ${ch.id}: ${ch.name}, ${ageName(ch.age)}, ${stars} of ${max} stars${locked ? ', locked' : ''}${ready ? ', chest ready' : ''}`);
      m.style.setProperty('--p', `${Math.round((stars / max) * 100)}%`);
      m.querySelector('.gt-wm-disc')!.innerHTML = locked ? LOCK : `${ch.id}`;
    });
    // aria-disabled, not disabled: a focused arrow must not drop focus at either end.
    this.prev.setAttribute('aria-disabled', `${this.chapter <= 1}`);
    this.next.setAttribute('aria-disabled', `${this.chapter >= CHAPTERS.length}`);
  }

  private makePin(node: WorldNode): Pin {
    const btn = el('button', `gt-pin gt-pin-${node.type}`);
    btn.type = 'button';
    btn.dataset.pin = pinKey(node);
    btn.innerHTML =
      `<span class="gt-pin-body">` +
      `<span class="gt-pin-art"><span class="gt-pin-face"></span></span>` +
      `<span class="gt-pin-stars" aria-hidden="true">${[0, 1, 2].map((i) => `<span style="--i:${i}">\u2605</span>`).join('')}</span>` +
      `<span class="gt-pin-name"></span><span class="gt-pin-tag"></span><span class="gt-pin-badge">Saved</span>` +
      `</span>`;
    this.layer.appendChild(btn);
    const q = (s: string): HTMLElement => btn.querySelector<HTMLElement>(s)!;
    const pin: Pin = { node, btn, face: q('.gt-pin-face'), stars: [...btn.querySelectorAll<HTMLElement>('.gt-pin-stars span')], name: q('.gt-pin-name'), tag: q('.gt-pin-tag') };
    this.pins.set(pinKey(node), pin);
    return pin;
  }

  private drawPin(node: WorldNode, p: ArcadeProgress, savedLevelId: number | null): void {
    const old = this.pins.get(pinKey(node));
    const before = old?.node;
    const pin = old ?? this.makePin(node);
    pin.node = node;
    const saved = node.type !== 'chest' && node.id === savedLevelId;
    const { btn } = pin;
    for (const s of ['locked', 'open', 'done']) btn.classList.toggle(s, node.state === s);
    btn.classList.toggle('boss', node.boss);
    btn.classList.toggle('gold', node.stars >= 3);
    btn.classList.toggle('current', isCurrent(node, p));
    btn.classList.toggle('saved', saved);
    btn.setAttribute('aria-disabled', `${node.state === 'locked'}`);
    btn.setAttribute('aria-label', pinAria(node, p, saved));
    pin.face.innerHTML = faceHtml(node);
    pin.stars.forEach((s, i) => s.classList.toggle('on', i < node.stars));
    clearTimeout(pin.sayTimer);
    btn.classList.remove('shake', 'say');
    setText(pin.name, pinName(node));
    setText(pin.tag, pinTag(node, p));
    if (before && popped(before, node)) {
      btn.classList.add('pop');
      clearTimeout(pin.popTimer);
      pin.popTimer = setTimeout(() => btn.classList.remove('pop'), 1400);
    }
  }
}
