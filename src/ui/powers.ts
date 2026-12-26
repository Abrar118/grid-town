import type { BuildingKind, GameState, PowerId } from '../core/types';
import { BUILDINGS, POWERS, POWER_SLOTS, gameMode } from '../core';
import type { ThumbnailFn, UIHandlers } from './api';
import { el, esc } from './dom';
import { POWER_KEYS, powerPrompt, type PowerMode } from './powers-logic';

const s = 'fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"';
const svg = (inner: string, size = 34) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" ${s} aria-hidden="true">${inner}</svg>`;

/** One small hand-drawn icon per power, drawn in the card's ink colour. */
export const POWER_ICON: Record<PowerId, (size?: number) => string> = {
  'wild-plot': (z) => svg('<path d="M12 3l7.8 4.5v9L12 21l-7.8-4.5v-9z"/><path d="M12 16v-5M12 11c0-2.2-1.6-3.4-3.6-3.4 0 2 1.4 3.4 3.6 3.4zM12 12.5c0-1.9 1.4-3 3.2-3 0 1.8-1.2 3-3.2 3z"/>', z),
  axe: (z) => svg('<path d="M5 20L15 8"/><path d="M13 5.5c2.6-1.6 5.4-1.4 7 .5-.6 3-3 5.2-6 5.5-1.6-1.2-2-3.6-1-6z" fill="currentColor" fill-opacity=".25"/>', z),
  blasting: (z) => svg('<path d="M12 3l1.8 4.6 4.7-1.6-2 4.6 4.5 2-4.6 1.8 1.4 4.8-4.4-2.4L12 21l-1.4-4.2-4.4 2.4 1.4-4.8-4.6-1.8 4.5-2-2-4.6 4.7 1.6z" fill="currentColor" fill-opacity=".25"/>', z),
  drain: (z) => svg('<path d="M12 3c3.2 4 5.4 6.8 5.4 9.6a5.4 5.4 0 0 1-10.8 0C6.6 9.8 8.8 7 12 3z" fill="currentColor" fill-opacity=".25"/><path d="M12 11v6M9.6 14.8L12 17.2l2.4-2.4"/>', z),
  remodel: (z) => svg('<path d="M4 11a8 8 0 0 1 13.5-4.6L20 9"/><path d="M20 4v5h-5"/><path d="M20 13a8 8 0 0 1-13.5 4.6L4 15"/><path d="M4 20v-5h5"/>', z),
  move: (z) => svg('<path d="M12 3v18M3 12h18"/><path d="M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/>', z),
  'rain-charm': (z) => svg('<path d="M7 15a4.2 4.2 0 0 1-.4-8.4A5.4 5.4 0 0 1 17 8a3.6 3.6 0 0 1 .4 7z" fill="currentColor" fill-opacity=".25"/><path d="M8 18l-1 2.4M12 18l-1 2.4M16 18l-1 2.4"/>', z),
};

export interface KindRequest {
  title: string;
  options: { kind: BuildingKind; error: string | null }[];
}

/**
 * Everything the Blessing powers add on screen: the held power cards beside the hand, the "choose one of three"
 * pick (a council-style card the player may put off), the aiming banner, the reason tooltip and the kind picker.
 */
export class Powers {
  private box = el('div', 'gt-powers');
  private slots = el('div', 'gt-power-slots');
  private pending = el('button', 'gt-power-pending');
  private offer = this.layer('gt-power-layer');
  private picker = this.layer('gt-power-layer');
  private banner = el('div', 'gt-brush gt-power-banner');
  private bannerText = el('span');
  private tip = el('div', 'gt-power-tip gt-paper');
  private slotKey = '';
  private offerKey = '';
  private dismissed = '';
  private mode: PowerMode | null = null;
  private lastState: GameState | null = null;
  private onKind: ((k: BuildingKind) => void) | null = null;
  private onCancelOverride: (() => void) | null = null;
  private customBanner = false;
  private run = 0;

