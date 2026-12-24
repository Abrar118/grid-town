import type { BuildingKind, GameState, Hex, PowerId } from '../core/types';
import { AGES, BUILDINGS, POWERS, buildingName, key, scoreCell, upgradeCost } from '../core';
import type { ThumbnailFn } from './api';
import { placementLines, worksWith } from './cards-data';
import { el, esc, signed } from './dom';

export type InfoTarget = { kind: BuildingKind } | { power: PowerId } | { island: true };

const ISLAND_TEXT = 'Raises a new island from the open sea. Leave a hex of sea between islands, then join them with a bridge (X).';

const list = (lines: string[]): string => `<ul>${lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`;

/**
 * Side panel: everything a card does (rules, growth, placement) for the hovered or picked card,
 * or (free build) the placed building the player clicked, with its Upgrade and Remove buttons.
 */
export class CardInfo {
  private node = el('aside', 'gt-info gt-paper');
  private html = '';
  private hover: InfoTarget | null = null;
  private picked: InfoTarget | null = null;
  private inspect: Hex | null = null;
  private state: GameState | null = null;

  constructor(
    private parent: HTMLElement,
    private thumb: ThumbnailFn,
    handlers: { onUpgrade(hex: Hex): void; onRemove(hex: Hex): void; onInspect(hex: Hex | null): void },
  ) {
    this.node.hidden = true;
    this.node.setAttribute('aria-label', 'Card details');
    parent.appendChild(this.node);
    this.node.addEventListener('click', (e) => {
      const act = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-act]')?.dataset.act;
      if (!act || !this.inspect) return;
      if (act === 'upgrade') handlers.onUpgrade(this.inspect);
      else if (act === 'remove') handlers.onRemove(this.inspect);
      else handlers.onInspect(null);
    });
  }

  setHover(target: InfoTarget | null): void {
    this.hover = target;
    this.draw();
  }

  update(state: GameState, picked: InfoTarget | null, inspect: Hex | null, show: boolean): void {
    this.state = show ? state : null;
    this.picked = picked;
    this.inspect = inspect;
    if (!show) this.hover = null;
    this.draw();
  }

  /** Card pictures are redrawn after a graphics change. */
  invalidate(): void {
    this.html = '';
  }

  private draw(): void {
    const target = this.hover ?? this.picked;
    const html = !this.state ? '' : target ? this.card(target) : this.inspect ? this.building(this.state, this.inspect) : '';
    this.node.hidden = html === '';
    // The status card above is a different height in each mode.
    const above = this.node.hidden ? null : this.parent.querySelector('.gt-status');
    if (above) this.node.style.setProperty('--top', `${Math.round(above.getBoundingClientRect().bottom - this.parent.getBoundingClientRect().top + 16)}px`);
    if (html === this.html) return;
    this.html = html;
    this.node.innerHTML = `<div class="gt-info-body">${html}</div>`;
  }

  private card(t: InfoTarget): string {
    if ('island' in t) return `<div class="gt-info-title">Island</div><p>${esc(ISLAND_TEXT)}</p>`;
    if ('power' in t) return `<div class="gt-info-title">${esc(POWERS[t.power].name)}</div><p>${esc(POWERS[t.power].text)}</p>`;
    return this.head(t.kind, 1, AGES.find((a) => a.id === BUILDINGS[t.kind].age)!.name) + this.rules(t.kind);
  }

  private head(kind: BuildingKind, level: 1 | 2 | 3, sub: string): string {
    return (
      `<div class="gt-info-head"><span class="gt-pal-art"><img alt="" draggable="false" src="${esc(this.thumb(kind, level))}"></span>` +
      `<div><div class="gt-info-title">${esc(buildingName(kind, level))}</div><div class="gt-label">${esc(sub)}</div></div></div>`
    );
  }

  private rules(kind: BuildingKind): string {
    const info = BUILDINGS[kind];
    const place = placementLines(info);
    const works = worksWith(kind);
    return (
      `<p>${esc(info.blurb)}</p>` +
      (place.length ? `<div class="gt-label">Where</div>${list(place)}` : '') +
      `<div class="gt-label">Score</div>${list(info.rules)}` +
      (info.growHints.length ? `<div class="gt-label">Grows</div>${list(info.growHints)}` : '') +
      (works.length ? `<div class="gt-label">Works with</div><p>${esc(works.join(', '))}</p>` : '')
    );
  }

  private building(s: GameState, hex: Hex): string {
    const cell = s.cells[key(hex)];
    const b = cell?.building;
    if (!b) return '';
    const cost = upgradeCost(s, hex);
    const up =
      cost === null
        ? `<button type="button" class="gt-chip" disabled>${cell.burning !== undefined ? 'On fire' : 'Top level'}</button>`
        : `<button type="button" class="gt-chip" data-act="upgrade" ${s.coins < cost ? 'disabled' : ''}>Upgrade (${cost} coins)</button>`;
    return (
      `<button type="button" class="gt-info-x" data-act="close" aria-label="Close">\u00d7</button>` +
      this.head(b.kind, b.level, `Level ${b.level} \u00b7 scores ${signed(scoreCell(s, hex).total)}`) +
      `<div class="gt-info-acts">${up}<button type="button" class="gt-chip" data-act="remove">Remove</button></div>` +
      this.rules(b.kind)
    );
  }
}
