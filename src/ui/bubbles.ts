import type { GameState, Hex } from '../core/types';
import { ICON, el, setText } from './dom';

interface Bubble {
  node: HTMLElement;
  text: HTMLElement;
  turns: HTMLElement;
  w: number;
  h: number;
  x: number;
  y: number;
}

const GAP = 6;
const LIFT = 52;

/** Speech bubbles for open resident requests. Elements are reused by request id. */
export class RequestBubbles {
  private layer = el('div', 'gt-bubbles');
  private byId = new Map<number, Bubble>();
  private hidden = false;

  constructor(parent: HTMLElement) {
    this.layer.setAttribute('aria-hidden', 'true');
    parent.appendChild(this.layer);
  }

  setHidden(h: boolean): void {
    if (h === this.hidden) return;
    this.hidden = h;
    this.layer.classList.toggle('off', h);
  }

  place(state: GameState, project: (h: Hex) => { x: number; y: number }): void {
    const live = new Set<number>();
    const items: { b: Bubble; x: number; y: number }[] = [];
    for (const r of state.requests) {
      live.add(r.id);
      let b = this.byId.get(r.id);
      if (!b) {
        const node = el('div', 'gt-bubble');
        const ico = el('span', 'gt-bubble-ico');
        ico.innerHTML = ICON.resident;
        const text = el('span', 'gt-bubble-text');
        const turns = el('span', 'gt-bubble-turns');
        node.append(ico, text, turns);
        this.layer.appendChild(node);
        b = { node, text, turns, w: 0, h: 0, x: NaN, y: NaN };
        this.byId.set(r.id, b);
      }
      const left = r.dueTurn - state.turn;
      setText(b.text, r.text);
      setText(b.turns, `${Math.max(left, 0)}`);
      b.turns.title = `${Math.max(left, 0)} turns left`;
      b.node.classList.toggle('urgent', left <= 1);
      if (!b.w) {
        b.w = b.node.offsetWidth;
        b.h = b.node.offsetHeight;
      }
      const p = project(r.at);
      items.push({ b, x: p.x - b.w / 2, y: p.y - LIFT - b.h });
    }
    for (const [id, b] of this.byId) {
      if (live.has(id)) continue;
      b.node.remove();
      this.byId.delete(id);
    }
    // Stack upwards where bubbles would overlap.
    items.sort((a, c) => c.y - a.y);
    const placed: { x: number; y: number; w: number; h: number }[] = [];
    for (const it of items) {
      let moved = true;
      for (let pass = 0; moved && pass < items.length; pass++) {
        moved = false;
        for (const o of placed) {
          if (it.x < o.x + o.w && it.x + it.b.w > o.x && it.y < o.y + o.h && it.y + it.b.h > o.y) {
            it.y = o.y - it.b.h - GAP;
            moved = true;
          }
        }
      }
      placed.push({ x: it.x, y: it.y, w: it.b.w, h: it.b.h });
      const x = Math.round(it.x);
      const y = Math.round(it.y);
      if (x !== it.b.x || y !== it.b.y) {
        it.b.x = x;
        it.b.y = y;
        it.b.node.style.transform = `translate(${x}px, ${y}px)`;
      }
    }
  }
}
