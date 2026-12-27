import { version } from '../../package.json';
import { ACHIEVEMENTS, AGES, BUILDINGS, DISTRICTS, isFuture } from '../core';
import type { BuildingKind, DistrictInfo } from '../core/types';
import type { ThumbnailFn, TitleInfo } from './api';
import { CardEntry, cardsByAge } from './cards-data';
import { el, esc, fitToScreen } from './dom';
import { dlssBuild } from './splash';

const LOCK = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>`;

/** Shared frame: a dialog with a head (label, banner, close), a body slot and a Done foot. */
abstract class Page {
  protected layer = el('div', 'gt-layer gt-settings-layer');
  protected card = el('div', 'gt-settings gt-help gt-paper');
  protected body = el('div', 'gt-help-body');
  protected sub = el('div', 'gt-gfx-hint');
  private opener: HTMLElement | null = null;
  private open = false;

  constructor(parent: HTMLElement, label: string, title: string, closeLabel: string) {
    this.layer.setAttribute('aria-hidden', 'true');
    this.card.setAttribute('role', 'dialog');
    this.card.setAttribute('aria-label', title);
    this.card.tabIndex = -1;
    const head = el('div', 'gt-settings-head');
    const titleWrap = el('div');
    const banner = el('h2', 'gt-brush gt-settings-banner');
    banner.append(el('span', '', title));
    titleWrap.append(el('div', 'gt-label', label), banner);
    const close = el('button', 'gt-settings-close', '\u00d7');
    close.type = 'button';
    close.title = 'Close (Esc)';
    close.setAttribute('aria-label', closeLabel);
    close.dataset.close = '1';
    head.append(titleWrap, close);
    const foot = el('div', 'gt-settings-foot');
    const done = el('button', 'gt-btn', 'Done');
    done.type = 'button';
    done.dataset.close = '1';
    foot.append(this.sub, done);
    this.card.append(head, this.body, foot);
    this.layer.appendChild(this.card);
    parent.appendChild(this.layer);
    this.layer.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t === this.layer || t.closest('[data-close]')) this.setOpen(false);
    });
  }

  get isOpen(): boolean {
    return this.open;
  }

  protected abstract fill(info: TitleInfo): void;

  setOpen(on: boolean, info?: TitleInfo): void {
    if (on === this.open) return;
    this.open = on;
    if (on && info) {
      this.opener = document.activeElement as HTMLElement | null;
      this.fill(info);
    }
    this.layer.classList.toggle('show', on);
    this.layer.setAttribute('aria-hidden', String(!on));
    if (on) {
      fitToScreen(this.card);
      this.card.focus({ preventScroll: true });
    } else if (this.opener?.isConnected) {
      this.opener.focus({ preventScroll: true });
    }
  }
}

/** The Cards page: every card grouped by age on the left, the selected card's details on the right. */
export class CardsModal extends Page {
  private menu = el('div', 'gt-help-menu gt-cards-menu');
  private main = el('div', 'gt-help-main gt-cards-main');
  private items: HTMLButtonElement[] = [];
  private entries: CardEntry[] = [];
  private run = 0;

  constructor(parent: HTMLElement, private thumb: ThumbnailFn) {
    super(parent, 'Collection', 'Cards', 'Close cards');
    this.card.classList.add('gt-cards');
    this.menu.setAttribute('role', 'group');
    this.menu.setAttribute('aria-label', 'Cards by age');
    this.main.setAttribute('aria-live', 'polite');
    this.body.append(this.menu, this.main);
    this.menu.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('.gt-help-item');
      if (b) this.select(this.items.indexOf(b));
    });
    this.menu.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      const i = this.items.indexOf(document.activeElement as HTMLButtonElement);
      if (i < 0) return;
      e.preventDefault();
      const next = Math.min(this.items.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1)));
      this.select(next);
      this.items[next]?.focus();
    });
  }

  protected fill(info: TitleInfo): void {
    const groups = cardsByAge(info.unlocked);
    this.entries = groups.flatMap((g) => g.cards);
    const have = this.entries.filter((c) => c.status !== 'locked').length;
    this.sub.textContent = `${have} of ${this.entries.length} cards unlocked \u00b7 \u2191\u2193 browse`;
    this.items = [];
    const nodes: HTMLElement[] = [];
    for (const g of groups) {
      const head = el('div', 'gt-cards-age', g.age.name);
      head.setAttribute('role', 'presentation');
      nodes.push(head);
      for (const c of g.cards) {
        const b = el('button', `gt-help-item gt-cards-item${c.status === 'locked' ? ' locked' : ''}`);
        b.type = 'button';
        b.dataset.age = c.info.age;
        b.setAttribute('aria-label', `${c.info.names[0]}${c.status === 'locked' ? ', locked' : ''}`);
        b.innerHTML = `<img alt="" draggable="false"><span class="gt-help-item-name">${esc(c.info.names[0])}</span>${
          c.status === 'locked' ? `<span class="gt-cards-lock" title="Locked">${LOCK}</span>` : ''
        }`;
        this.items.push(b);
        nodes.push(b);
      }
    }
    this.menu.replaceChildren(...nodes);
    this.select(0);
    this.loadThumbs(++this.run);
  }

  /** Renders the list pictures one per tick, so opening the page never stalls on 28 renders at once. */
  private loadThumbs(run: number, i = 0): void {
    const c = this.entries[i];
    if (!c || run !== this.run) return;
    this.items[i].querySelector('img')!.src = this.thumb(c.info.kind, 1);
    window.setTimeout(() => this.loadThumbs(run, i + 1), 0);
  }

  private select(i: number): void {
    const c = this.entries[i];
    if (!c) return;
    this.items.forEach((b, k) => {
      b.classList.toggle('on', k === i);
      if (k === i) b.setAttribute('aria-current', 'true');
      else b.removeAttribute('aria-current');
    });
    const { info } = c;
    const locked = c.status === 'locked';
    const age = AGES.find((a) => a.id === info.age)?.name ?? '';
    const status =
      c.status === 'starter'
        ? isFuture(info.kind)
          ? 'Nuclear Age / Free build'
          : 'Starter card'
        : locked
          ? `Locked \u2014 ${c.achievement?.name ?? '?'}: ${c.achievement?.text ?? ''}`
          : `Unlocked${c.achievement ? ` \u2014 ${c.achievement.name}` : ''}`;
    const levels = info.names
      .slice(0, info.maxLevel)
      .map(
        (n, k) =>
          `<figure class="gt-cards-lv" data-age="${info.age}"><div class="gt-card-art"><img alt="" draggable="false" src="${esc(this.thumb(info.kind, (k + 1) as 1 | 2 | 3))}"></div><figcaption>${esc(n)}</figcaption></figure>`,
      )
      .join('<span class="gt-cards-arrow" aria-hidden="true">\u2192</span>');
    const list = (items: string[]): string => `<ul class="gt-cards-list">${items.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>`;
    const grows =
      info.maxLevel > 1 && info.growHints.length > 0
        ? list(info.growHints)
        : `<p class="gt-help-text">${info.maxLevel > 1 ? 'Grows when the right neighbours are close.' : 'Does not grow; it scores the same all run.'}</p>`;
    const works = c.worksWith.length
      ? `<div class="gt-cards-chips">${c.worksWith.map((w) => `<span>${esc(w)}</span>`).join('')}</div>`
      : `<p class="gt-help-text">Stands well on its own.</p>`;
    this.main.innerHTML =
      `<div class="gt-cards-detail${locked ? ' locked' : ''}">` +
      `<div class="gt-cards-meta"><span>${esc(age)}</span><b class="gt-cards-status ${c.status}">${esc(status)}</b></div>` +
      `<h3 class="gt-help-title">${esc(info.names.slice(0, info.maxLevel).join(' \u2192 '))}</h3>` +
      `<div class="gt-cards-levels">${levels}</div>` +
      `<p class="gt-help-text">${esc(info.blurb)}</p>` +
      `<h4 class="gt-cards-h">Scoring</h4>${list(info.rules)}` +
      `<h4 class="gt-cards-h">Growth</h4>${grows}` +
      (c.placement.length ? `<h4 class="gt-cards-h">Placement</h4>${list(c.placement)}` : '') +
      `<h4 class="gt-cards-h">Works with</h4>${works}` +
      `</div>`;
    this.main.scrollTop = 0;
  }
}

/** The Achievements page: every achievement with what it unlocks; earned ones are ticked. */
export class AchievementsModal extends Page {
  constructor(parent: HTMLElement) {
    super(parent, 'Collection', 'Achievements', 'Close achievements');
    this.card.classList.add('gt-ach-page');
  }

  protected fill(info: TitleInfo): void {
    const earned = new Set(info.achievements.filter((a) => a.earned).map((a) => a.id));
    this.sub.textContent = `${earned.size} of ${ACHIEVEMENTS.length} earned`;
    const rows = ACHIEVEMENTS.map((a) => {
      const on = earned.has(a.id);
      const unlock = a.unlocks
        ? `<em>Unlocks ${esc(BUILDINGS[a.unlocks].names[0])} \u00b7 ${esc(AGES.find((g) => g.id === BUILDINGS[a.unlocks!].age)?.name ?? '')}</em>`
        : '';
      return `<li class="${on ? 'earned' : ''}"><span class="gt-ach-mark" aria-hidden="true">${on ? '\u2713' : ''}</span><span><b>${esc(a.name)}</b><span class="visually-hidden">${on ? ' (earned)' : ' (not earned yet)'}</span> <span class="gt-ach-text">${esc(a.text)}</span>${unlock}</span></li>`;
    }).join('');
    this.body.innerHTML = `<ul class="gt-ach gt-ach-all">${rows}</ul>`;
  }
}

/** A district belongs to the age of its newest building. */
const districtAge = (d: DistrictInfo): number => Math.max(...d.kinds.map((k) => AGES.findIndex((a) => a.id === BUILDINGS[k].age)));

/** The District Book: every district and its recipe. Found ones stand out; the rest are a list of goals. */
export class DistrictsModal extends Page {
  private run = 0;

  constructor(parent: HTMLElement, private thumb: ThumbnailFn) {
    super(parent, 'Collection', 'District Book', 'Close District Book');
    this.card.classList.add('gt-districts');
    this.body.tabIndex = 0;
  }

  protected fill(info: TitleInfo): void {
    const found = new Set(info.districts);
    this.sub.textContent = `${DISTRICTS.filter((d) => found.has(d.id)).length} of ${DISTRICTS.length} found`;
    const card = (d: DistrictInfo): string => {
      const on = found.has(d.id);
      const pics = d.kinds.map((k) => `<img alt="" draggable="false" data-kind="${k}">`).join('');
      return (
        `<li class="gt-dist${on ? '' : ' unfound'}">` +
        `<div class="gt-dist-head"><b>${esc(d.name)}<span class="visually-hidden">${on ? ' (found)' : ' (not found yet)'}</span></b><span class="gt-dist-bonus">+${d.bonus}</span></div>` +
        `<div class="gt-dist-pics">${pics}</div>` +
        `<p>${esc(d.kinds.map((k) => BUILDINGS[k].names[0]).join(' + '))}</p></li>`
      );
    };
    this.body.innerHTML = AGES.map((a, i) => {
      const list = DISTRICTS.filter((d) => districtAge(d) === i);
      return list.length ? `<h3 class="gt-cards-age">${esc(a.name)}</h3><ul class="gt-dist-grid">${list.map(card).join('')}</ul>` : '';
    }).join('');
    this.body.scrollTop = 0;
    this.loadThumbs(++this.run, [...this.body.querySelectorAll('img')]);
  }

  /** One picture per tick, like the Cards page. */
  private loadThumbs(run: number, imgs: HTMLImageElement[], i = 0): void {
    const img = imgs[i];
    if (!img || run !== this.run) return;
    img.src = this.thumb(img.dataset.kind as BuildingKind, 1);
    window.setTimeout(() => this.loadThumbs(run, imgs, i + 1), 0);
  }
}

/** Who and what made the game. */
export class CreditsModal extends Page {
  constructor(parent: HTMLElement) {
    super(parent, 'Grid Town', 'Credits', 'Close credits');
    this.card.classList.add('gt-credits');
    this.body.tabIndex = 0;
  }

  protected fill(): void {
    this.sub.textContent = `Version ${version}`;
    this.body.innerHTML = creditsHtml();
    this.body.scrollTop = 0;
  }
}

export function creditsHtml(): string {
  const part = (title: string, ...lines: string[]): string =>
    `<h3 class="gt-cards-age">${title}</h3>` + lines.map((l) => `<p>${l}</p>`).join('');
  return (
    part('Game', 'Made by Abrar Mahir Esam', 'Licensed under the Apache License 2.0') +
    (dlssBuild()
      ? part(
          'NVIDIA',
          'This game uses NVIDIA DLSS on NVIDIA RTX graphics cards.',
          '\u00a9 2026 NVIDIA Corporation. NVIDIA, the NVIDIA logo, GeForce RTX and NVIDIA RTX are trademarks and/or registered trademarks of NVIDIA Corporation in the U.S. and other countries.',
        )
      : '') +
    part('Technology', 'Three.js (MIT)', 'Tauri and wgpu (MIT or Apache 2.0)') +
    part(
      'Art and sound',
      '3D models and ground textures: original work',
      'Sky lighting: Poly Haven HDRI via @pmndrs/assets (CC0)',
      'Fonts: Fredoka and Nunito (SIL Open Font License)',
      'Sounds: generated in code',
    )
  );
}
