import { hexesInRadius, key, neighbors } from './hex';
import { BUILDINGS, buildingName } from './data';
import { isPowered } from './power';
import type { Building, Cell, CellKey, GameState, Hex, PolicyId, ScoreBreakdown } from './types';

const ORIGIN: Hex = { q: 0, r: 0 };
/** Offsets of every hex within distance 2, excluding the hex itself. */
const NEAR_OFFSETS = hexesInRadius(ORIGIN, 2).filter((h) => h.q !== 0 || h.r !== 0);

export function hasPolicy(state: GameState, id: PolicyId): boolean {
  return state.policies.includes(id);
}

/** The 6 touching hexes, in neighbors() order. null = off the map (sea). */
export function adjacentCells(state: GameState, h: Hex): (Cell | null)[] {
  return neighbors(h).map((n) => state.cells[key(n)] ?? null);
}

/** Cells within distance 2 (not including `h`); off-map hexes are left out. */
export function nearCells(state: GameState, h: Hex): Cell[] {
  const out: Cell[] = [];
  for (const o of NEAR_OFFSETS) {
    const c = state.cells[key({ q: h.q + o.q, r: h.r + o.r })];
    if (c) out.push(c);
  }
  return out;
}

/** Sea (off the map) and ponds both count as water. */
export function isWater(c: Cell | null): boolean {
  return c === null || c.terrain === 'water';
}

/** Does `b` count as this kind? Tenements, Hab towers and the Megacity are part of the cottage family. */
export function isKind(b: Building | null | undefined, kind: string): boolean {
  return !!b && (b.kind === kind || (kind === 'cottage' && (b.kind === 'tenement' || b.kind === 'habspire' || b.kind === 'megacity')));
}

/** Fenced off after a reactor leak. */
export const isTainted = (state: GameState, c: Cell): boolean => (c.tainted ?? 0) > state.turn;

/** Nothing can be built here: a road or railway, part of a Megacity, or fenced off. */
export const isBlocked = (state: GameState, c: Cell): boolean => !!c.way || !!c.annex || isTainted(state, c);

/** How many maglev lines end at `h`. */
export const maglevsAt = (state: GameState, h: Hex): number =>
  (state.maglevs ?? []).filter((m) => (m.from.q === h.q && m.from.r === h.r) || (m.to.q === h.q && m.to.r === h.r)).length;

/** Modes where being short of power costs points. Campaign (a classic-mode state) counts power by its own rules. */
const powerCounts = (state: GameState): boolean => state.mode === 'free' || state.mode === 'endless' || state.mode === 'arcade';

/** Under a storm's ice: no score and no growth until it thaws. */
export const isFrozen = (state: GameState, c: Cell): boolean => (c.frozenUntil ?? 0) > state.turn;

