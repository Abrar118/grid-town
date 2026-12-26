import { distance, hexesInRadius, key, neighbors } from './hex';
import { isBuildable } from './island';
import type { IslandShape, IslandSpec } from './levels';
import { nextRandom, seedRng } from './rng';
import type { Cell, CellKey, Hex, Terrain } from './types';

/** Pointy-top axial unit vectors (matches hex.ts neighbors order). */
const DIRS: Hex[] = [
  { q: 1, r: 0 },
  { q: 1, r: -1 },
  { q: 0, r: -1 },
  { q: -1, r: 0 },
  { q: -1, r: 1 },
  { q: 0, r: 1 },
];

export const ARCHIPELAGO_MAX_RADIUS = 7;

interface IslandCenter {
  q: number;
  r: number;
  radius: number;
}

/** Rotate axial coordinates by `steps * 60°` CCW; preserves all distances and straight lines. */
function rotateHex(h: Hex, steps: number): Hex {
  let q = h.q;
  let r = h.r;
  const s = ((steps % 6) + 6) % 6;
  for (let i = 0; i < s; i++) {
    const nq = -r;
    const nr = q + r;
    q = nq;
    r = nr;
  }
  return { q, r };
}

/** Hexes of a single island by outline, all within radius 5. `inner` hexes may hold forests and mountains. */
function shapeHexes(shape: IslandShape): { h: Hex; edge: boolean; lagoon?: boolean }[] {
  const o = { q: 0, r: 0 };
  const pick = (radius: number, keep: (h: Hex, d: number) => boolean): Hex[] => hexesInRadius(o, radius).filter((h) => keep(h, distance(o, h)));
  const x = (h: Hex): number => h.q + h.r / 2;
  let hexes: Hex[];
  switch (shape) {
    case 'crescent':
      hexes = pick(4, (h) => distance(h, { q: 2, r: 0 }) > 2);
      break;
    case 'atoll':
      hexes = pick(4, (h, d) => !(d === 4 && Math.abs(x(h)) < 1.6 && h.r > 0));
      break;
    case 'hourglass':
      hexes = [...hexesInRadius({ q: -3, r: 0 }, 2), ...hexesInRadius({ q: 3, r: 0 }, 2), { q: 0, r: 0 }];
      break;
    case 'star':
      hexes = pick(5, (h, d) => d <= 2 || h.q === 0 || h.r === 0 || h.q + h.r === 0 || (d === 3 && (h.q + 2 * h.r) % 2 === 0));
      break;
    case 'ridge':
      hexes = pick(5, (h) => Math.abs(h.r) <= 1 || (Math.abs(h.r) === 2 && Math.abs(x(h)) <= 3));
      break;
    default:
      hexes = pick(3, () => true);
  }
  const has = new Set(hexes.map(key));
  return hexes.map((h) => {
    const lagoon = shape === 'atoll' && distance(o, h) <= 1;
    return { h, edge: neighbors(h).some((n) => !has.has(key(n))), ...(lagoon ? { lagoon } : {}) };
  });
}

