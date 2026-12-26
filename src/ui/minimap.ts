import { generateArchipelago, scatterMarvels, type LevelDef, type Terrain } from '../core';

const FILL: Record<Terrain, string> = { grass: '#8fbd5a', sand: '#e8d091', forest: '#4f8a4a', mountain: '#9a8f86', water: '#5fa3c4' };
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
    .map((p) => `<circle cx="${n(p.x)}" cy="${n(p.y)}" r="0.45" fill="#fff6b0" stroke="#8a5a12" stroke-width="0.16"/>`)
    .join('');
  // The sea is far wider than the viewBox so it fills whatever shape the panel has.
  return `<svg class="gt-minimap" viewBox="${n(x0)} ${n(y0)} ${n(Math.max(...xs) + SQ3 - x0)} ${n(Math.max(...ys) + 1.8 - y0)}" role="img" aria-label="Map of the island"><rect x="-500" y="-500" width="1000" height="1000" fill="#bcdbe0"/><g stroke="#f4ead2" stroke-width="0.1">${hexes}</g>${dots}</svg>`;
}
