import { neighbors, key } from './hex';
import { isBuildable } from './island';
import { nextRandom, seedRng } from './rng';
import type { Cell, CellKey, MarvelId, MarvelInfo } from './types';

export const CHEST_COINS = 6;
/** Paid when a moonstone is built on with a kind that can't grow. */
export const MOONSTONE_POINTS = 4;

export const MARVELS: Record<MarvelId, MarvelInfo> = {
  spring: { id: 'spring', name: 'Hot Spring', text: 'Whatever stands here scores double.' },
  ruins: { id: 'ruins', name: 'Old Ruins', text: 'Build here to earn a Blessing: a choice of power cards.' },
  chest: { id: 'chest', name: 'Treasure', text: `Build here to dig up ${CHEST_COINS} coins.` },
  moonstone: { id: 'moonstone', name: 'Moonstone', text: 'A building placed here starts one level higher.' },
};

/** Marvels on a classic, daily, endless or free island. */
export const CLASSIC_MARVELS: MarvelId[] = ['spring', 'ruins', 'chest', 'moonstone'];

/**
 * Puts marvels on open buildable hexes, well apart, from a seed of its own so the island itself does not change.
 * Chests prefer sand; the rest prefer hexes with room for neighbours. On multi-island maps later marvels go to farther islands.
 */
export function scatterMarvels(cells: Record<CellKey, Cell>, seed: number, ids: MarvelId[]): Record<CellKey, Cell> {
  if (ids.length === 0) return cells;
  let rng = seedRng(seed, 7);
  const out = { ...cells };
  const free = Object.values(out).filter((c) => isBuildable(c.terrain) && !c.locked);
  const islands = [...new Set(free.map((c) => c.islandId ?? 0))].sort((a, b) => a - b);
  const taken: Cell[] = [];
  const room = (c: Cell): number => neighbors(c).filter((n) => out[key(n)] && isBuildable(out[key(n)].terrain)).length;
  const gap = (a: Cell, b: Cell): number => Math.max(Math.abs(a.q - b.q), Math.abs(a.r - b.r), Math.abs(a.q + a.r - b.q - b.r));
  ids.forEach((id, i) => {
    const island = islands[(islands.length - 1 + i) % islands.length];
    const rate = (c: Cell): number =>
      (id === 'chest' ? (c.terrain === 'sand' ? 4 : 0) : room(c)) +
      ((c.islandId ?? 0) === island ? 3 : 0) +
      (taken.length ? Math.min(3, Math.min(...taken.map((t) => gap(t, c)))) * 2 : 0);
    const pool = free.filter((c) => !taken.includes(c));
    if (pool.length === 0) return;
    const scored = pool.map((c) => {
      const [v, next] = nextRandom(rng);
      rng = next;
      return { c, v: rate(c) + v * 3 };
    });
    const best = scored.reduce((a, b) => (b.v > a.v ? b : a)).c;
    taken.push(best);
    out[key(best)] = { ...best, marvel: id };
  });
  return out;
}