/** Verified island placements fitting within radius 7 with exact bridge/ship gaps. */
function layoutForSpec(spec: IslandSpec): IslandCenter[] {
  const gap0 = spec.gaps[0] ?? 1;
  switch (spec.count) {
    case 1:
      return [{ q: 0, r: 0, radius: spec.radii[0] ?? 3 }];
    case 2: {
      if (gap0 >= 6) {
        // Two islands separated by 6 sea hexes (max radius 8) — too far for any Arcade bridge, built for maglevs.
        return [
          { q: -6, r: 0, radius: 2 },
          { q: 5, r: 0, radius: 2 },
        ];
      }
      if (spec.connection === 'ship' || gap0 >= 4) {
        return [
          { q: -5, r: 0, radius: 2 },
          { q: 4, r: 0, radius: 2 },
        ];
      }
      if (gap0 === 3) {
        return [
          { q: -4, r: 0, radius: 2 },
          { q: 4, r: 0, radius: 2 },
        ];
      }
      if (gap0 === 2) {
        return [
          { q: -4, r: 0, radius: 2 },
          { q: 3, r: 0, radius: 2 },
        ];
      }
      return [
        { q: -3, r: 0, radius: 2 },
        { q: 3, r: 0, radius: 2 },
      ];
    }
    case 3: {
      if (spec.connection === 'ship') {
        // Equilateral triangle: 19+19+19 cells, pairwise gap = 5 (ship-only), max radius = 7.
        return [
          { q: -5, r: 0, radius: 2 },
          { q: 5, r: -5, radius: 2 },
          { q: 0, r: 5, radius: 2 },
        ];
      }
      if (gap0 >= 2) {
        // Pairwise gaps 3/3/3, max radius = 6 (45 cells).
        return [
          { q: -4, r: 2, radius: 2 },
          { q: 4, r: -2, radius: 2 },
          { q: 0, r: -5, radius: 1 },
        ];
      }
      // Gaps 0-1: 1, 0-2: 2, max radius = 6 (45 cells).
      return [
        { q: -3, r: 1, radius: 2 },
        { q: 3, r: 0, radius: 2 },
        { q: 0, r: -5, radius: 1 },
      ];
    }
    case 4: {
      if (spec.connection === 'mixed') {
        // West pair (0-1 gap 1) & East pair (2-3 gap 1), cross-channel gap >= 5 (ship-only), max radius = 7.
        return [
          { q: -5, r: 1, radius: 2 },
          { q: -4, r: 5, radius: 1 },
          { q: 5, r: -1, radius: 2 },
          { q: 4, r: -5, radius: 1 },
        ];
      }
      // All 4 reachable by bridges (gaps 1 & 3), max radius = 6 (52 cells).
      return [
        { q: -4, r: 1, radius: 2 },
        { q: 4, r: -1, radius: 2 },
        { q: 0, r: -4, radius: 1 },
        { q: 0, r: 4, radius: 1 },
      ];
    }
  }
}

/** Returns sea hexes strictly between `from` and `to` if they form a straight axial bridge line of 1..3 sea hexes. */
export function straightBridgeSea(cells: Record<CellKey, Cell>, from: Hex, to: Hex): Hex[] | null {
  const dq = to.q - from.q;
  const dr = to.r - from.r;
  const d = distance(from, to);
  if (d < 2 || d > 4) return null;
  const dir = DIRS.find((u) => u.q * d === dq && u.r * d === dr);
  if (!dir) return null;
  const sea: Hex[] = [];
  for (let i = 1; i < d; i++) {
    const h = { q: from.q + dir.q * i, r: from.r + dir.r * i };
    if (cells[key(h)]) return null;
    sea.push(h);
  }
  return sea;
}

/** Finds the shortest valid straight bridge (1..3 sea hexes) between two different islands, or null. */
export function findBridgeBetween(
  cells: Record<CellKey, Cell>,
  islandA: number,
  islandB: number,
): { from: Hex; to: Hex; sea: Hex[] } | null {
  const aCells = Object.values(cells).filter((c) => (c.islandId ?? 0) === islandA && c.terrain !== 'water');
  const bCells = Object.values(cells).filter((c) => (c.islandId ?? 0) === islandB && c.terrain !== 'water');
  let best: { from: Hex; to: Hex; sea: Hex[] } | null = null;
  for (const a of aCells) {
    for (const b of bCells) {
      const sea = straightBridgeSea(cells, a, b);
      if (sea && (!best || sea.length < best.sea.length)) {
        best = { from: { q: a.q, r: a.r }, to: { q: b.q, r: b.r }, sea };
      }
    }
  }
  return best;
}

function isCoastSand(cells: Record<CellKey, Cell>, c: Cell): boolean {
  return c.terrain === 'sand' && neighbors(c).some((n) => !cells[key(n)] || cells[key(n)].terrain === 'water');
}

function hasAdjTerrain(cells: Record<CellKey, Cell>, c: Cell, t: Terrain): boolean {
  return neighbors(c).some((n) => cells[key(n)]?.terrain === t);
}

/** Maximum map radius allowed for a given spec (8 only for wide maglev channels of gap >= 6). */
const maxRadiusFor = (spec: IslandSpec): number =>
  spec.count === 2 && (spec.gaps[0] ?? 0) >= 6 ? 8 : ARCHIPELAGO_MAX_RADIUS;

