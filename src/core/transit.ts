// Bridges, roads, railways and maglevs. None of them takes a turn.
import { AGES } from './data';
import { BRIDGE_COST_PER_HEX, applyLinkChange, currentAge, gameMode, isIslandConnected, nuclearTools } from './game';
import { distance, hexLineBetween, key, neighbors, parseKey } from './hex';
import { isBuildable } from './island';
import { hasRelic } from './relics';
import { isTainted, maglevsAt } from './scoring';
import type { BridgeType, BuildingKind, Bridge, CellKey, GameEvent, GameState, Hex, MaglevLine, StepResult, Way } from './types';

/** Arcade levels are built around gaps that only ships cross. */
export const ARCADE_BRIDGE_SEA = 3;
export const MAGLEVS_PER_BUILDING = 4;
/** Buildings too tall for a maglev to pass over. */
const TALL: BuildingKind[] = ['habspire', 'exchange', 'megacity', 'maglevhub'];
/** How much longer than the straight line a detour may get before the search gives up. */
const DETOUR = 30;

const copy = (h: Hex): Hex => ({ q: h.q, r: h.r });
const same = (a: Hex, b: Hex): boolean => a.q === b.q && a.r === b.r;
const coins = (n: number): string => `You need ${n} ${n === 1 ? 'coin' : 'coins'}`;

// ---- Bridges -------------------------------------------------------------------------------------------------------

/** Coins for a bridge over `hexes` of sea. */
export const bridgeCost = (state: GameState, hexes: number): number =>
  gameMode(state) === 'free' ? 0 : hexes * (BRIDGE_COST_PER_HEX - (hasRelic(state, 'ferry-token') ? 1 : 0));

/** Open sea or a pond. */
const wet = (state: GameState, h: Hex): boolean => (state.cells[key(h)]?.terrain ?? 'water') === 'water';

/** The hexes a bridge from `from` to `to` would cross, in any direction, or null when it can't be laid. */
export function bridgeSea(state: GameState, from: Hex, to: Hex): Hex[] | null {
  if (wet(state, from) || wet(state, to)) return null;
  const sea = hexLineBetween(from, to);
  if (sea.length === 0 || !sea.every((h) => wet(state, h))) return null;
  return gameMode(state) === 'arcade' && sea.length > ARCADE_BRIDGE_SEA ? null : sea;
}

/** How a bridge looks and what it carries. */
export function bridgeLook(state: GameState, bridge: Pick<Bridge, 'type'>): BridgeType {
  if (bridge.type) return bridge.type;
  const age = AGES.findIndex((a) => a.id === currentAge(state).id);
  return (['timber', 'timber', 'timber', 'timber', 'stone', 'steel', 'road'] as const)[age];
}

/** Why a bridge from `from` to `to` is illegal, or null when valid. */
export function bridgeError(state: GameState, from: Hex, to: Hex): string | null {
  if (state.phase !== 'placing') return 'You cannot build right now';
  if (gameMode(state) !== 'free' && currentAge(state).id === 'stone') return 'Bridges come with the Bronze Age';
  if (wet(state, from) || wet(state, to)) return 'A bridge needs land at both ends';
  const ia = state.cells[key(from)].islandId ?? 0;
  const ib = state.cells[key(to)].islandId ?? 0;
  if (ia === ib) return 'Pick a shore on another island';
  if (!isIslandConnected(state, ia) && !isIslandConnected(state, ib)) return 'One end must be on a connected island';
  const sea = hexLineBetween(from, to);
  if (sea.length === 0) return 'These shores already touch';
  const land = sea.filter((h) => !wet(state, h));
  if (land.length > 0) {
    const own = land.every((h) => [ia, ib].includes(state.cells[key(h)].islandId ?? 0));
    return own ? 'Start and end on the shores that face each other' : 'Another island is in the way';
  }
  if (gameMode(state) === 'arcade' && sea.length > ARCADE_BRIDGE_SEA) return `Bridges reach ${ARCADE_BRIDGE_SEA} sea hexes here`;
  const exists = (state.bridges ?? []).some((b) => (same(b.from, from) && same(b.to, to)) || (same(b.from, to) && same(b.to, from)));
  if (exists) return 'There is already a bridge there';
  const cost = bridgeCost(state, sea.length);
  return state.coins < cost ? coins(cost) : null;
}

export const canBuildBridge = (state: GameState, from: Hex, to: Hex): boolean => bridgeError(state, from, to) === null;

