import { generateArchipelago, scatterMarvels, type GameState, type LevelDef, type Terrain } from '../core';

const FILL: Record<Terrain, string> = { grass: '#6f8740', sand: '#c9ad76', forest: '#3d5e32', mountain: '#7c736a', water: '#2c5a6c' };
const SQ3 = Math.sqrt(3);
const HEX = [0, 1, 2, 3, 4, 5].map((i) => [Math.sin((i * Math.PI) / 3), -Math.cos((i * Math.PI) / 3)]);
const n = (v: number): number => Math.round(v * 100) / 100;

/** The island a level is played on, seen from above: the same map a new run with this seed gets. */
export function minimapSvg(seed: number, lvl: LevelDef): string {
  const cells = Object.values(scatterMarvels(generateArchipelago(seed, lvl.islands).cells, seed, lvl.marvels ?? []));
  const at = cells.map((c) => ({ c, x: SQ3 * (c.q + c.r / 2), y: 1.5 * c.r }));
  const xs = at.map((p) => p.x);
  const ys = at.map((p) => p.y);
  const x0 = Math.min(...xs) - SQ3;
  const y0 = Math.min(...ys) - 1.8;
  const hexes = at
    .map(({ c, x, y }) => {
      const faded = c.locked ? 0.5 : (c.islandId ?? 0) !== 0 ? 0.82 : 1;
      const points = HEX.map(([dx, dy]) => `${n(x + dx)},${n(y + dy)}`).join(' ');
      return `<polygon points="${points}" fill="${FILL[c.terrain]}"${faded < 1 ? ` opacity="${faded}"` : ''}/>`;
    })
    .join('');
  // Dots come after every hex so no neighbour covers them.
  const dots = at
    .filter((p) => p.c.marvel)
    .map((p) => `<circle cx="${n(p.x)}" cy="${n(p.y)}" r="0.45" fill="#f0d082" stroke="#5a3c12" stroke-width="0.16"/>`)
    .join('');
  // The sea is far wider than the viewBox so it fills whatever shape the panel has.
  return `<svg class="gt-minimap" viewBox="${n(x0)} ${n(y0)} ${n(Math.max(...xs) + SQ3 - x0)} ${n(Math.max(...ys) + 1.8 - y0)}" role="img" aria-label="Map of the island"><rect x="-500" y="-500" width="1000" height="1000" fill="#1c3c4a"/><g stroke="#182a30" stroke-width="0.1">${hexes}</g>${dots}</svg>`;
}

/** Live chart of the player's current islands, bridges, maglevs and buildings for the brass compass window. */
export function stateMinimapSvg(state: GameState): string {
  const cells = Object.values(state.cells);
  if (cells.length === 0) {
    return `<svg class="gt-minimap" viewBox="-5 -5 10 10" role="img" aria-label="Island chart"><rect x="-50" y="-50" width="100" height="100" fill="#1c3c4a"/></svg>`;
  }
  const at = cells.map((c) => ({ c, x: SQ3 * (c.q + c.r / 2), y: 1.5 * c.r }));
  const xs = at.map((p) => p.x);
  const ys = at.map((p) => p.y);
  const pad = 2.4;
  const x0 = Math.min(...xs) - pad;
  const y0 = Math.min(...ys) - pad;
  const w = Math.max(8, Math.max(...xs) + pad - x0);
  const h = Math.max(8, Math.max(...ys) + pad - y0);
  const size = Math.max(w, h);
  const cx = x0 + w / 2;
  const cy = y0 + h / 2;
  const vx = cx - size / 2;
  const vy = cy - size / 2;

  const bridges = (state.bridges ?? [])
    .map((b) => {
      const x1 = SQ3 * (b.from.q + b.from.r / 2);
      const y1 = 1.5 * b.from.r;
      const x2 = SQ3 * (b.to.q + b.to.r / 2);
      const y2 = 1.5 * b.to.r;
      return `<line x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}" stroke="#c29548" stroke-width="0.65" stroke-linecap="round"/>`;
    })
    .join('');

  const maglevs = (state.maglevs ?? [])
    .map((m) => {
      const x1 = SQ3 * (m.from.q + m.from.r / 2);
      const y1 = 1.5 * m.from.r;
      const x2 = SQ3 * (m.to.q + m.to.r / 2);
      const y2 = 1.5 * m.to.r;
      return `<line x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}" stroke="#e8c980" stroke-width="0.45" stroke-dasharray="0.9 0.6"/>`;
    })
    .join('');

  const hexes = at
    .map(({ c, x, y }) => {
      const op = c.locked ? 0.42 : 1;
      const pts = HEX.map(([dx, dy]) => `${n(x + dx * 0.96)},${n(y + dy * 0.96)}`).join(' ');
      return `<polygon points="${pts}" fill="${FILL[c.terrain]}"${op < 1 ? ` opacity="${op}"` : ''}/>`;
    })
    .join('');

  const ways = at
    .filter(({ c }) => c.way)
    .map(({ c, x, y }) => `<circle cx="${n(x)}" cy="${n(y)}" r="0.32" fill="${c.way === 'rail' ? '#3a2c22' : '#d2c2a2'}"/>`)
    .join('');

  const blds = at
    .filter(({ c }) => c.building)
    .map(({ c, x, y }) => {
      const lv = c.building!.level;
      const r = lv >= 3 ? 0.62 : lv === 2 ? 0.5 : 0.38;
      const col = c.burning !== undefined ? '#c8523d' : lv >= 3 ? '#f0d082' : '#e8d8b4';
      return `<circle cx="${n(x)}" cy="${n(y)}" r="${r}" fill="${col}" stroke="#261608" stroke-width="0.16"/>`;
    })
    .join('');

  return (
    `<svg class="gt-minimap" viewBox="${n(vx)} ${n(vy)} ${n(size)} ${n(size)}" role="img" aria-label="Island chart">` +
    `<rect x="${n(vx - 10)}" y="${n(vy - 10)}" width="${n(size + 20)}" height="${n(size + 20)}" fill="#1c3c4a"/>` +
    `${bridges}${maglevs}<g stroke="#182a30" stroke-width="0.08">${hexes}</g>${ways}${blds}` +
    `</svg>`
  );
}
