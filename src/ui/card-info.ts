import type { BridgeType, BuildingKind, GameState, Hex, IslandPlan, PowerId } from '../core/types';
import { AGES, BUILDINGS, POWER, POWERS, buildingName, isPowered, key, removeError, scoreCell, upgradeCost } from '../core';
import type { ThumbnailFn } from './api';
import { el, esc, signed } from './dom';
import { STAT_ICONS, spriteImg } from './frame/icons';
import { bridgeTypeInfo, islandPlanInfo, linkToolInfo, type LinkTool } from './nuclear-ui';

export type InfoTarget =
  | { kind: BuildingKind }
  | { power: PowerId }
  | { island: true }
  | { islandPlan: IslandPlan }
  | { bridgeType: BridgeType }
  | { link: LinkTool };

const ISLAND_TEXT = 'Raise a new island in open sea using one of 4 plans.';

/**
 * Compact aged parchment tag shown when hovering a card/tool/bridge or inspecting a placed building.
 */
export class CardInfo {
  private node = el('aside', 'gt-info fr-tag');
  private html = '';
  private hover: InfoTarget | null = null;
  private inspect: Hex | null = null;
  private state: GameState | null = null;
  private anchorX: number | null = null;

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

  setHover(target: InfoTarget | null, anchor?: HTMLElement | null): void {
    this.hover = target;
    if (anchor && target) {
      const pr = this.parent.getBoundingClientRect();
      const ar = anchor.getBoundingClientRect();
      this.anchorX = ar.left - pr.left + ar.width / 2;
    } else if (!target) {
      this.anchorX = null;
    }
    this.draw();
  }

  update(state: GameState, _picked: InfoTarget | null, inspect: Hex | null, show: boolean): void {
    this.state = show ? state : null;
    this.inspect = inspect;
    if (!show) {
      this.hover = null;
      this.anchorX = null;
    }
    this.draw();
  }

  /** Card pictures are redrawn after a graphics change. */
  invalidate(): void {
    this.html = '';
  }

  private draw(): void {
    // Only show hover tag for the hovered item, or inspection tag when a placed building is clicked.
    // Don't permanently float a picked card's help box over the map!
    const target = this.hover;
    const html = !this.state ? '' : target ? this.card(target) : this.inspect ? this.building(this.state, this.inspect) : '';
    const inspecting = !target && !!this.inspect && !!html;
    this.node.hidden = html === '';
    this.node.classList.toggle('inspecting', inspecting);
    if (this.node.hidden) return;
    if (html !== this.html) {
      this.html = html;
      this.node.innerHTML = `<div class="gt-info-body">${html}</div>`;
    }
    this.position(inspecting);
  }

  private position(inspecting: boolean): void {
    if (inspecting || this.anchorX === null) {
      this.node.style.left = '';
      this.node.style.right = '';
      return;
    }
    const vw = this.parent.clientWidth;
    const w = this.node.offsetWidth || 260;
    const pad = 12;
    const left = Math.max(pad, Math.min(vw - w - pad, this.anchorX - 42));
    this.node.style.right = 'auto';
    this.node.style.left = `${Math.round(left)}px`;
  }

  private card(t: InfoTarget): string {
    if ('island' in t) return `<div class="fr-tag-title">Island</div><div class="fr-tag-note">${esc(ISLAND_TEXT)}</div>`;
    if ('islandPlan' in t) {
      const p = islandPlanInfo(t.islandPlan);
      return `<div class="fr-tag-title">${esc(p.label)}</div><div class="fr-tag-note">${esc(p.desc)}</div>`;
    }
    if ('bridgeType' in t) {
      const bt = bridgeTypeInfo(t.bridgeType);
      return `<div class="fr-tag-title">${esc(bt.label)} bridge</div><div class="fr-tag-note">${esc(bt.desc)}</div>`;
    }
    if ('link' in t) {
      const lt = linkToolInfo(t.link);
      return `<div class="fr-tag-title">${esc(lt.label)}</div><div class="fr-tag-note">${esc(lt.desc)}</div>`;
    }
    if ('power' in t) return `<div class="fr-tag-title">${esc(POWERS[t.power].name)}</div><div class="fr-tag-note">${esc(POWERS[t.power].text)}</div>`;
    return this.buildingTag(t.kind);
  }

