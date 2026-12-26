// The Arcade map of one chapter as a GameState, so the game's own renderer can draw it: an islet per level,
// riddle and chest, misty until reached, with landmarks for stars won. Pure: no DOM, no Three.
import { BUILDINGS, LEVELS, getChapter, getLevel, key, newGame } from '../core';
import type { Bridge, BuildingKind, Cell, GameState, Hex, Level, SeasonId, Terrain } from '../core/types';
import type { ArcadeProgress } from '../storage';
import { CHESTS, chapterAll, chestState, levelOpen } from './journey';

export interface WorldNode {
  type: 'level' | 'riddle' | 'chest';
  /** Level id, riddle id or chest id. */
  id: number;
  at: Hex;
  /** done = beaten (or chest opened), open = can be played (or chest ready), locked = still in the mist. */
  state: 'locked' | 'open' | 'done';
  stars: number;
  boss: boolean;
}

export interface World {
  chapter: number;
  portrait: boolean;
  state: GameState;
  nodes: WorldNode[];
  /** The chapter boss's storm waits here until it is beaten. */
  stormAt?: Hex;
  season: SeasonId;
}

/** Same camera angle as IslandRenderer.fitCamera, so the layout below reads as left/right and up/down on screen. */
const AZ = 0.45;
const SQRT3 = Math.sqrt(3);
/** Screen-space centres: five levels along a winding path, riddles after the 2nd and 4th, chests by the 3rd and 5th. */
const LEVEL_AT = [[-12, -4], [-6.5, 0.5], [-0.5, -4.5], [5.5, 0.3], [12, -3.7]];
const RIDDLE_AT = [[-9.5, 7.3], [4.6, 8.4]];
const CHEST_AT = [[-1.4, 4.3], [11.8, 5]];
const SEASONS: SeasonId[] = ['spring', 'summer', 'monsoon', 'winter', 'summer', 'spring', 'winter'];
/** What grows between the landmarks, per chapter. */
const GROUND: Terrain[][] = [
  ['grass', 'sand', 'grass', 'forest'],
  ['sand', 'grass', 'water', 'sand'],
  ['mountain', 'grass', 'forest', 'mountain'],
  ['forest', 'grass', 'forest', 'water'],
  ['sand', 'mountain', 'grass', 'sand'],
  ['grass', 'water', 'forest', 'sand'],
  ['water', 'sand', 'grass', 'mountain'],
];
/** Iconic skyline landmarks for the Nuclear Age world map (night-lit towers, never a whole-island megacity). */
const NUCLEAR_TOWERS: BuildingKind[] = ['habspire', 'maglevhub', 'reactor', 'exchange', 'skyfarm'];

const rand = (a: number, b: number, c = 0): number => {
  const v = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
  return v - Math.floor(v);
};
const world = (h: Hex): { x: number; z: number } => ({ x: SQRT3 * (h.q + h.r / 2), z: 1.5 * h.r });
const steps = (a: Hex, b: Hex): number => Math.max(Math.abs(a.q - b.q), Math.abs(a.r - b.r), Math.abs(a.q + a.r - b.q - b.r));

function roundHex(q: number, r: number): Hex {
  let a = Math.round(q);
  let b = Math.round(r);
  const s = -q - r;
  const c = Math.round(s);
  const [da, db, dc] = [Math.abs(a - q), Math.abs(b - r), Math.abs(c - s)];
  if (da > db && da > dc) a = -b - c;
  else if (db > dc) b = -a - c;
  return { q: a + 0, r: b + 0 };
}

/** The hex at a spot on screen (u right, v up). */
function hexAtScreen(u: number, v: number): Hex {
  const x = u * Math.cos(AZ) - v * Math.sin(AZ);
  const z = -u * Math.sin(AZ) - v * Math.cos(AZ);
  const r = z / 1.5;
  return roundHex(x / SQRT3 - r / 2, r);
}

/** Straight run between the two nearest shore hexes of two islets. */
function link(cells: Cell[], a: number, b: number): Bridge | null {
  let best: { from: Cell; to: Cell; d: number } | null = null;
  for (const from of cells) {
    if (from.islandId !== a) continue;
    for (const to of cells) {
      if (to.islandId !== b) continue;
      const [p, q] = [world(from), world(to)];
      const d = Math.hypot(p.x - q.x, p.z - q.z);
      if (!best || d < best.d - 1e-6) best = { from, to, d };
    }
  }
  if (!best) return null;
  const { from, to } = best;
  const n = steps(from, to);
  const sea = Array.from({ length: Math.max(0, n - 1) }, (_, i) => roundHex(from.q + ((to.q - from.q) * (i + 1)) / n, from.r + ((to.r - from.r) * (i + 1)) / n));
  return { from: { q: from.q, r: from.r }, to: { q: to.q, r: to.r }, sea };
}

