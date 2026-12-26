// Turns a campaign into things the renderer can draw.
import { newGame } from '../core/game';
import { distance, key, parseKey } from '../core/hex';
import type { BuildingKind, CellKey, GameState, Hex } from '../core/types';
import type { BoatView, FlagView, Hat, PersonLook, PersonView, Tool } from '../render/people-types';
import { JOBS, LEADERS } from './data';
import { buildingsOf, freeWarships } from './rules';
import type { Campaign, FactionId, Person } from './types';
import { WORLD_RADIUS, docksToward, landingAt } from './world';

let base: GameState | null = null;

/** An ordinary game state with all islands on it. Damaged buildings burn. */
export function view(c: Campaign): GameState {
  base ??= newGame(1);
  let cells = c.cells;
  if (c.damaged.length) {
    cells = { ...cells };
    for (const k of c.damaged) cells[k] = { ...cells[k], burning: 0 };
  }
  // Turn 0 of a classic game: no ship routes or bridges of its own, everything connected.
  return { ...base, seed: c.seed, radius: WORLD_RADIUS, turn: 0, cells, connectedIslands: c.factions.map((f) => f.id), bridges: [], requests: [], powers: [] };
}

const JOB_LOOK: Partial<Record<BuildingKind, [Hat, Tool]>> = {
  farm: ['straw', 'hoe'], fishinghut: ['straw', 'rod'], pasture: ['straw', 'none'], granary: ['cap', 'basket'], windmill: ['cap', 'basket'],
  workshop: ['cap', 'hammer'], quarry: ['hardhat', 'hammer'], potter: ['none', 'basket'], smithy: ['none', 'hammer'], factory: ['hardhat', 'hammer'],
  market: ['none', 'basket'], teahouse: ['none', 'basket'], inn: ['none', 'basket'], harbor: ['sailor', 'basket'], railstation: ['cap', 'none'],
  shrine: ['hood', 'book'], chapel: ['hood', 'book'], school: ['scholar', 'book'], solar: ['hardhat', 'hammer'],
  coalplant: ['hardhat', 'hammer'], hydro: ['hardhat', 'hammer'], reactor: ['hardhat', 'book'], isotopelab: ['scholar', 'book'],
  exchange: ['cap', 'book'], skyfarm: ['straw', 'hoe'], maglevhub: ['cap', 'none'],
  watchtower: ['helmet', 'spear'], castle: ['helmet', 'spear'], lighthouse: ['cap', 'none'], hospital: ['none', 'book'],
};
const SKINS = [0xf6d7b8, 0xf2c9a0, 0xe0b080, 0xc68a5c, 0x9c6b45, 0x7a4e30];
const HAIR = [0x2b1d14, 0x4a2f1b, 0x7a4a22, 0xb5782f, 0xd9b15c, 0x9a9490, 0x8c3b1e];
const TROUSERS = [0x5b4a3a, 0x46536b, 0x6b5b46, 0x3f4a42, 0x74563b];

/** A colour a little lighter or darker than the faction's, so a crowd is not all one tone. */
function shade(color: number, by: number): number {
  const ch = (s: number): number => Math.max(0, Math.min(255, Math.round(((color >> s) & 255) * by)));
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

export function lookOf(c: Campaign, f: FactionId, p: Person): PersonLook {
  const n = p.look;
  const color = LEADERS[c.factions[f].leader].color;
  const at = p.duty.type === 'work' ? c.cells[p.duty.at]?.building?.kind : undefined;
  const soldier = p.duty.type === 'soldier' || p.duty.type === 'away';
  const [hat, tool]: [Hat, Tool] = soldier ? ['helmet', 'spear'] : p.duty.type === 'envoy' ? ['scholar', 'book'] : p.duty.type === 'sailor' ? ['sailor', 'none'] : ((at && JOB_LOOK[at]) ?? ['none', 'none']);
  return {
    skin: SKINS[n % SKINS.length],
    hair: HAIR[(n >> 3) % HAIR.length],
    hairStyle: ((n >> 6) % 4) as 0 | 1 | 2 | 3,
    shirt: shade(color, soldier ? 0.9 : [0.8, 1, 1.2, 1.4][(n >> 8) % 4]),
    trousers: TROUSERS[(n >> 10) % TROUSERS.length],
    hat,
    tool,
  };
}

/** Everyone on land, with a home and a place of work. Homes fill up in order, so people keep theirs. */
export function peopleView(c: Campaign): PersonView[] {
  const out: PersonView[] = [];
  for (const f of c.factions) {
    const homes = buildingsOf(c, f.id).filter((x) => key(x) === f.hall || !!JOBS[x.building!.kind].homes).map((x): Hex => ({ q: x.q, r: x.r }));
    const hall = parseKey(f.hall);
    f.people.forEach((p, i) => {
      const home = homes[i % homes.length] ?? hall;
      const look = lookOf(c, f.id, p);
      if (p.duty.type === 'away' || p.duty.type === 'sailor') return;
      if (p.duty.type === 'envoy') {
        const there = parseKey(c.factions[p.duty.to].hall);
        out.push({ id: p.id, look, home: there, work: null });
      } else if (p.duty.type === 'soldier') {
        // Soldiers keep watch along the shore that faces the other islands.
        const docks = docksToward(c, f.id, f.id === 0 ? 1 + (i % (c.factions.length - 1)) : 0).filter((h) => !c.cells[key(h)].locked);
        out.push({ id: p.id, look, home, work: docks[Math.floor(i / 4) % Math.max(1, docks.length)] ?? hall, guard: true });
      } else out.push({ id: p.id, look, home, work: p.duty.type === 'work' ? parseKey(p.duty.at as CellKey) : null });
    });
  }
  return out;
}

export const personById = (c: Campaign, id: number): { f: FactionId; p: Person } | null => {
  for (const f of c.factions) {
    const p = f.people.find((x) => x.id === id);
    if (p) return { f: f.id, p };
  }
  return null;
};

export function boatsView(c: Campaign): BoatView[] {
  const color = (f: FactionId): number => LEADERS[c.factions[f].leader].color;
  const out: BoatView[] = c.routes.map((r) => ({ id: `t${r.id}`, kind: 'trader', color: color(r.owner), from: docksToward(c, r.owner, r.to)[0], to: docksToward(c, r.to, r.owner)[0], at: 'loop' }));
  for (const r of c.raids) {
    const done = 1 - r.left / r.turns;
    // Ships on the way are never drawn on the beach itself: the battle does that.
    out.push({ id: `r${r.id}`, kind: 'warship', color: color(r.owner), from: docksToward(c, r.owner, r.to)[0], to: landingAt(c, r.to, r.owner), at: Math.max(0.12, Math.min(0.8, r.returning ? 1 - done : done)), back: r.returning });
  }
  // Warships at home lie at anchor off different beaches.
  for (const f of c.factions) {
    const to = f.id === 0 ? 2 : 0;
    const beaches = docksToward(c, f.id, to);
    for (let i = 0; i < Math.min(2, freeWarships(c, f.id)); i++) {
      const from = beaches.find((h) => distance(h, beaches[0]) >= 2 * i + (i ? 1 : 0)) ?? beaches[0];
      out.push({ id: `w${f.id}.${i}`, kind: 'warship', color: color(f.id), from, to: docksToward(c, to, f.id)[0], at: 0 });
    }
  }
  return out;
}

export const flagsView = (c: Campaign): FlagView[] =>
  c.factions.map((f) => ({ at: parseKey(f.hall), color: LEADERS[f.leader].color, over: f.overlord === undefined ? undefined : LEADERS[c.factions[f.overlord].leader].color }));