/** Builds a bridge. `type` is only kept where bridge types can be picked; elsewhere the look follows the age. */
export function buildBridge(state: GameState, from: Hex, to: Hex, type?: BridgeType): StepResult {
  const err = bridgeError(state, from, to);
  if (err) throw new Error(`Cannot build bridge: ${err}`);
  const sea = hexLineBetween(from, to);
  const cost = bridgeCost(state, sea.length);
  const bridge: Bridge = { from: copy(from), to: copy(to), sea, ...(type && nuclearTools(state) ? { type } : {}) };
  const events: GameEvent[] = [{ type: 'bridgeBuilt', from: bridge.from, to: bridge.to, sea, cost }];
  const next = { ...state, coins: state.coins - cost, bridges: [...(state.bridges ?? []), bridge] };
  return applyLinkChange(state, next, events, 'bridge');
}

// ---- Roads and railways --------------------------------------------------------------------------------------------

/** Coins per road or rail hex. */
export const wayCost = (state: GameState): number => (gameMode(state) === 'free' ? 0 : 1);

export function wayError(state: GameState, h: Hex, way: Way): string | null {
  if (state.phase !== 'placing') return 'You cannot build right now';
  if (!nuclearTools(state)) return 'Roads and railways come with the Nuclear Age';
  const c = state.cells[key(h)];
  if (!c) return 'Lay it on land';
  if (c.locked) return 'Buy this land first';
  if (!isIslandConnected(state, c.islandId ?? 0)) return 'Connect this island first';
  if (c.building || c.annex) return 'There is a building here';
  if (c.way) {
    const landing = (state.bridges ?? []).some((b) => bridgeLook(state, b) === 'double' && (same(b.from, h) || same(b.to, h)));
    // Both can use a double bridge: the other one goes on a hex beside its end.
    if (landing && c.way !== way) return way === 'rail' ? 'Lay the railway on a hex beside this one; it joins the upper deck' : 'Lay the road on a hex beside this one; it joins the lower deck';
    return `There is already a ${c.way === 'road' ? 'road' : 'railway'} here`;
  }
  if (!isBuildable(c.terrain)) return `A ${way === 'road' ? 'road' : 'railway'} needs open grass or sand`;
  if (isTainted(state, c)) return 'This ground is fenced off';
  return state.coins < wayCost(state) ? coins(wayCost(state)) : null;
}

export function layWay(state: GameState, h: Hex, way: Way): StepResult {
  const err = wayError(state, h, way);
  if (err) throw new Error(`Cannot lay ${way}: ${err}`);
  const k = key(h);
  const next = { ...state, coins: state.coins - wayCost(state), cells: { ...state.cells, [k]: { ...state.cells[k], way } } };
  return applyLinkChange(state, next, [{ type: 'wayBuilt', at: copy(h), way }]);
}

// ---- Maglevs -------------------------------------------------------------------------------------------------------

/** Mountains and tall towers are in the way, except the towers at the line's own two `ends`. */
export function maglevBlocked(state: GameState, h: Hex, ends: CellKey[]): boolean {
  const c = state.cells[key(h)];
  if (!c) return false;
  if (c.terrain === 'mountain') return true;
  if (c.annex) return !ends.includes(c.annex);
  return !!c.building && TALL.includes(c.building.kind) && !ends.includes(key(h));
}

/** Any hex of a Megacity stands for its building. */
const home = (state: GameState, h: Hex): Hex => {
  const annex = state.cells[key(h)]?.annex;
  return annex ? parseKey(annex) : h;
};

/** Shortest way from `from` to `to`, both included, over land and sea; the straight line when it is clear. */
export function maglevPath(state: GameState, a: Hex, b: Hex): Hex[] | null {
  const from = home(state, a);
  const to = home(state, b);
  const ends = [key(from), key(to)];
  const open = (h: Hex): boolean => !maglevBlocked(state, h, ends);
  const straight = [copy(from), ...hexLineBetween(from, to), copy(to)];
  if (straight.every(open)) return straight;
  // A* over every hex. The ellipse bound ends the search when an end is walled in.
  const span = distance(from, to);
  const cost = new Map<CellKey, number>([[ends[0], 0]]);
  const came = new Map<CellKey, Hex>();
  const buckets: Hex[][] = []; // by cost so far plus distance left
  buckets[span] = [copy(from)];
  for (let f = span; f < buckets.length; f++) {
    const list = buckets[f] ?? [];
    while (list.length > 0) {
      let at = list.pop()!;
      const g = cost.get(key(at))!;
      if (g + distance(at, to) < f) continue; // reached more cheaply since it was queued
      if (same(at, to)) {
        const path = [at];
        while (came.has(key(at))) path.push((at = came.get(key(at))!));
        return path.reverse();
      }
      for (const n of neighbors(at)) {
        const k = key(n);
        if ((cost.get(k) ?? Infinity) <= g + 1 || distance(from, n) + distance(n, to) > span + DETOUR || !open(n)) continue;
        cost.set(k, g + 1);
        came.set(k, at);
        (buckets[g + 1 + distance(n, to)] ??= []).push(n);
      }
    }
  }
  return null;
}

