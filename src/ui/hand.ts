import type { BuildingKind, Card, GameState } from '../core/types';
import { BUILDINGS, POWER, gameMode } from '../core';
import type { ThumbnailFn } from './api';
import type { InfoTarget } from './card-info';
import { el, esc } from './dom';

const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function cardBadge(kind: BuildingKind): string {
  const info = BUILDINGS[kind];
  const rule = info.rules[0] ?? '';
  const m = /(?:Worth|\+)\s*(\d+)/i.exec(rule);
  const pwr = POWER[kind];
  if (pwr?.makes?.[0]) return `+${pwr.makes[0]} power`;
  if (m) return rule.toLowerCase().startsWith('worth') ? `${m[1]} pts` : `+${m[1]} pts`;
  return info.maxLevel > 1 ? `Lv 1–${info.maxLevel}` : 'Base';
}

export class Hand {
  private node = el('div', 'gt-hand');
  private ids = '';
  private cardIds: string[] = [];
  private cards: HTMLElement[] = [];
  private kinds: BuildingKind[] = [];
  private pressTimer: number | null = null;

  constructor(
    parent: HTMLElement,
    private thumb: ThumbnailFn,
    private onPick: (index: number) => void,
    onHover: (target: InfoTarget | null, anchor?: HTMLElement | null) => void,
  ) {
    this.node.setAttribute('role', 'group');
    this.node.setAttribute('aria-label', 'Your hand');
    parent.appendChild(this.node);

    this.node.addEventListener('click', (e) => {
      const i = this.indexOf(e.target);
      if (i >= 0) this.onPick(i);
    });
    const hover = (e: Event): void => {
      const card = (e.target as HTMLElement | null)?.closest<HTMLElement>('.gt-card');
      const kind = this.kinds[this.indexOf(e.target)];
      onHover(kind ? { kind } : null, card);
    };
    this.node.addEventListener('pointerover', hover);
    this.node.addEventListener('focusin', (e) => {
      if ((e.target as HTMLElement).matches(':focus-visible')) hover(e);
    });
    this.node.addEventListener('pointerleave', () => onHover(null));
    this.node.addEventListener('focusout', () => onHover(null));

    // Long press reveals the parchment rules tag on touch screens without blocking tap-to-pick.
    this.node.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch') return;
      const card = (e.target as HTMLElement | null)?.closest<HTMLElement>('.gt-card');
      const kind = this.kinds[this.indexOf(e.target)];
      if (!card || !kind) return;
      this.clearPress();
      this.pressTimer = window.setTimeout(() => onHover({ kind }, card), 420);
    });
    this.node.addEventListener('pointerup', () => this.clearPress());
    this.node.addEventListener('pointercancel', () => this.clearPress());

    this.node.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const i = this.indexOf(e.target);
      if (i < 0) return;
      e.preventDefault();
      this.onPick(i);
    });
    this.node.addEventListener('pointermove', (e) => {
      if (reduceMotion()) return;
      const card = (e.target as HTMLElement).closest<HTMLElement>('.gt-card');
      if (!card) return;
      const r = card.getBoundingClientRect();
      card.style.setProperty('--rx', String(((e.clientX - r.left) / r.width - 0.5) * 2));
      card.style.setProperty('--ry', String(((e.clientY - r.top) / r.height - 0.5) * 2));
    });
    this.node.addEventListener('pointerout', (e) => {
      const card = (e.target as HTMLElement).closest<HTMLElement>('.gt-card');
      if (!card || card.contains(e.relatedTarget as Node | null)) return;
      card.style.removeProperty('--rx');
      card.style.removeProperty('--ry');
    });
  }

  private clearPress(): void {
    if (this.pressTimer !== null) {
      window.clearTimeout(this.pressTimer);
      this.pressTimer = null;
    }
  }

  private indexOf(target: EventTarget | null): number {
    const card = (target as HTMLElement | null)?.closest<HTMLElement>('.gt-card');
    return card ? this.cards.indexOf(card) : -1;
  }

  invalidate(): void {
    this.ids = '';
    this.node.textContent = '';
    this.cards = [];
    this.cardIds = [];
  }

  update(s: GameState, selected: number | null): void {
    const isFree = gameMode(s) === 'free';
    this.node.hidden = isFree;
    if (isFree) return;
    const ids = s.hand.map((c) => `${c.id}:${c.kind}`).join(',');
    if (ids !== this.ids) {
      this.ids = ids;
      this.build(s);
    }
    this.node.classList.toggle('off', s.phase !== 'placing');
    this.cards.forEach((c, i) => {
      const on = i === selected && s.phase === 'placing';
      c.classList.toggle('selected', on);
      c.setAttribute('aria-pressed', String(on));
    });
  }

  private build(s: GameState): void {
    const n = s.hand.length;
    const same = n === this.cards.length && this.cardIds.length === n;
    this.node.dataset.n = String(n);
    this.node.style.setProperty('--n', String(n));
    this.node.classList.toggle('many', n > 4);
    if (!same) this.node.textContent = '';
    const fresh = same ? s.hand.filter((c, i) => `${c.id}:${c.kind}` !== this.cardIds[i]).length : n;
    this.cards = s.hand.map((card, i) => {
      const old = this.cards[i];
      if (same && `${card.id}:${card.kind}` === this.cardIds[i]) return old;
      const c = this.makeCard(card, i, n, fresh === 1 ? 0 : i);
      if (same) old.replaceWith(c);
      else this.node.appendChild(c);
      return c;
    });
    this.cardIds = s.hand.map((c) => `${c.id}:${c.kind}`);
    this.kinds = s.hand.map((c) => c.kind);
  }

  private makeCard(card: Card, i: number, _n: number, delay: number): HTMLElement {
    const info = BUILDINGS[card.kind];
    const c = el('div', 'gt-card fr-tray');
    c.dataset.age = info.age;
    c.tabIndex = 0;
    c.setAttribute('role', 'button');
    c.setAttribute('aria-label', `${info.names[0]}, ${info.rules[0] ?? ''}, key ${i + 1}`);
    c.style.setProperty('--i', String(delay));
    c.innerHTML =
      `<span class="gt-card-pts">${esc(cardBadge(card.kind))}</span>` +
      `<div class="gt-card-art"><img alt="" draggable="false" src="${esc(this.thumb(card.kind, 1))}"></div>` +
      `<div class="gt-card-ribbon fr-strip"><span>${esc(info.names[0] ?? card.kind)}</span></div>` +
      `<span class="gt-card-key fr-kbd">${i + 1}</span><span class="gt-card-hit" aria-hidden="true"></span>`;
    return c;
  }
}