  constructor(parent: HTMLElement, handlers: UIHandlers, private thumb: ThumbnailFn) {
    this.box.setAttribute('role', 'group');
    this.box.setAttribute('aria-label', 'Power cards');
    this.pending.type = 'button';
    this.pending.textContent = 'Choose a power';
    this.pending.addEventListener('click', () => {
      this.dismissed = '';
      if (this.lastState) this.update(this.lastState);
    });
    this.pending.hidden = true;
    this.box.append(this.pending, this.slots);

    this.banner.setAttribute('role', 'status');
    const x = el('button', 'gt-power-x', '\u00d7');
    x.type = 'button';
    x.title = 'Cancel (Esc)';
    x.setAttribute('aria-label', 'Cancel');
    x.addEventListener('click', () => {
      if (this.customBanner && this.onCancelOverride) this.onCancelOverride();
      else handlers.onUsePower(null);
    });
    this.banner.append(this.bannerText, x);
    this.banner.hidden = true;
    this.tip.hidden = true;
    this.tip.setAttribute('aria-hidden', 'true');

    this.slots.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-power]');
      if (b) handlers.onUsePower(b.dataset.power as PowerId);
    });
    this.offer.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      const b = t.closest<HTMLElement>('[data-power]');
      if (b) handlers.onChoosePower(b.dataset.power as PowerId);
      else if (t.closest('[data-later]')) this.dismissOffer();
    });
    this.picker.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      const b = t.closest<HTMLButtonElement>('[data-kind]');
      if (b && !b.disabled) {
        const cb = this.onKind;
        this.closePicker();
        cb?.(b.dataset.kind as BuildingKind);
      } else if (t === this.picker || t.closest('[data-cancel]')) this.closePicker();
    });
    parent.append(this.box, this.banner, this.tip, this.offer, this.picker);
  }

  private layer(cls: string): HTMLElement {
    const l = el('div', `gt-layer ${cls}`);
    l.setAttribute('aria-hidden', 'true');
    return l;
  }

  get offerOpen(): boolean {
    return this.offer.classList.contains('show');
  }

  get pickerOpen(): boolean {
    return this.picker.classList.contains('show');
  }

  get aiming(): boolean {
    return this.mode !== null;
  }

  dismissOffer(): void {
    this.dismissed = this.offerKey;
    if (this.lastState) this.update(this.lastState);
  }

  setMode(mode: PowerMode | null): void {
    this.mode = mode;
    if (mode) this.customBanner = false;
    this.banner.hidden = !mode && !this.customBanner;
    if (mode) this.setBannerText(powerPrompt(mode));
    else if (!this.customBanner) this.showTip(null);
    if (this.lastState) this.update(this.lastState);
  }

  private setBannerText(text: string): void {
    const touch = window.matchMedia?.('(pointer: coarse)').matches;
    this.bannerText.textContent = touch ? text.replace(/click or drag/g, 'tap').replace(/\bclick\b/g, 'tap').replace(/\bClick\b/g, 'Tap') : text;
  }

  /** Reuses the aiming banner for Bridge building. Pass null to hide. */
  setCustomBanner(text: string | null, onCancel?: () => void): void {
    this.customBanner = text !== null;
    this.onCancelOverride = text !== null ? (onCancel ?? null) : null;
    this.banner.hidden = !text && !this.mode;
    if (text) this.setBannerText(text);
    else if (this.mode) this.setBannerText(powerPrompt(this.mode));
    else this.showTip(null);
  }

  /** Why the hovered hex is not a valid pick (or a positive bridge cost hint), following the pointer. */
  showTip(text: string | null, screen?: { x: number; y: number }, tone: 'bad' | 'good' = 'bad'): void {
    this.tip.hidden = !text || !screen;
    if (!text || !screen) return;
    if (this.tip.textContent !== text) this.tip.textContent = text;
    this.tip.classList.toggle('good', tone === 'good');
    this.tip.style.transform = `translate(${Math.round(screen.x + 16)}px, ${Math.round(screen.y + 16)}px)`;
  }

  update(st: GameState): void {
    this.lastState = st;
    const isFree = gameMode(st) === 'free';
    this.box.hidden = isFree;
    if (isFree) {
      show(this.offer, false);
      return;
    }
    const placing = st.phase === 'placing';
    const powers = st.powers ?? [];
    const offer = st.powerOffer ?? [];

    const slotKey = powers.join(',');
    if (slotKey !== this.slotKey) {
      this.slotKey = slotKey;
      const full = powers.map((id, i) => {
        const p = POWERS[id];
        return (
          `<button type="button" class="gt-power gt-paper" data-power="${esc(id)}" aria-pressed="false" aria-label="${esc(`${p.name}: ${p.text} Key ${POWER_KEYS[i].toUpperCase()}`)}" style="--i:${i}">` +
          `<span class="gt-power-ico">${POWER_ICON[id](34)}</span><span class="gt-power-name">${esc(p.name)}</span>` +
          `<span class="gt-power-text">${esc(p.text)}</span><span class="gt-power-key">${POWER_KEYS[i].toUpperCase()}</span></button>`
        );
      });
      for (let i = powers.length; i < POWER_SLOTS; i++) full.push('<div class="gt-power-empty" aria-hidden="true"><span>Power slot</span></div>');
      this.slots.innerHTML = full.join('');
    }
    this.slots.querySelectorAll<HTMLElement>('[data-power]').forEach((b) => {
      const on = this.mode?.id === b.dataset.power;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    });
    this.slots.classList.toggle('off', !placing);
    this.slots.classList.toggle('aiming', this.mode !== null);

    const okey = offer.join(',');
    if (okey !== this.offerKey) {
      this.offerKey = okey;
      this.dismissed = '';
      if (okey) this.buildOffer(offer);
    }
    const hidden = this.dismissed === okey;
    const showOffer = placing && offer.length > 0 && !hidden;
    const wasOpen = this.offerOpen;
    this.pending.hidden = !(placing && offer.length > 0 && hidden);
    show(this.offer, showOffer);
    if (showOffer && !wasOpen) this.offer.querySelector<HTMLElement>('[data-power]')?.focus({ preventScroll: true });
  }

  private buildOffer(ids: PowerId[]): void {
    const cards = ids
      .map((id, i) => {
        const p = POWERS[id];
        return `<button type="button" class="gt-pol-card gt-power-card gt-paper" data-power="${esc(id)}" style="--i:${i}">
          <span class="gt-power-ico big">${POWER_ICON[id](46)}</span>
          <span class="gt-pol-card-name">${esc(p.name)}</span>
          <span class="gt-pol-card-text">${esc(p.text)}</span>
          <span class="gt-pol-card-key">${i + 1}</span>
        </button>`;
      })
      .join('');
    this.offer.innerHTML = `
      <div class="gt-council gt-paper" role="dialog" aria-label="A Blessing">
        <div class="gt-label">A Blessing</div>
        <h2 class="gt-brush gt-council-head"><span>Choose a power card</span></h2>
        <p class="gt-council-sub">Keep it until you use it. You can hold ${POWER_SLOTS}; using one takes no turn.</p>
        <div class="gt-pol-cards">${cards}</div>
        <button type="button" class="gt-power-later" data-later="1">Decide later <kbd>Esc</kbd></button>
      </div>`;
  }

  /** Kind picker for wild-plot and remodel: thumbnails like the Cards page; kinds that cannot go there are greyed. */
  pickKind(req: KindRequest, onPick: (k: BuildingKind) => void): void {
    this.onKind = onPick;
    const items = req.options
      .map(
        (o) =>
          `<button type="button" class="gt-kind" data-kind="${esc(o.kind)}"${o.error ? ` disabled title="${esc(o.error)}"` : ''}>` +
          `<span class="gt-card-art"><img alt="" draggable="false"></span><span class="gt-kind-name">${esc(BUILDINGS[o.kind].names[0])}</span></button>`,
      )
      .join('');
    this.picker.innerHTML = `
      <div class="gt-council gt-paper gt-kind-card" role="dialog" aria-label="${esc(req.title)}">
        <div class="gt-label">Power card</div>
        <h2 class="gt-brush gt-council-head"><span>${esc(req.title)}</span></h2>
        <div class="gt-kinds">${items}</div>
        <button type="button" class="gt-power-later" data-cancel="1">Cancel <kbd>Esc</kbd></button>
      </div>`;
    show(this.picker, true);
    const run = ++this.run;
    const imgs = [...this.picker.querySelectorAll<HTMLImageElement>('.gt-kind img')];
    const load = (i: number): void => {
      if (run !== this.run || !imgs[i]) return;
      imgs[i].src = this.thumb(req.options[i].kind, 1);
      window.setTimeout(() => load(i + 1), 0);
    };
    load(0);
    this.picker.querySelector<HTMLElement>('.gt-kind:not(:disabled)')?.focus({ preventScroll: true });
  }

  closePicker(): void {
    this.run++;
    this.onKind = null;
    show(this.picker, false);
  }
}

function show(l: HTMLElement, on: boolean): void {
  l.classList.toggle('show', on);
  l.setAttribute('aria-hidden', String(!on));
}