/** Validates an archipelago satisfies playability and objective achievability. */
export function validateArchipelago(cells: Record<CellKey, Cell>, spec: IslandSpec): boolean {
  const all = Object.values(cells);
  if (all.length === 0) return false;
  if (all.some((c) => distance({ q: 0, r: 0 }, c) > maxRadiusFor(spec))) return false;

  const buildable = all.filter((c) => isBuildable(c.terrain));
  if (buildable.length < 18) return false;

  // Ensure every island exists and has enough room.
  for (let i = 0; i < spec.count; i++) {
    const ic = all.filter((c) => (c.islandId ?? 0) === i);
    if (ic.length === 0) return false;
    const ib = ic.filter((c) => isBuildable(c.terrain));
    const minIsland = i === 0 ? Math.min(10, Math.floor(ic.length * 0.6)) : 3;
    if (ib.length < minIsland) return false;
    if (spec.needHarbor && !ic.some((c) => isCoastSand(cells, c))) return false;
  }

  if (spec.needSand && all.filter((c) => c.terrain === 'sand').length < spec.needSand) return false;
  if (spec.needMountain && !buildable.some((c) => hasAdjTerrain(cells, c, 'mountain'))) return false;
  if (spec.needPond && !all.some((c) => c.terrain === 'water')) return false;
  if (spec.needForest && !buildable.some((c) => hasAdjTerrain(cells, c, 'forest'))) return false;

  // Verify bridge connectivity for bridgeable maps (all reachable via bridges alone).
  if (spec.connection === 'bridge') {
    const seen = new Set<number>([0]);
    let changed = true;
    while (changed) {
      changed = false;
      for (let i = 0; i < spec.count; i++) {
        if (seen.has(i)) continue;
        for (const s of seen) {
          if (findBridgeBetween(cells, s, i)) {
            seen.add(i);
            changed = true;
            break;
          }
        }
      }
    }
    if (seen.size < spec.count) return false;
  }

  // Verify ship-only maps really cannot be bridged.
  if (spec.connection === 'ship') {
    for (let i = 0; i < spec.count; i++) {
      for (let j = i + 1; j < spec.count; j++) {
        if (findBridgeBetween(cells, i, j)) return false;
      }
    }
  }

  return true;
}

