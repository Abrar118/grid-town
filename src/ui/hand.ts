import type { BuildingKind, Card, GameState } from '../core/types';
import { BUILDINGS, gameMode } from '../core';
import type { ThumbnailFn } from './api';
import type { InfoTarget } from './card-info';
import { el, esc } from './dom';

const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export class Hand {
  private node = el('div', 'gt-hand');
  private ids = '';
  private cardIds: string[] = [];
  private cards: HTMLElement[] = [];
  private kinds: BuildingKind[] = [];

  constructor(parent: HTMLElement, private thumb: ThumbnailFn, private onPick: (index: number) => void, onHover: (target: InfoTarget | null) => void) {
    this.node.setAttribute('role', 'group');
    this.node.setAttribute('aria-label', 'Your hand');
    parent.appendChild(this.node);

    this.node.addEventListener('click', (e) => {
      const i = this.indexOf(e.target);
      if (i >= 0) this.onPick(i);
    });
    const hover = (e: Event): void => {
      const kind = this.kinds[this.indexOf(e.target)];
      onHover(kind ? { kind } : null);
    };
    this.node.addEventListener('pointerover', hover);
    this.node.addEventListener('focusin', (e) => {
      if ((e.target as HTMLElement).matches(':focus-visible')) hover(e);
    });
    this.node.addEventListener('pointerleave', () => onHover(null));
    this.node.addEventListener('focusout', () => onHover(null));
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

  /** Same-size hand: only the slots whose card changed get a new element (and its deal-in animation). */
  private build(s: GameState): void {
    const n = s.hand.length;
    const same = n === this.cards.length && this.cardIds.length === n;
    // Big hands (riddles) are sized by card count in phone.css.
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
    // Card ids restart at 1 every run, so the kind is part of the key.
    this.cardIds = s.hand.map((c) => `${c.id}:${c.kind}`);
    this.kinds = s.hand.map((c) => c.kind);
  }

  private makeCard(card: Card, i: number, n: number, delay: number): HTMLElement {
    const info = BUILDINGS[card.kind];
    const mid = (n - 1) / 2;
    const c = el('div', 'gt-card');
    c.dataset.age = info.age;
    c.tabIndex = 0;
    c.setAttribute('role', 'button');
    c.setAttribute('aria-label', `${info.names[0]}, key ${i + 1}`);
    c.style.setProperty('--i', String(delay));
    c.style.setProperty('--r', `${((i - mid) * 2.4).toFixed(2)}deg`);
    c.style.setProperty('--dy', `${((i - mid) ** 2 * 3).toFixed(1)}px`);
    const rules = info.rules.slice(0, 2).map((r) => `<li>${esc(r)}</li>`).join('');
    const grows = info.maxLevel > 1 && info.names[1] ? `<div class="gt-card-hint">Grows into ${esc(info.names[1])}</div>` : '';
    c.innerHTML =
      `<div class="gt-card-glow"></div>` +
      `<div class="gt-card-ribbon"><span>${esc(info.names[0] ?? card.kind)}</span></div>` +
      `<div class="gt-card-art"><img alt="" draggable="false" src="${esc(this.thumb(card.kind, 1))}"></div>` +
      `<ul class="gt-card-rules">${rules}</ul>${grows}<span class="gt-card-key">${i + 1}</span><span class="gt-card-hit" aria-hidden="true"></span>`;
    return c;
  }
}