export function scoreCell(state: GameState, h: Hex): ScoreBreakdown {
  const cell = state.cells[key(h)];
  const b = cell?.building;
  if (!cell || !b || cell.burning !== undefined) return { total: 0, parts: [] }; // a burning building scores nothing
  if (isFrozen(state, cell)) return { total: 0, parts: [{ label: 'Frozen', value: 0 }] };
  if (isTainted(state, cell)) return { total: 0, parts: [{ label: 'Fenced off', value: 0 }] };

  const parts: { label: string; value: number }[] = [];
  const add = (label: string, value: number): void => {
    if (value !== 0) parts.push({ label, value });
  };
  const adj = adjacentCells(state, h);
  const near = nearCells(state, h);
  const count = (kind: string): number => adj.filter((c) => isKind(c?.building, kind)).length;
  const nearCount = (kind: string): number => near.filter((c) => isKind(c.building, kind)).length;
  const touching = (t: string): number => adj.filter((c) => c?.terrain === t).length;
  const has = (id: PolicyId): boolean => hasPolicy(state, id);
  const byWay = (way: 'road' | 'rail'): boolean => adj.some((c) => c?.way === way);
  const smoke = has('clean-air') ? -1 : -2;
  /** Base score by level (the last value repeats). */
  const base = (...v: number[]): number => v[Math.min(b.level, v.length) - 1];

  const name = buildingName(b.kind, b.level);
  switch (b.kind) {
    case 'cottage': {
      parts.push({ label: name, value: base(1, 2, 4) });
      add('Gardens nearby', count('garden'));
      const cottages = count('cottage');
      add('Neighbours', has('row-houses') ? cottages : Math.min(cottages, has('big-families') ? 3 : 2));
      if (!has('guild-hall')) add('Workshops nearby', -2 * count('workshop'));
      add('Smithies nearby', (has('clean-air') ? -1 : -2) * count('smithy'));
      add('Factory smoke', (has('clean-air') ? -1 : -2) * nearCount('factory'));
      if (cell.polluted) add('Smoke', smoke);
      break;
    }
    case 'garden': {
      parts.push({ label: name, value: base(2, 4, 7) });
      add('Crowded gardens', -count('garden'));
      if (has('green-charter')) add('Green Charter', 2);
      if (cell.polluted) add('Smoke', smoke);
      break;
    }
    case 'market': {
      if (count('cottage') === 0) {
        parts.push({ label: 'No cottage next door', value: 0 });
      } else {
        parts.push({ label: name, value: base(1, 2, 4) });
        const cottages = has('market-charter')
          ? hexesInRadius(h, 3).filter((n) => (n.q !== h.q || n.r !== h.r) && isKind(state.cells[key(n)]?.building, 'cottage')).length
          : nearCount('cottage');
        add('Cottages near', cottages);
        if (has('market-day')) add('Market Day', 2 * count('market'));
        if (byWay('road')) add('Road', 1);
      }
      break;
    }
    case 'farm': {
      let sum = base(1, 3, 5);
      parts.push({ label: name, value: sum });
      const water = Math.min(3, adj.filter(isWater).length);
      add('Water', water);
      add('Farm neighbours', count('farm'));
      sum += water + count('farm');
      if (has('harvest-fair')) add('Harvest Fair', sum);
      if (cell.polluted) add('Smoke', smoke);
      break;
    }
    case 'workshop': {
      parts.push({ label: name, value: base(3, 5, 8) });
      add('Wild land', (has('timber-rights') ? 2 : 1) * touching('forest') + touching('mountain'));
      add('Quarry', count('quarry'));
      break;
    }
    case 'teahouse': {
      parts.push({ label: name, value: 2 });
      add('Markets nearby', 2 * count('market'));
      add('Cottages nearby', count('cottage'));
      break;
    }
    case 'school': {
      parts.push({ label: name, value: 2 });
      add('Cottages near', nearCount('cottage'));
      break;
    }
    case 'lighthouse':
      parts.push({ label: name, value: 1 });
      break;
    case 'fishinghut': {
      parts.push({ label: name, value: base(1, 3) });
      add('Water', Math.min(3, adj.filter(isWater).length));
      if (has('fishers-guild')) add("Fishers' Guild", 2);
      break;
    }
    case 'well':
      parts.push({ label: name, value: 1 });
      add('Cottages nearby', Math.min(3, count('cottage')));
      break;
    case 'shrine': {
      parts.push({ label: name, value: base(2, 4) });
      add('Mountains', touching('mountain'));
      if (has('sacred-grounds')) add('Sacred Grounds', 2);
      break;
    }
    case 'granary':
      parts.push({ label: name, value: base(1, 3) });
      add('Farms nearby', count('farm'));
      break;
    case 'potter':
      parts.push({ label: name, value: 2 });
      add('Water', adj.filter(isWater).length);
      break;
    case 'pasture': {
      parts.push({ label: name, value: base(1, 3) });
      add('Farms nearby', count('farm') + count('pasture'));
      add('Crowded by homes', -count('cottage'));
      break;
    }
    case 'quarry':
      parts.push({ label: name, value: 2 });
      add('Mountains', touching('mountain') * (has('stonemasons') ? 2 : 1));
      break;
    case 'smithy': {
      parts.push({ label: name, value: base(3, 5) });
      add('Quarry and rock', count('quarry') + touching('mountain') * (has('stonemasons') ? 2 : 1));
      break;
    }
    case 'watchtower':
      parts.push({ label: name, value: 1 });
      add('Buildings on sand', near.filter((c) => c.building && c.terrain === 'sand').length);
      break;
    case 'inn':
      parts.push({ label: name, value: base(1, 3) });
      add('Markets nearby', 2 * count('market'));
      add('Workshops nearby', count('workshop'));
      break;
    case 'chapel': {
      parts.push({ label: name, value: base(2, 4) });
      add('Cottages near', Math.min(4, nearCount('cottage')));
      if (has('sacred-grounds')) add('Sacred Grounds', 2);
      break;
    }
    case 'windmill':
      if (touching('forest') > 0) {
        parts.push({ label: 'Forest blocks the wind', value: 0 });
      } else {
        parts.push({ label: name, value: 2 });
        add('Farms nearby', count('farm'));
      }
      break;
    case 'castle': {
      parts.push({ label: name, value: 4 });
      add('Houses near', near.filter((c) => isKind(c.building, 'cottage') && c.building!.level >= 2).length);
      add('Noisy neighbours', -2 * (count('workshop') + count('smithy')));
      break;
    }
    case 'factory':
      parts.push({ label: name, value: base(5, 7) });
      add('Workshops nearby', count('workshop') + count('smithy'));
      break;
    case 'harbor': {
      parts.push({ label: name, value: 2 });
      add('Sea', Math.min(6, 2 * adj.filter(isWater).length));
      if (has('fishers-guild')) add("Fishers' Guild", 2);
      break;
    }
    case 'tenement':
      parts.push({ label: name, value: base(3, 5) });
      add('Gardens nearby', -count('garden'));
      break;
    case 'railstation':
      parts.push({ label: name, value: 1 });
      add('Different kinds near', new Set(near.flatMap((c) => (c.building ? [c.building.kind] : []))).size);
      if (byWay('rail')) add('Railway', 2);
      break;
    case 'park':
      parts.push({ label: name, value: 3 });
      add('Crowded parks', -count('park'));
      break;
    case 'hospital':
      parts.push({ label: name, value: 2 });
      add('Homes near', Math.min(6, nearCount('cottage')));
      break;
    case 'solar':
      parts.push({ label: name, value: 3 });
      if (touching('forest') === 0) add('Open sky', 1);
      add('Sand', touching('sand'));
      break;
    case 'coalplant':
      parts.push({ label: name, value: 4 });
      add('Homes near', -2 * nearCount('cottage'));
      break;
    case 'hydro':
      parts.push({ label: name, value: 3 });
      add('Water', adj.filter(isWater).length);
      break;
    case 'reactor':
      parts.push({ label: name, value: base(8, 14) });
      add('Homes next door', -3 * count('cottage'));
      break;
    case 'caskyard':
      parts.push({ label: name, value: 1 });
      add('Homes next door', -count('cottage'));
      break;
    case 'vault':
      parts.push({ label: name, value: 3 });
      add('Mountains', touching('mountain'));
      break;
    case 'isotopelab':
      parts.push({ label: name, value: 4 });
      add('Reactors near', 2 * nearCount('reactor'));
      add('Care and study near', nearCount('hospital') + nearCount('school'));
      break;
    case 'shelter':
      parts.push({ label: name, value: 1 });
      add('Homes next door', Math.min(3, count('cottage')));
      break;
    case 'habspire':
      parts.push({ label: name, value: base(6, 10, 16) });
      add('Gardens and parks', count('garden') + count('park'));
      break;
    case 'exchange':
      parts.push({ label: name, value: base(5, 9) });
      add('Homes near', Math.min(6, nearCount('cottage')));
      if (byWay('road')) add('Road', 1);
      break;
    case 'skyfarm':
      parts.push({ label: name, value: 5 });
      add('Hab towers', count('habspire'));
      break;
    case 'maglevhub':
      parts.push({ label: name, value: 4 });
      add('Maglev lines', 2 * maglevsAt(state, h));
      break;
    case 'megacity':
      parts.push({ label: name, value: 40 });
      add('Maglev lines', 3 * maglevsAt(state, h));
      break;
  }
  if (cell.terrain === 'sand' && has('coastal-trade')) add('Coastal Trade', 2);
  if (has('patronage') && b.level === BUILDINGS[b.kind].maxLevel) add('Patronage', 1);
  if (cell.marvel === 'spring') add('Hot Spring', Math.max(0, parts.reduce((s, p) => s + p.value, 0)));
  if (powerCounts(state) && !isPowered(state, h)) {
    const full = parts.reduce((s, p) => s + p.value, 0);
    add('No power', Math.floor(full / 2) - full);
  }

  return { total: parts.reduce((s, p) => s + p.value, 0), parts };
}