/** `portrait` stands the path up for tall screens. */
export function buildWorld(chapter: number, p: ArcadeProgress, portrait = false): World {
  const flip = chapter % 2 ? 1 : -1;
  const place = ([u, v]: number[], i: number): Hex => {
    const x = u + (rand(chapter, i, 1) - 0.5) * 0.9;
    // The layout reaches further up than down; one step evens it out, so flipped chapters fit too.
    const y = (v - 1) * flip + (rand(chapter, i, 2) - 0.5) * 0.9;
    return portrait ? hexAtScreen(y * 0.75, x * 1.2) : hexAtScreen(x, y);
  };
  const all = chapterAll(chapter);
  const levels = all.filter((l) => !l.riddle);
  const riddles = all.filter((l) => l.riddle);
  const chests = CHESTS.filter((c) => c.chapter === chapter);
  const nodes: WorldNode[] = [
    ...levels.map((l, i) => ({ type: 'level' as const, id: l.id, at: place(LEVEL_AT[i], i), boss: !!l.boss, stars: p.bestStars[l.id] ?? 0, state: levelOpen(p, l) ? ('open' as const) : ('locked' as const) })),
    ...riddles.map((l, i) => ({ type: 'riddle' as const, id: l.id, at: place(RIDDLE_AT[i], 10 + i), boss: false, stars: p.bestStars[l.id] ?? 0, state: levelOpen(p, l) ? ('open' as const) : ('locked' as const) })),
    ...chests.map((c, i) => {
      const s = chestState(p, c);
      return { type: 'chest' as const, id: c.id, at: place(CHEST_AT[i], 20 + i), boss: false, stars: 0, state: s === 'open' ? ('done' as const) : s === 'ready' ? ('open' as const) : ('locked' as const) };
    }),
  ].map((n) => (n.stars > 0 ? { ...n, state: 'done' as const } : n));

  const kinds =
    chapter === 7
      ? NUCLEAR_TOWERS
      : Object.values(BUILDINGS)
          .filter((b) => b.age === getChapter(chapter)!.age && b.kind !== 'megacity')
          .map((b) => b.kind);
  const cells: Record<string, Cell> = {};
  const list: Cell[] = [];
  nodes.forEach((n, i) => {
    const size = n.boss ? 16 : n.type === 'level' ? 10 : n.type === 'riddle' ? 6 : 4;
    const spots: { h: Hex; o: number }[] = [];
    for (let q = -2; q <= 2; q++) {
      for (let r = -2; r <= 2; r++) {
        const h = { q: n.at.q + q + 0, r: n.at.r + r + 0 };
        const d = steps(h, n.at);
        if (d <= 2) spots.push({ h, o: d + rand(h.q, h.r, chapter) * 0.9 });
      }
    }
    spots.sort((a, b) => a.o - b.o);
    let put = 0;
    for (const { h } of spots) {
      if (put >= size) break;
      // Always leave open water between two islets, and room for the ones not drawn yet.
      if (list.some((c) => c.islandId !== i + 1 && steps(c, h) < 2) || nodes.some((o) => o !== n && steps(o.at, h) < 3)) continue;
      const ground = GROUND[(chapter - 1) % GROUND.length];
      const terrain: Terrain = put < 4 ? (n.type === 'chest' ? 'sand' : 'grass') : ground[Math.floor(rand(h.q, h.r, chapter + 9) * ground.length)];
      const cell: Cell = { ...h, terrain, variety: rand(h.q, h.r, 3), building: null, locked: false, polluted: false, floodWarning: false, islandId: i + 1 };
      const build = (kind: BuildingKind, level: number): void => {
        cell.building = { kind, level: Math.min(level, BUILDINGS[kind].maxLevel) as Level, placedTurn: 0 };
      };
      if (put === 0) {
        if (n.type === 'chest') {
          if (n.state === 'done') build('garden', 2);
          else cell.marvel = 'chest';
        } else if (n.type === 'riddle') cell.marvel = 'ruins';
        else if (n.stars > 0) build(kinds[i % kinds.length], n.stars);
      } else if (n.type !== 'chest' && put <= n.stars) {
        const flanks: readonly BuildingKind[] = chapter === 7 ? ['habspire', 'exchange', 'solar'] : ['cottage', 'garden', 'cottage'];
        build(flanks[put - 1], Math.min(3, 1 + Math.floor(chapter / 2)));
      }
      cells[key(h)] = cell;
      list.push(cell);
      put++;
    }
  });

  const open = nodes.map((n) => n.state !== 'locked');
  const pairs: [number, number][] = [];
  for (let i = 1; i < levels.length; i++) pairs.push([i - 1, i]);
  riddles.forEach((l, i) => pairs.push([levels.findIndex((x) => x.id === l.after), levels.length + i]));
  chests.forEach((_, i) => pairs.push([i ? 4 : 2, levels.length + riddles.length + i]));
  const bridges = pairs.filter(([a, b]) => a >= 0 && open[a] && open[b]).flatMap(([a, b]) => link(list, a + 1, b + 1) ?? []);

  const boss = nodes.find((n) => n.boss);
  const storm = boss && getLevel(boss.id)?.storm;
  const waiting = boss && storm && boss.state !== 'done';
  const base = newGame(900000 + chapter, { mode: 'arcade', levelId: LEVELS.find((l) => l.chapter === chapter)!.id });
  return {
    chapter,
    portrait,
    nodes,
    season: SEASONS[(chapter - 1) % SEASONS.length],
    ...(waiting ? { stormAt: boss.at } : {}),
    state: {
      ...base,
      seed: 900000 + chapter * 2 + (portrait ? 1 : 0),
      radius: 14,
      cells,
      bridges,
      connectedIslands: nodes.flatMap((_, i) => (open[i] ? [i + 1] : [])),
      requests: [],
      districts: [],
      storm: waiting ? { id: storm.id, hp: storm.hp, maxHp: storm.hp, strikeIn: 3, strikes: 0, marks: [] } : undefined,
    },
  };
}

/** The node whose islet holds a hex, if any. */
export const nodeAt = (w: World, h: Hex): WorldNode | undefined => w.nodes[(w.state.cells[key(h)]?.islandId ?? 0) - 1];
