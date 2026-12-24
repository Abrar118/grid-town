import type { BuildingKind, GameState, PowerId } from '../core/types';
import { AGES, BUILDINGS, POWERS, gameMode } from '../core';
import type { ThumbnailFn } from './api';
import type { InfoTarget } from './card-info';
import { el, esc } from './dom';
import { POWER_ICON } from './powers';
import { FREE_POWER_IDS, type PowerMode } from './powers-logic';

/** Little island on a patch of sea: sand beach, grass top, a tree and a hut roof. */
const ISLAND_ICON = `<svg viewBox="0 0 50 44" width="100%" height="100%" aria-hidden="true">
  <rect width="50" height="44" fill="#7cc4d8"/>
  <path d="M0 34 Q8 31 16 34 T32 34 T50 34 V44 H0Z" fill="#5eaec7" opacity=".7"/>
  <polygon points="25,8 42,17 42,31 25,40 8,31 8,17" fill="#e8d49a" stroke="#b79a54" stroke-width="1.2"/>
  <polygon points="25,12 37,19 37,29 25,36 13,29 13,19" fill="#8cc860" stroke="#5f9a3c" stroke-width="1"/>
  <rect x="24" y="19" width="2.4" height="6" fill="#7a5532"/>
  <circle cx="25.2" cy="17.5" r="5" fill="#3f8f43"/>
  <polygon points="29,28 33,24 37,28" fill="#c9553d"/>
  <rect x="30" y="28" width="6" height="4" fill="#f1e2bd"/>
</svg>`;

/**
 * Free build dock: scrollable palette of all 28 building cards grouped by age,
 * plus free power buttons (Axe, Blasting, Drain, Move, Remodel).
 */
export class FreePalette {
  private root = el('div', 'gt-palette gt-paper');
  private scroll = el('div', 'gt-palette-scroll');
  private powersBox = el('div', 'gt-free-powers');
  private buttons = new Map<BuildingKind, HTMLButtonElement>();
  private islandBtn: HTMLButtonElement | null = null;
  private built = false;
  private run = 0;

  constructor(
    parent: HTMLElement,
    private thumb: ThumbnailFn,
    private onPickKind: (kind: BuildingKind | null) => void,
    private onPickPower: (id: PowerId | null) => void,
    private onPickIsland: (on: boolean) => void,
    onHover: (target: InfoTarget | null) => void,
  ) {
    this.root.hidden = true;
    this.root.setAttribute('role', 'region');
    this.root.setAttribute('aria-label', 'Free build palette');

    this.powersBox.setAttribute('role', 'group');
    this.powersBox.setAttribute('aria-label', 'Free powers');
    this.powersBox.innerHTML = FREE_POWER_IDS.map((id) => {
      const p = POWERS[id];
      return `<button type="button" class="gt-chip gt-free-power" data-free-power="${esc(id)}" aria-pressed="false">${POWER_ICON[id](16)}<span>${esc(p.name)}</span></button>`;
    }).join('');

    this.scroll.setAttribute('role', 'group');
    this.scroll.setAttribute('aria-label', 'All buildings');

    const hover = (e: Event): void => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-pal-kind], [data-free-power], [data-pal-island]');
      const { palKind, freePower } = b?.dataset ?? {};
      onHover(!b ? null : palKind ? { kind: palKind as BuildingKind } : freePower ? { power: freePower as PowerId } : { island: true });
    };
    this.root.addEventListener('pointerover', hover);
    this.root.addEventListener('focusin', (e) => {
      if ((e.target as HTMLElement).matches(':focus-visible')) hover(e);
    });
    this.root.addEventListener('pointerleave', () => onHover(null));
    this.root.addEventListener('focusout', () => onHover(null));
    // A plain mouse wheel scrolls the row sideways, so every card can be reached without a trackpad.
    this.scroll.addEventListener('wheel', (e) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      e.preventDefault();
      this.scroll.scrollLeft += e.deltaY;
    }, { passive: false });

    this.root.append(this.powersBox, this.scroll);
    parent.appendChild(this.root);

    this.scroll.addEventListener('click', (e) => {
      const isl = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-pal-island]');
      if (isl) return this.onPickIsland(!isl.classList.contains('selected'));
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-pal-kind]');
      if (!b) return;
      const kind = b.dataset.palKind as BuildingKind;
      this.onPickKind(b.classList.contains('selected') ? null : kind);
    });
    this.powersBox.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-free-power]');
      if (!b) return;
      const id = b.dataset.freePower as PowerId;
      this.onPickPower(b.classList.contains('on') ? null : id);
    });
  }

  invalidate(): void {
    this.built = false;
    this.buttons.clear();
    this.islandBtn = null;
    this.scroll.textContent = '';
    this.run++;
  }

  update(state: GameState, selectedKind: BuildingKind | null, powerMode: PowerMode | null, islandAim = false): void {
    const show = gameMode(state) === 'free';
    this.root.hidden = !show;
    if (!show) return;
    if (!this.built) this.build();
    if (this.islandBtn) {
      this.islandBtn.classList.toggle('selected', islandAim);
      this.islandBtn.setAttribute('aria-pressed', String(islandAim));
    }
    for (const [kind, b] of this.buttons) {
      const on = selectedKind === kind;
      b.classList.toggle('selected', on);
      b.setAttribute('aria-pressed', String(on));
    }
    this.powersBox.querySelectorAll<HTMLButtonElement>('[data-free-power]').forEach((b) => {
      const on = powerMode?.id === b.dataset.freePower;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    });
  }

  private build(): void {
    this.built = true;
    this.buttons.clear();
    this.scroll.textContent = '';
    const land = el('div', 'gt-pal-group');
    land.append(el('div', 'gt-pal-age', 'Sea'));
    const landRow = el('div', 'gt-pal-items');
    const isl = el('button', 'gt-pal-card gt-pal-island');
    isl.type = 'button';
    isl.dataset.palIsland = '1';
    isl.dataset.age = 'modern';
    isl.setAttribute('aria-label', 'Island');
    isl.setAttribute('aria-pressed', 'false');
    isl.innerHTML = `<span class="gt-pal-art">${ISLAND_ICON}</span><span class="gt-pal-name">Island</span>`;
    this.islandBtn = isl;
    landRow.append(isl);
    land.append(landRow);
    this.scroll.append(land);
    const allKinds: BuildingKind[] = [];
    for (const age of AGES) {
      const infos = Object.values(BUILDINGS).filter((b) => b.age === age.id);
      if (infos.length === 0) continue;
      const group = el('div', 'gt-pal-group');
      group.append(el('div', 'gt-pal-age', age.name));
      const row = el('div', 'gt-pal-items');
      for (const info of infos) {
        const b = el('button', 'gt-pal-card');
        b.type = 'button';
        b.dataset.palKind = info.kind;
        b.dataset.age = info.age;
        b.setAttribute('aria-label', info.names[0]);
        b.setAttribute('aria-pressed', 'false');
        b.innerHTML = `<span class="gt-pal-art"><img alt="" draggable="false"></span><span class="gt-pal-name">${esc(info.names[0])}</span>`;
        this.buttons.set(info.kind, b);
        allKinds.push(info.kind);
        row.append(b);
      }
      group.append(row);
      this.scroll.append(group);
    }
    const run = ++this.run;
    const load = (i: number): void => {
      const kind = allKinds[i];
      if (!kind || run !== this.run) return;
      const img = this.buttons.get(kind)?.querySelector('img');
      if (img) img.src = this.thumb(kind, 1);
      window.setTimeout(() => load(i + 1), 0);
    };
    load(0);
  }
}