export function buildingScoreSum(state: GameState): number {
  let sum = 0;
  for (const c of Object.values(state.cells)) if (c.building) sum += scoreCell(state, c).total;
  return sum;
}

export function totalScore(state: GameState): number {
  return buildingScoreSum(state) + state.growthBonus + state.requestBonus + (state.extraBonus ?? 0);
}

/** Smoke radius of a level 1 smoker; a level 2 building smokes one step further. */
export const SMOKE_RADIUS: Record<string, number> = { workshop: 1, smithy: 1, factory: 2, coalplant: 2 };

/**
 * Sets `polluted` on every cell: a workshop or smithy smokes cells within 1 (2 once grown), a factory within 2 (3).
 * A garden clears the 6 cells touching it, a park every cell within 2 of it, a solar farm its own cell.
 * Returns the same object if nothing changes.
 */
export function recomputePollution(cells: Record<CellKey, Cell>): Record<CellKey, Cell> {
  const smoky = new Set<CellKey>();
  const clean = new Set<CellKey>();
  for (const c of Object.values(cells)) {
    const b = c.building;
    if (!b) continue;
    const r = SMOKE_RADIUS[b.kind];
    if (r !== undefined) for (const n of hexesInRadius(c, r + (b.level >= 2 ? 1 : 0))) smoky.add(key(n));
    else if (b.kind === 'garden') for (const n of neighbors(c)) clean.add(key(n));
    else if (b.kind === 'park') for (const n of hexesInRadius(c, 2)) clean.add(key(n));
    else if (b.kind === 'solar') clean.add(key(c));
  }
  let out = cells;
  for (const [k, c] of Object.entries(cells)) {
    const polluted = smoky.has(k) && !clean.has(k);
    if (c.polluted !== polluted) {
      if (out === cells) out = { ...cells };
      out[k] = { ...c, polluted };
    }
  }
  return out;
}