function attemptArchipelago(startRng: number, spec: IslandSpec): { cells: Record<CellKey, Cell>; rng: number } {
  let rng = startRng;
  const rand = (): number => {
    const [v, n] = nextRandom(rng);
    rng = n;
    return v;
  };
  const randInt = (lo: number, hi: number): number => lo + Math.floor(rand() * (hi - lo + 1));

  const rot = Math.floor(rand() * 6);
  const layout = layoutForSpec(spec).map((ic) => ({ ...rotateHex(ic, rot), radius: ic.radius }));
  const flavour = spec.flavour ?? 'balanced';
  const cells: Record<CellKey, Cell> = {};

  const shape = spec.count === 1 ? (spec.shape ?? 'round') : 'round';
  const inner = new Set<CellKey>();

  // Build base grass + sand coastline for each island.
  layout.forEach((ic, islandId) => {
    const center = { q: ic.q, r: ic.r };
    const hexes =
      shape === 'round'
        ? hexesInRadius(center, ic.radius).map((h) => ({ h, edge: distance(center, h) === ic.radius, lagoon: false }))
        : shapeHexes(shape).map((x) => {
            const h = rotateHex(x.h, rot);
            // + 0 turns -0 into 0, which a save would lose.
            return { h: { q: h.q + 0, r: h.r + 0 }, edge: x.edge, lagoon: !!x.lagoon };
          });
    for (const { h, edge: isEdge, lagoon } of hexes) {
      if (!isEdge && !lagoon) inner.add(key(h));
      const sandChance = flavour === 'coast' ? (shape === 'round' ? 0.85 : 0.6) : isEdge ? (shape === 'round' ? 0.65 : 0.45) : 0.12;
      const dry: Terrain = rand() < sandChance ? 'sand' : 'grass';
      const terrain: Terrain = lagoon ? 'water' : dry;
      cells[key(h)] = {
        q: h.q,
        r: h.r,
        terrain,
        variety: rand(),
        building: null,
        locked: false,
        polluted: false,
        floodWarning: false,
        islandId,
      };
    }
  });

  // Add interior terrain clusters per island.
  const placeFeature = (islandId: number, terrain: Terrain, size: number, allowEdge = false): boolean => {
    const ic = layout[islandId];
    const center = { q: ic.q, r: ic.r };
    const candidates = Object.values(cells).filter((c) => {
      if ((c.islandId ?? 0) !== islandId) return false;
      if (c.terrain !== 'grass' && c.terrain !== 'sand') return false;
      return allowEdge ? true : shape === 'round' ? distance(center, c) < ic.radius : inner.has(key(c));
    });
    if (candidates.length === 0) return false;
    const start = candidates[Math.floor(rand() * candidates.length)];
    start.terrain = terrain;
    const blob: Cell[] = [start];
    while (blob.length < size) {
      const frontier = blob.flatMap((b) =>
        neighbors(b)
          .map((n) => cells[key(n)])
          .filter((c) => c && (c.islandId ?? 0) === islandId && c.terrain === 'grass' && (allowEdge || (shape === 'round' ? distance(center, c) < ic.radius : inner.has(key(c))))),
      );
      if (frontier.length === 0) break;
      const pick = frontier[Math.floor(rand() * frontier.length)];
      pick.terrain = terrain;
      blob.push(pick);
    }
    return true;
  };

  layout.forEach((ic, islandId) => {
    if (ic.radius >= 3) {
      const mtCount = flavour === 'mountain' ? randInt(2, 3) : 1;
      const forestCount = flavour === 'mountain' ? 2 : randInt(1, 2);
      for (let i = 0; i < mtCount; i++) placeFeature(islandId, 'mountain', randInt(2, 3));
      for (let i = 0; i < forestCount; i++) placeFeature(islandId, 'forest', randInt(3, 4));
      if (flavour === 'pond' || spec.needPond) {
        if (!placeFeature(islandId, 'water', randInt(1, 2))) placeFeature(islandId, 'water', 1, true);
      } else if (rand() < 0.35 && shape !== 'atoll') {
        placeFeature(islandId, 'water', 1);
      }
    } else if (ic.radius === 2) {
      if (flavour === 'mountain' || (spec.needMountain && islandId === 0)) {
        placeFeature(islandId, 'mountain', randInt(1, 2));
      } else if (rand() < 0.5) {
        placeFeature(islandId, 'mountain', 1);
      }
      placeFeature(islandId, 'forest', randInt(1, 2));
      if ((flavour === 'pond' || spec.needPond) && islandId === 0) placeFeature(islandId, 'water', 1);
    } else {
      // Radius 1 islet: keep mostly buildable; at most 1 forest if room.
      if (rand() < 0.35) placeFeature(islandId, 'forest', 1);
    }
  });

  // Ensure guaranteed features for objective achievability.
  if (spec.needHarbor) {
    for (let i = 0; i < spec.count; i++) {
      const ic = Object.values(cells).filter((c) => (c.islandId ?? 0) === i);
      if (!ic.some((c) => isCoastSand(cells, c))) {
        const edge = ic.find((c) => isBuildable(c.terrain) && neighbors(c).some((n) => !cells[key(n)]));
        if (edge) edge.terrain = 'sand';
      }
    }
  }
  if (spec.needSand) {
    let sandCount = Object.values(cells).filter((c) => c.terrain === 'sand').length;
    const edgeGrass = Object.values(cells).filter((c) => c.terrain === 'grass' && neighbors(c).some((n) => !cells[key(n)]));
    for (const c of edgeGrass) {
      if (sandCount >= spec.needSand) break;
      c.terrain = 'sand';
      sandCount++;
    }
  }
  if (spec.needMountain && !Object.values(cells).some((c) => isBuildable(c.terrain) && hasAdjTerrain(cells, c, 'mountain'))) {
    placeFeature(0, 'mountain', 1, false);
  }
  if (spec.needForest && !Object.values(cells).some((c) => isBuildable(c.terrain) && hasAdjTerrain(cells, c, 'forest'))) {
    placeFeature(0, 'forest', 1, false);
  }
  if (spec.needPond && !Object.values(cells).some((c) => c.terrain === 'water')) {
    placeFeature(0, 'water', 1, false);
  }

  return { cells, rng };
}

/**
 * Deterministic seeded multi-island generator for Arcade levels.
 * Keeps all cells within `ARCHIPELAGO_MAX_RADIUS` (7).
 */
export function generateArchipelago(seed: number, spec: IslandSpec): { cells: Record<CellKey, Cell>; radius: number } {
  let rng = seedRng(seed, 3);
  let best: Record<CellKey, Cell> = {};
  for (let attempt = 0; attempt < 100; attempt++) {
    const res = attemptArchipelago(rng, spec);
    best = res.cells;
    rng = res.rng;
    if (validateArchipelago(best, spec)) break;
  }
  const radius = Math.min(
    maxRadiusFor(spec),
    Math.max(...Object.values(best).map((c) => distance({ q: 0, r: 0 }, c)), 1),
  );
  return { cells: best, radius };
}
