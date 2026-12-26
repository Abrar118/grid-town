import type { BuildingKind, Terrain } from '../core/types';
import { EXTINGUISH_COST, MARVELS, buildingName, districtById } from '../core';
import type { TooltipInfo } from './api';
import { el, esc, signed, tone } from './dom';
import { strikeLine } from './modes-logic';

const TERRAIN: Record<Terrain, string> = { grass: 'Grass', sand: 'Sand', forest: 'Forest', mountain: 'Mountain', water: 'Pond' };

const AFFECTED: BuildingKind[] = ['cottage', 'garden', 'farm'];

export class Tooltip {
  private node: HTMLElement;
  private html = '';
  private w = 0;
  private h = 0;

  constructor(private parent: HTMLElement) {
    this.node = el('div', 'gt-tip gt-paper');
    this.node.setAttribute('aria-hidden', 'true');
    parent.appendChild(this.node);
  }

  show(info: TooltipInfo | null, selected: number | null): void {
    if (!info) {
      this.node.classList.remove('show');
      return;
    }
    const html = this.build(info, selected);
    if (html !== this.html) {
      this.html = html;
      this.node.innerHTML = html;
      this.w = this.node.offsetWidth;
      this.h = this.node.offsetHeight;
    }
    this.move(info.screen);
    this.node.classList.add('show');
  }

  move(screen: { x: number; y: number }): void {
    const pad = 8;
    const vw = this.parent.clientWidth;
    const vh = this.parent.clientHeight;
    let x = screen.x + 18;
    let y = screen.y + 18;
    if (x + this.w > vw - pad) x = screen.x - 18 - this.w;
    if (y + this.h > vh - pad) y = screen.y - 18 - this.h;
    // While a finger drags a card, the note sits above it instead of under the hand.
    if (this.parent.classList.contains('gt-dragging')) {
      x = screen.x - this.w / 2;
      y = screen.y - 44 - this.h;
    }
    x = Math.max(pad, Math.min(x, vw - this.w - pad));
    y = Math.max(pad, Math.min(y, vh - this.h - pad));
    this.node.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }

  private build(info: TooltipInfo, selected: number | null): string {
    const { cell, breakdown, preview, land, request } = info;
    const b = cell.building;
    const pollutedPart = breakdown.parts.some((p) => /pollut|smoke/i.test(p.label));
    const marvel = cell.marvel ? MARVELS[cell.marvel] : null;
    const marvelLine = marvel ? `<div class="gt-tip-marvel"><b>${esc(marvel.name)}</b>${esc(marvel.text)}</div>` : '';
    const extras = () => {
      let x = '';
      if (info.mark) x += `<div class="gt-tip-warn">${strikeLine(info.mark.strike, info.mark.turns, true)}</div>`;
      if (request) {
        const t = request.turnsLeft;
        x += `<div class="gt-tip-req">\u201c${esc(request.text)}\u201d<span>${t <= 0 ? 'due now' : `${t} turn${t === 1 ? '' : 's'} left`}</span></div>`;
      }
      if (cell.floodWarning) x += `<div class="gt-tip-warn">Floods next turn!</div>`;
      if (cell.fireWarning) x += `<div class="gt-tip-warn">Catches fire next turn!</div>`;
      if (cell.burning !== undefined) x += `<div class="gt-tip-warn">On fire! Click to put out (${EXTINGUISH_COST} coins)</div>`;
      return x;
    };
    let out = '';
    if (b) {
      out += `<div class="gt-tip-title">${esc(buildingName(b.kind, b.level))}<span class="gt-tip-lv">Lv ${b.level}</span></div>`;
      out += `<div class="gt-tip-sub">on ${TERRAIN[cell.terrain]}</div>`;
      for (const p of breakdown.parts) {
        out += `<div class="gt-tip-row"><span>${esc(p.label)}</span><i></i><b class="${tone(p.value)}">${signed(p.value)}</b></div>`;
      }
      out += `<div class="gt-tip-row total"><span>Score</span><i></i><b class="${tone(breakdown.total)}">${signed(breakdown.total)}</b></div>`;
      if (cell.polluted && !pollutedPart && AFFECTED.includes(b.kind)) out += `<div class="gt-tip-warn">Polluted: \u22122</div>`;
      if (breakdown.parts.some((p) => p.label === 'No power')) out += `<div class="gt-tip-warn">No power: scores half</div>`;
      if (breakdown.parts.some((p) => p.label === 'Fenced off')) out += `<div class="gt-tip-warn">Fenced off after a reactor leak</div>`;
      if (info.frozen) out += `<div class="gt-tip-frozen">Frozen: no score, no growth</div>`;
      if (cell.marvel === 'spring') out += marvelLine;
      if (info.needs?.length) {
        const rows = info.needs
          .map((n) => {
            const ok = n.have >= n.need;
            return `<div class="gt-tip-need${ok ? ' ok' : ''}"><i>${ok ? '\u2713' : '\u00b7'}</i><span>${esc(n.label)}</span><b>${Math.min(n.have, n.need)}/${n.need}</b></div>`;
          })
          .join('');
        out += `<div class="gt-tip-needs"><div class="gt-tip-needs-h">To grow:</div>${rows}</div>`;
      }
      return out + extras();
    }
    if (cell.locked) {
      out += `<div class="gt-tip-title">Wild land</div>` + marvelLine;
      if (land) {
        out += land.cost === 0
          ? `<div class="gt-tip-buy ok">Click to open (free)</div>`
          : land.affordable
          ? `<div class="gt-tip-buy ok">Buy for ${land.cost} coins</div><div class="gt-tip-sub">Click to buy</div>`
          : `<div class="gt-tip-buy no">Need ${land.cost} coins</div>`;
      } else {
        out += `<div class="gt-tip-sub">Out of reach for now</div>`;
      }
      return out + extras();
    }
    out += `<div class="gt-tip-title">${TERRAIN[cell.terrain]}</div>` + marvelLine;
    if (preview) {
      if (preview.chain >= 2) out += `<div class="gt-tip-chain">Chain \u00d7${preview.chain}</div>`;
      out += `<div class="gt-tip-delta ${tone(preview.delta)}">${signed(preview.delta)}</div>`;
      if (preview.districts?.length) out += `<div class="gt-tip-forms">Forms: ${preview.districts.map((id) => esc(districtById(id).name)).join(', ')}</div>`;
      for (const g of preview.grows) out += `<div class="gt-tip-grow">Grows: ${esc(g.name)}</div>`;
      if (preview.requestsDone.length > 0) out += `<div class="gt-tip-done">Completes a request</div>`;
    } else if (info.blocked) {
      out += `<div class="gt-tip-sub">${esc(info.blocked)}</div>`;
    } else if (cell.terrain === 'grass' || cell.terrain === 'sand') {
      out += `<div class="gt-tip-sub">${selected === null ? 'Pick a card to build' : 'Nothing to build here'}</div>`;
    } else {
      out += `<div class="gt-tip-sub">Can't build here</div>`;
    }
    if (cell.polluted && !pollutedPart) out += `<div class="gt-tip-warn">Polluted: \u22122</div>`;
    if (cell.way) out += `<div class="gt-tip-sub">${cell.way === 'road' ? 'Road' : 'Railway'}</div>`;
    if (cell.annex) out += `<div class="gt-tip-sub">Part of the Megacity</div>`;
    return out + extras();
  }
}
