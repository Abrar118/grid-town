import { key, neighbors } from './hex';
import type { BuildingKind, FutureKind, GameState, Hex } from './types';

/** Power made or used, by level (the last value repeats). A hydro plant makes its number per touching water or sea hex. */
export const POWER: Partial<Record<BuildingKind, { makes?: number[]; uses?: number[] }>> = {
  coalplant: { makes: [4] },
  hydro: { makes: [1] },
  solar: { makes: [2] },
  reactor: { makes: [10, 18] },
  habspire: { uses: [2, 3, 5] },
  exchange: { uses: [2, 4] },
  skyfarm: { uses: [2] },
  isotopelab: { uses: [2] },
  maglevhub: { uses: [2] },
  megacity: { uses: [12] },
};
export const MAGLEV_POWER = 1;
/** Reactors whose waste each store takes. */
export const STORAGE: Partial<Record<BuildingKind, number>> = { caskyard: 2, vault: 6 };

const FUTURE: Record<FutureKind, true> = {
  coalplant: true, hydro: true, reactor: true, caskyard: true, vault: true, isotopelab: true,
  shelter: true, habspire: true, exchange: true, skyfarm: true, maglevhub: true, megacity: true,
};
/** One of the kinds that came with power and the Nuclear Age. */
export const isFuture = (kind: BuildingKind): boolean => kind in FUTURE;

/** Islands joined by bridges or maglevs, sharing power and waste storage. */
export interface PowerNet {
  islands: number[];
  made: number;
  used: number;
  short: boolean;
  reactors: number;
  storage: number;
}

interface Grid {
  nets: PowerNet[];
  of: Map<number, PowerNet>;
}

/** States are never changed in place, so one count per state object is enough. */
const cache = new WeakMap<GameState, Grid>();

function grid(state: GameState): Grid {
  const hit = cache.get(state);
  if (hit) return hit;
  const parent = new Map<number, number>();
  const root = (i: number): number => {
    let at = i;
    while (parent.has(at)) at = parent.get(at)!;
    return at;
  };
  const islandAt = (h: Hex): number => state.cells[key(h)]?.islandId ?? 0;
  for (const link of [...(state.bridges ?? []), ...(state.maglevs ?? [])]) {
    const a = root(islandAt(link.from));
    const b = root(islandAt(link.to));
    if (a !== b) parent.set(b, a);
  }
  const byRoot = new Map<number, PowerNet>();
  const of = new Map<number, PowerNet>();
  const netOf = (island: number): PowerNet => {
    let net = of.get(island);
    if (net) return net;
    const r = root(island);
    net = byRoot.get(r);
    if (!net) byRoot.set(r, (net = { islands: [], made: 0, used: 0, short: false, reactors: 0, storage: 0 }));
    net.islands.push(island);
    of.set(island, net);
    return net;
  };
  for (const c of Object.values(state.cells)) {
    const net = netOf(c.islandId ?? 0);
    const b = c.building;
    if (!b) continue;
    // Waste is there whether or not anyone is working, and sealed casks stay sealed.
    if (b.kind === 'reactor') net.reactors++;
    net.storage += STORAGE[b.kind] ?? 0;
    const p = POWER[b.kind];
    if (!p || (c.tainted ?? 0) > state.turn) continue; // a fenced-off building neither makes nor uses power
    const at = (v: number[]): number => v[Math.min(b.level, v.length) - 1];
    if (p.uses) net.used += at(p.uses);
    if (!p.makes) continue;
    const wet = b.kind !== 'hydro' ? 1 : neighbors(c).filter((n) => (state.cells[key(n)]?.terrain ?? 'water') === 'water').length;
    net.made += at(p.makes) * wet;
  }
  for (const line of state.maglevs ?? []) netOf(islandAt(line.from)).used += MAGLEV_POWER;
  const nets = [...byRoot.values()];
  for (const net of nets) {
    net.islands.sort((a, b) => a - b);
    net.short = net.used > net.made;
  }
  const out = { nets, of };
  cache.set(state, out);
  return out;
}

export const powerNets = (state: GameState): PowerNet[] => grid(state).nets;

export const netOfIsland = (state: GameState, island: number): PowerNet | undefined => grid(state).of.get(island);

/** False when the building here needs power and its net is short of it. */
export function isPowered(state: GameState, h: Hex): boolean {
  const c = state.cells[key(h)];
  if (!c?.building || !POWER[c.building.kind]?.uses) return true;
  return !netOfIsland(state, c.islandId ?? 0)?.short;
}

/** Some reactor has nowhere to put its waste. */
export const wasteShort = (state: GameState): boolean => powerNets(state).some((n) => n.reactors > n.storage);