const priceOf = (state: GameState, path: Hex[]): number =>
  gameMode(state) === 'free' ? 0 : 4 + Math.floor(path.length / 2) - (hasRelic(state, 'copper-coil') ? 2 : 0);

/** Coins for a maglev between these two (0 when there is no way through). */
export function maglevCost(state: GameState, from: Hex, to: Hex): number {
  const path = maglevPath(state, from, to);
  return path ? priceOf(state, path) : 0;
}

export function maglevError(state: GameState, start: Hex, end: Hex): string | null {
  const from = home(state, start);
  const to = home(state, end);
  if (state.phase !== 'placing') return 'You cannot build right now';
  if (!nuclearTools(state)) return 'Maglevs come with the Nuclear Age';
  const a = state.cells[key(from)];
  const b = state.cells[key(to)];
  if (!a?.building || !b?.building) return 'A maglev runs from one building to another';
  if (same(from, to)) return 'Pick two different buildings';
  if (!isIslandConnected(state, a.islandId ?? 0) && !isIslandConnected(state, b.islandId ?? 0)) return 'One end must be on a connected island';
  const linked = (state.maglevs ?? []).some((m) => (same(m.from, from) && same(m.to, to)) || (same(m.from, to) && same(m.to, from)));
  if (linked) return 'These two are already linked';
  if (maglevsAt(state, from) >= MAGLEVS_PER_BUILDING || maglevsAt(state, to) >= MAGLEVS_PER_BUILDING) {
    return `A building takes ${MAGLEVS_PER_BUILDING} maglev lines at most`;
  }
  const path = maglevPath(state, from, to);
  if (!path) return 'Mountains or towers wall the way in';
  const cost = priceOf(state, path);
  return state.coins < cost ? coins(cost) : null;
}

/** Links two buildings (and so their islands). Buildings that waited for a maglev grow at once. */
export function buildMaglev(state: GameState, from: Hex, to: Hex): StepResult {
  const err = maglevError(state, from, to);
  if (err) throw new Error(`Cannot build maglev: ${err}`);
  const path = maglevPath(state, from, to)!;
  const lines = state.maglevs ?? [];
  const line: MaglevLine = { id: lines.reduce((n, m) => Math.max(n, m.id), 0) + 1, from: copy(path[0]), to: copy(path[path.length - 1]), path };
  const next = { ...state, coins: state.coins - priceOf(state, path), maglevs: [...lines, line] };
  return applyLinkChange(state, next, [{ type: 'maglevBuilt', line }], 'maglev');
}

// ---- Removing ------------------------------------------------------------------------------------------------------

/** What "Remove" would take away at this hex: `id` is the bridge's index or the line's id (0 for a way). */
export function linkAt(state: GameState, h: Hex): { what: 'way' | 'bridge' | 'maglev'; id: number } | null {
  const c = state.cells[key(h)];
  if (c?.way) return { what: 'way', id: 0 };
  const built = !!c?.building;
  const here = (x: Hex): boolean => same(x, h);
  const bridge = (state.bridges ?? []).findIndex((b) => b.sea.some(here) || (!built && (here(b.from) || here(b.to))));
  if (bridge >= 0) return { what: 'bridge', id: bridge };
  // On a building, Remove means the building, unless the line is built under all the way and has no other hex to click.
  const line = (state.maglevs ?? []).find((m) => m.path.some(here) && (!built || m.path.every((p) => state.cells[key(p)]?.building)));
  return line ? { what: 'maglev', id: line.id } : null;
}

export function removeLink(state: GameState, h: Hex): StepResult {
  const link = state.phase === 'placing' && nuclearTools(state) ? linkAt(state, h) : null;
  if (!link) throw new Error(`Nothing to remove at ${key(h)}`);
  let next: GameState;
  if (link.what === 'way') {
    const { way: _way, ...bare } = state.cells[key(h)];
    next = { ...state, cells: { ...state.cells, [key(h)]: bare } };
  } else if (link.what === 'bridge') {
    next = { ...state, bridges: state.bridges!.filter((_, i) => i !== link.id) };
  } else {
    next = { ...state, maglevs: state.maglevs!.filter((m) => m.id !== link.id) };
  }
  return applyLinkChange(state, next, [{ type: 'linkRemoved', what: link.what, at: copy(h) }]);
}
