// Name ribbons over each Town Hall and small warnings over buildings, placed over the 3D scene every frame.
import { slotsAt, workersAt } from '../../campaign';
import type { Campaign } from '../../campaign/types';
import type { Hex } from '../../core/types';
import { el, esc } from '../dom';
import { FLAME, STANDING_TEXT, standingIcon, standingOf } from './hud';
import { jobIcon } from './icons';
import { buildingName, hexOf, leaderOf } from './util';

export interface PinSpec {
  key: string;
  at: Hex;
  cls: string;
  html: string;
  label: string;
  cmd: 'island' | 'cell';
  arg: string;
  /** Leader colour, and the overlord's when there is one. */
  color?: string;
}

export function pinsOf(c: Campaign): PinSpec[] {
  const pins: PinSpec[] = c.factions.map((f) => {
    const who = leaderOf(c, f.id);
    const st = standingOf(c, f.id);
    const serves = f.overlord === undefined ? null : leaderOf(c, f.overlord);
    const mark = st === 'you' || st === 'peace' ? '' : standingIcon(st);
    const lord = serves ? `<i class="gt-cp-lord" style="background: ${serves.css}" title="Serves ${esc(serves.island)}"></i>` : '';
    return {
      key: `isle-${f.id}`,
      at: hexOf(f.hall),
      cls: `gt-cp-pin isle st-${st}`,
      html: `<span class="gt-cp-ribbon">${mark ? `<span class="gt-cp-mark">${mark}</span>` : ''}${esc(who.island)}${lord}</span>`,
      label: `${who.island}${st === 'you' ? ', your island' : `, ${STANDING_TEXT[st].toLowerCase()}`}${serves ? `, serves ${serves.island}` : ''}`,
      cmd: 'island',
      arg: `${f.id}`,
      color: who.css,
    };
  });
  for (const k of c.damaged) {
    if (!c.cells[k]?.building) continue;
    pins.push({ key: `fire-${k}`, at: hexOf(k), cls: 'gt-cp-pin warn fire', html: `<span class="gt-cp-dot">${FLAME}</span>`, label: `${buildingName(c, k)} is burnt`, cmd: 'cell', arg: k });
  }
  for (const [k, cell] of Object.entries(c.cells)) {
    if (cell.islandId !== 0 || !cell.building || c.damaged.includes(k) || workersAt(c, k).length >= slotsAt(c, k)) continue;
    pins.push({ key: `job-${k}`, at: hexOf(k), cls: 'gt-cp-pin warn job', html: `<span class="gt-cp-dot">${jobIcon(cell.building.kind, 18)}<b>+</b></span>`, label: `${buildingName(c, k)} needs a worker`, cmd: 'cell', arg: k });
  }
  return pins;
}

interface Pin {
  node: HTMLButtonElement;
  at: Hex;
  drawn: string;
  x?: number;
  y?: number;
}

export class Pins {
  readonly root = el('div', 'gt-cp-pins');
  private pins = new Map<string, Pin>();

  update(list: PinSpec[]): void {
    const gone = new Set(this.pins.keys());
    for (const spec of list) {
      gone.delete(spec.key);
      let pin = this.pins.get(spec.key);
      if (!pin) {
        const node = el('button');
        node.type = 'button';
        node.dataset.key = spec.key;
        pin = { node, at: spec.at, drawn: '' };
        this.pins.set(spec.key, pin);
        this.root.appendChild(node);
      }
      pin.at = spec.at;
      const drawn = `${spec.cls}|${spec.html}|${spec.label}|${spec.color ?? ''}`;
      if (drawn === pin.drawn) continue;
      pin.drawn = drawn;
      const { node } = pin;
      node.className = `${spec.cls}${pin.x === undefined ? '' : ' placed'}`;
      node.innerHTML = spec.html;
      node.title = spec.label;
      node.setAttribute('aria-label', spec.label);
      node.dataset.cmd = spec.cmd;
      node.dataset.arg = spec.arg;
      if (spec.color) node.style.setProperty('--c', spec.color);
    }
    for (const key of gone) {
      this.pins.get(key)!.node.remove();
      this.pins.delete(key);
    }
  }

  place(project: (h: Hex) => { x: number; y: number }, avoid?: DOMRect | null): void {
    for (const p of this.pins.values()) {
      const at = project(p.at);
      let x = Math.round(at.x);
      let y = Math.round(at.y);
      if (avoid && p.node.classList.contains('isle')) {
        // Keep island name ribbons clear of the rival rail box.
        const pad = 12;
        if (x > avoid.left - 60 && x < avoid.right + 60 && y - 92 < avoid.bottom + pad && y - 40 > avoid.top - pad) {
          y = Math.round(avoid.bottom + 92 + pad);
        }
      }
      if (x === p.x && y === p.y) continue;
      if (p.x === undefined) p.node.classList.add('placed');
      p.x = x;
      p.y = y;
      p.node.style.transform = `translate(${x}px, ${y}px)`;
    }
  }

  clear(): void {
    this.update([]);
  }
}