  private buildingTag(kind: BuildingKind): string {
    const info = BUILDINGS[kind];
    const age = AGES.find((a) => a.id === info.age)?.name.replace(/ Age$/, '') ?? '';
    const stats: string[] = [];
    if (info.rules[0]) {
      stats.push(`<span>${spriteImg(STAT_ICONS.score, 16, 'fr-tag-ico')}${esc(info.rules[0])}</span>`);
    }
    const pwr = POWER[kind];
    if (pwr?.makes?.[0]) {
      stats.push(`<span>${spriteImg(STAT_ICONS.power, 16, 'fr-tag-ico')}Makes ${pwr.makes[0]} power</span>`);
    } else if (pwr?.uses?.[0]) {
      stats.push(`<span>${spriteImg(STAT_ICONS.power, 16, 'fr-tag-ico')}Uses ${pwr.uses[0]} power</span>`);
    }
    const note = info.growHints[0] ?? info.rules[1] ?? info.blurb;
    return (
      `<div class="fr-tag-title">${esc(info.names[0])}<span class="gt-tag-age">${esc(age)}</span></div>` +
      (stats.length ? `<div class="fr-tag-stats">${stats.join('')}</div>` : '') +
      (note ? `<div class="fr-tag-note">${esc(note)}</div>` : '')
    );
  }

  private building(s: GameState, hex: Hex): string {
    const cell = s.cells[key(hex)];
    const b = cell?.building;
    if (!b) return '';
    const cost = upgradeCost(s, hex);
    const remErr = removeError(s, hex);
    const unpowered = !isPowered(s, hex);
    const taintedLeft = (cell.tainted ?? 0) > s.turn ? (cell.tainted ?? 0) - s.turn : 0;
    const up =
      cost === null
        ? `<button type="button" class="fr-tool-btn gt-tag-btn" disabled>${cell.burning !== undefined ? 'On fire' : 'Top level'}</button>`
        : `<button type="button" class="fr-tool-btn gt-tag-btn" data-act="upgrade" ${s.coins < cost ? 'disabled' : ''}>Upgrade ${spriteImg(STAT_ICONS.coin, 14)}${cost}</button>`;
    const rem = remErr
      ? `<button type="button" class="fr-tool-btn gt-tag-btn" disabled title="${esc(remErr)}">Remove</button>`
      : `<button type="button" class="fr-tool-btn gt-tag-btn" data-act="remove">Remove</button>`;
    const warn =
      (unpowered ? `<div class="gt-info-warn">No power — scores half.</div>` : '') +
      (taintedLeft > 0 ? `<div class="gt-info-warn">Fenced off (${taintedLeft} turn${taintedLeft === 1 ? '' : 's'}).</div>` : '') +
      (remErr ? `<div class="fr-tag-note">${esc(remErr)}</div>` : '');
    const rule = BUILDINGS[b.kind].rules[0] ?? '';
    return (
      `<button type="button" class="gt-info-x" data-act="close" aria-label="Close">\u00d7</button>` +
      `<div class="gt-info-head">` +
      `<span class="gt-info-pic"><img alt="" draggable="false" src="${esc(this.thumb(b.kind, b.level))}"></span>` +
      `<div class="gt-info-meta">` +
      `<div class="fr-tag-title">${esc(buildingName(b.kind, b.level))}</div>` +
      `<div class="fr-tag-stats"><span>${spriteImg(STAT_ICONS.score, 16, 'fr-tag-ico')}${signed(scoreCell(s, hex).total)}</span><span>Lv ${b.level}</span></div>` +
      `</div></div>` +
      warn +
      (rule ? `<div class="fr-tag-note">${esc(rule)}</div>` : '') +
      `<div class="gt-info-acts">${up}${rem}</div>`
    );
  }
}
