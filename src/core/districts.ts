import { key, neighbors } from './hex';
import { isBuildable } from './island';
import { isBlocked, isKind } from './scoring';
import type { BuildingKind, DistrictId, DistrictInfo, GameState, Hex } from './types';

/** Coins paid with every district. */
export const DISTRICT_COINS = 2;

const d = (id: DistrictId, name: string, bonus: number, ...kinds: [BuildingKind, BuildingKind, BuildingKind]): DistrictInfo => ({ id, name, kinds, bonus });

/**
 * Three buildings that all touch each other form a district. Each one counts once per run.
 * Ordered by age, so earlier ones can be made from the first cards on.
 */
export const DISTRICTS: DistrictInfo[] = [
  d('village-green', 'Village Green', 4, 'cottage', 'cottage', 'garden'),
  d('market-row', 'Market Row', 5, 'market', 'market', 'cottage'),
  d('breadbasket', 'Breadbasket', 5, 'farm', 'farm', 'farm'),
  d('craft-yard', 'Craft Yard', 5, 'workshop', 'workshop', 'market'),
  d('fishers-wharf', "Fishers' Wharf", 6, 'fishinghut', 'fishinghut', 'market'),
  d('pilgrims-rest', "Pilgrims' Rest", 6, 'shrine', 'garden', 'well'),
  d('harvest-home', 'Harvest Home', 6, 'granary', 'farm', 'farm'),
  d('potters-lane', "Potters' Lane", 6, 'potter', 'market', 'cottage'),
  d('herders-meadow', "Herders' Meadow", 6, 'pasture', 'pasture', 'farm'),
  d('tea-garden', 'Tea Garden', 6, 'teahouse', 'garden', 'cottage'),
  d('iron-works', 'Iron Works', 8, 'quarry', 'smithy', 'workshop'),
  d('harbour-watch', 'Harbour Watch', 8, 'lighthouse', 'watchtower', 'fishinghut'),
  d('town-square', 'Town Square', 8, 'inn', 'chapel', 'market'),
  d('royal-court', 'Royal Court', 9, 'castle', 'chapel', 'garden'),
  d('scholars-corner', "Scholars' Corner", 7, 'school', 'garden', 'cottage'),
  d('millers-rise', "Miller's Rise", 8, 'windmill', 'granary', 'farm'),
  d('steam-quarter', 'Steam Quarter', 9, 'factory', 'railstation', 'tenement'),
  d('grand-port', 'Grand Port', 9, 'harbor', 'market', 'inn'),
  d('green-city', 'Green City', 9, 'park', 'hospital', 'cottage'),
  d('solar-commons', 'Solar Commons', 9, 'solar', 'park', 'school'),
];

export const districtById = (id: DistrictId): DistrictInfo => DISTRICTS.find((x) => x.id === id)!;

const ORDERS = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];

/** New districts formed by the building at `h`: every triangle of touching hexes it is part of is checked. */
export function districtsAt(state: GameState, h: Hex): { id: DistrictId; at: Hex[] }[] {
  const have = new Set((state.districts ?? []).map((x) => x.id));
  const ring = neighbors(h);
  const self = state.cells[key(h)]?.building;
  if (!self) return [];
  const found: { id: DistrictId; at: Hex[] }[] = [];
  for (let i = 0; i < 6; i++) {
    const at = [{ q: h.q, r: h.r }, ring[i], ring[(i + 1) % 6]];
    const b = at.map((x) => state.cells[key(x)]?.building);
    if (!b[1] || !b[2]) continue;
    for (const info of DISTRICTS) {
      if (have.has(info.id)) continue;
      if (!ORDERS.some((o) => o.every((slot, j) => isKind(b[slot], info.kinds[j])))) continue;
      have.add(info.id);
      found.push({ id: info.id, at });
    }
  }
  return found;
}

/** Hexes where one more building would complete a new district: two of its three already touch each other and the hex. */
export function districtSpots(state: GameState): { id: DistrictId; kind: BuildingKind; at: Hex }[] {
  const have = new Set((state.districts ?? []).map((x) => x.id));
  const left = DISTRICTS.filter((x) => !have.has(x.id));
  const spots = new Map<string, { id: DistrictId; kind: BuildingKind; at: Hex }>();
  for (const c of Object.values(state.cells)) {
    if (c.building || c.locked || isBlocked(state, c) || !isBuildable(c.terrain)) continue;
    const ring = neighbors(c);
    for (let i = 0; i < 6; i++) {
      const a = state.cells[key(ring[i])]?.building;
      const b = state.cells[key(ring[(i + 1) % 6])]?.building;
      if (!a || !b) continue;
      for (const info of left) {
        const o = ORDERS.find((x) => isKind(a, info.kinds[x[0]]) && isKind(b, info.kinds[x[1]]));
        if (o) spots.set(`${key(c)} ${info.id}`, { id: info.id, kind: info.kinds[o[2]], at: { q: c.q, r: c.r } });
      }
    }
  }
  return [...spots.values()];
}
