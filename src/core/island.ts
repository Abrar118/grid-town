import { distance, hexesInRadius, key, neighbors } from './hex';
import { nextRandom, seedRng } from './rng';
import type { Cell, CellKey, Terrain } from './types';

const MIN_BUILDABLE = 69;
/** Open (unlocked) buildable cells every island starts with: 60 placements plus a little slack. */
export const MIN_OPEN_BUILDABLE = 63;
/** At most this many shore cells start locked (a stretch of wild beach to buy); at least 6 so "buy 6 land" is possible. */
const MAX_LOCKED = 10;

export function isBuildable(t: Terrain): boolean {
  return t === 'grass' || t === 'sand';
}

/** Deterministic per seed. Retries internally until the island meets the design. */
export function generateIsland(seed: number, radius: number): Record<CellKey, Cell> {
  let rng = seedRng(seed, 1);
  let cells: Record<CellKey, Cell> = {};
  for (let attempt = 0; attempt < 80; attempt++) {
    const result = attemptIsland(rng, radius);
    cells = result.cells;
    rng = result.rng;
    const n = (f: (t: Terrain) => boolean): number => Object.values(cells).filter((c) => f(c.terrain)).length;
    // A cluster can get boxed in and come out short; such islands are rerolled.
    if (n(isBuildable) >= MIN_BUILDABLE && n((t) => t === 'forest') >= 8 && n((t) => t === 'mountain') >= 3) break;
  }
  return lockShore(cells, rng, radius);
}

/** Locks a seeded stretch of the outer beach so there is land to buy, keeping MIN_OPEN_BUILDABLE cells open. */
function lockShore(cells: Record<CellKey, Cell>, startRng: number, radius: number): Record<CellKey, Cell> {
  const buildable = Object.values(cells).filter((c) => isBuildable(c.terrain)).length;
  const count = Math.min(MAX_LOCKED, buildable - MIN_OPEN_BUILDABLE);
  const angle = (c: Cell): number => Math.atan2((c.r * Math.sqrt(3)) / 2, c.q + c.r / 2);
  const shore = Object.values(cells)
    .filter((c) => distance({ q: 0, r: 0 }, c) === radius)
    .sort((a, b) => angle(a) - angle(b));
  const [v] = nextRandom(startRng);
  const from = Math.floor(v * shore.length);
  for (let i = 0, locked = 0; i < shore.length && locked < count; i++) {
    const c = shore[(from + i) % shore.length];
    if (!isBuildable(c.terrain)) continue;
    c.locked = true;
    locked++;
  }
  return cells;
}

function attemptIsland(startRng: number, radius: number): { cells: Record<CellKey, Cell>; rng: number } {
  let rng = startRng;
  const rand = (): number => {
    const [v, n] = nextRandom(rng);
    rng = n;
    return v;
  };
  const randInt = (lo: number, hi: number): number => lo + Math.floor(rand() * (hi - lo + 1));

  const cells: Record<CellKey, Cell> = {};
  const origin = { q: 0, r: 0 };
  for (const h of hexesInRadius(origin, radius)) {
    const d = distance(origin, h);
    let terrain: Terrain = 'grass';
    if (d === radius) terrain = rand() < 0.3 ? 'water' : 'sand';
    else if (d === radius - 1) terrain = rand() < 0.25 ? 'sand' : 'grass';
    cells[key(h)] = {
      q: h.q,
      r: h.r,
      terrain,
      variety: rand(),
      building: null,
      locked: false,
      polluted: false,
      floodWarning: false,
    };
  }

  const inner = Object.values(cells).filter((c) => distance(origin, c) >= 2 && distance(origin, c) <= radius - 1);

  /** Grows a blob of `size` cells of `terrain` starting from a random free interior cell. */
  const cluster = (terrain: Terrain, size: number): void => {
    const free = inner.filter((c) => c.terrain === 'grass');
    if (free.length === 0) return;
    const start = free[Math.floor(rand() * free.length)];
    const blob: Cell[] = [start];
    start.terrain = terrain;
    while (blob.length < size) {
      const frontier: Cell[] = [];
      for (const b of blob) {
        for (const n of neighbors(b)) {
          const c = cells[key(n)];
          if (c && c.terrain === 'grass' && distance(origin, c) >= 2 && distance(origin, c) <= radius - 1) frontier.push(c);
        }
      }
      if (frontier.length === 0) break;
      const pick = frontier[Math.floor(rand() * frontier.length)];
      pick.terrain = terrain;
      blob.push(pick);
    }
  };

  for (let i = randInt(1, 2); i > 0; i--) cluster('mountain', randInt(3, 5));
  for (let i = randInt(2, 3); i > 0; i--) cluster('forest', randInt(4, 7));
  if (rand() < 0.5) cluster('water', randInt(1, 2));

  return { cells, rng };
}
