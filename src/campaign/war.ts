import { key } from '../core/hex';
import { nextRandom, seedRng } from '../core/rng';
import { LEADERS } from './data';
import { BEATS, allyHelp, buildingsOf, guardOf, isDamaged, knows, soldierStrength, soldiersOf } from './rules';
import type { Aim, BattleReport, BattleRound, Campaign, FactionId, Person, Raid, Res, Stance, Store } from './types';
import { landingAt } from './world';

const ROUNDS = 5;
/** The better stance fights a third harder. */
const EDGE = 1.35;
/** Attackers sail home when fewer than this share still stand. */
const RETREAT = 0.34;

interface Side {
  n: number;
  each: number;
}

function fight(att: Side, def: Side, guard: number, aStance: Stance, dStance: Stance, rand: () => number): { rounds: BattleRound[]; won: boolean } {
  const mA = BEATS[aStance] === dStance ? EDGE : 1;
  const mD = BEATS[dStance] === aStance ? EDGE : 1;
  const some = (x: number): number => Math.floor(x + rand());
  let a = att.n;
  let d = def.n;
  let g = guard;
  const rounds: BattleRound[] = [];
  for (let i = 0; i < ROUNDS; i++) {
    const pA = a * att.each * mA;
    const pD = d * def.each * mD + g;
    const defendersLost = Math.min(d, some((pA * 0.3) / def.each));
    const attackersLost = Math.min(a, some((pD * 0.3) / att.each));
    a -= attackersLost;
    d -= defendersLost;
    g = Math.max(0, g - pA * 0.2);
    rounds.push({ attackersLost, defendersLost });
    if (a <= att.n * RETREAT) return { rounds, won: false };
    if (d === 0 && g < 1) return { rounds, won: true };
  }
  return { rounds, won: a * att.each * mA > d * def.each * mD + g };
}

/** Chance (0..1) that `n` soldiers win there, from many tried fights. The enemy's stance is a guess unless we know it. */
export function winChance(c: Campaign, f: FactionId, to: FactionId, n: number, stance: Stance): number {
  if (n < 1) return 0;
  let rng = seedRng(c.seed, c.turn * 1000 + f * 100 + to * 10);
  const rand = (): number => {
    const [v, next] = nextRandom(rng);
    rng = next;
    return v;
  };
  const att = { n, each: soldierStrength(c, f) };
  const def = { n: soldiersOf(c, to).length, each: soldierStrength(c, to) };
  const guard = guardOf(c, to) + allyHelp(c, to, f);
  const known = knows(c, to, f) ? c.factions[to].stance : null;
  const all: Stance[] = ['charge', 'shields', 'archers'];
  let wins = 0;
  for (let i = 0; i < 90; i++) if (fight(att, def, guard, stance, known ?? all[i % 3], rand).won) wins++;
  return wins / 90;
}

/** Half of those who fall are only wounded and need rest; the others are gone. */
function casualties(people: Person[], fallen: number, rand: () => number): { gone: Set<number>; hurt: Set<number> } {
  const pool = [...people];
  const gone = new Set<number>();
  const hurt = new Set<number>();
  for (let i = 0; i < fallen && pool.length; i++) {
    const p = pool.splice(Math.floor(rand() * pool.length), 1)[0];
    (i % 2 ? gone : hurt).add(p.id);
  }
  return { gone, hurt };
}

const HEAL_TURNS = 5;
/** What one soldier can carry home. */
const CARRY = 5;

/** Fights a raid that has arrived. Changes the draft: losses, loot, fire, conquest; the raid turns for home. */
export function battle(d: Campaign, raid: Raid, rand: () => number): BattleReport {
  const att = d.factions[raid.owner];
  const def = d.factions[raid.to];
  const crew = att.people.filter((p) => raid.soldiers.includes(p.id));
  const home = soldiersOf(d, def.id);
  const guard = Math.round(guardOf(d, def.id) + allyHelp(d, def.id, att.id));
  const { rounds, won } = fight(
    { n: crew.length, each: soldierStrength(d, att.id, crew) },
    { n: home.length, each: soldierStrength(d, def.id) },
    guard, raid.stance, def.stance, rand,
  );
  const lost = (k: keyof BattleRound): number => rounds.reduce((n, r) => n + r[k], 0);
  const report: BattleReport = {
    attacker: att.id, defender: def.id, aim: raid.aim, at: landingAt(d, def.id, att.id),
    attackers: crew.length, defenders: home.length, guard, attackerStance: raid.stance, defenderStance: def.stance, rounds, won, loot: {},
  };
  const a = casualties(crew, lost('attackersLost'), rand);
  const b = casualties(home, lost('defendersLost'), rand);
  att.people = att.people.filter((p) => !a.gone.has(p.id));
  def.people = def.people.filter((p) => !b.gone.has(p.id));
  for (const p of [...att.people, ...def.people]) {
    if (a.hurt.has(p.id) || b.hurt.has(p.id)) p.hurt = HEAL_TURNS;
    if (raid.soldiers.includes(p.id) || home.includes(p)) p.xp += 2;
  }
  raid.soldiers = raid.soldiers.filter((id) => !a.gone.has(id));

  if (won) {
    let room = (crew.length - lost('attackersLost')) * CARRY;
    const loot: Partial<Store> = {};
    if (raid.aim === 'raid') {
      for (const [r, share] of [['coins', 0.4], ['goods', 0.4], ['food', 0.3], ['wood', 0.3]] as [Res, number][]) {
        const take = Math.min(room, Math.floor(def.store[r] * share));
        if (take <= 0) continue;
        loot[r] = take;
        def.store[r] -= take;
        room -= take;
      }
    }
    raid.loot = report.loot = loot;
    const targets = buildingsOf(d, def.id).filter((x) => key(x) !== def.hall && !isDamaged(d, key(x)));
    if (targets.length) {
      const x = targets[Math.floor(rand() * targets.length)];
      d.damaged.push(key(x));
      for (const p of def.people) if (p.duty.type === 'work' && p.duty.at === key(x)) p.duty = { type: 'idle' };
      report.burned = { q: x.q, r: x.r };
    }
    def.beacon = Math.max(0, def.beacon - 1);
    def.cheer -= 6;
    att.cheer += 6;
    if (att.overlord === def.id) att.overlord = undefined; // a vassal who beats its overlord is free
    else if (raid.aim === 'conquer') {
      report.conquered = true;
      def.overlord = att.id;
      for (const v of d.factions) if (v.overlord === def.id) v.overlord = undefined;
      endWar(d, att.id, def.id);
      for (const x of def.allies) d.factions[x].allies = d.factions[x].allies.filter((id) => id !== def.id);
      def.allies = [];
    }
  } else {
    def.cheer += 8;
    att.cheer -= 6;
  }
  shift(d, def.id, att.id, -10);
  return report;
}

export function shift(d: Campaign, a: FactionId, b: FactionId, by: number): void {
  const r = d.factions[a].relations;
  r[b] = Math.max(-100, Math.min(100, r[b] + Math.round(by)));
}

export function startWar(d: Campaign, a: FactionId, b: FactionId): void {
  const [x, y] = [d.factions[a], d.factions[b]];
  if (x.war.includes(b)) return;
  const broken = x.allies.includes(b);
  x.allies = x.allies.filter((id) => id !== b);
  y.allies = y.allies.filter((id) => id !== a);
  x.war.push(b);
  y.war.push(a);
  shift(d, b, a, broken ? -70 : -35);
  shift(d, a, b, -25);
  // Friends of the victim take note.
  for (const id of y.allies) shift(d, id, a, -20);
  d.routes = d.routes.filter((r) => {
    const cut = (r.owner === a && r.to === b) || (r.owner === b && r.to === a);
    if (cut) sendHome(d, r.owner, r.id);
    return !cut;
  });
  for (const [me, other] of [[x, b], [y, a]] as const) for (const p of me.people) if (p.duty.type === 'envoy' && p.duty.to === other) p.duty = { type: 'idle' };
}

export function endWar(d: Campaign, a: FactionId, b: FactionId): void {
  d.factions[a].war = d.factions[a].war.filter((id) => id !== b);
  d.factions[b].war = d.factions[b].war.filter((id) => id !== a);
}

/** The sailor of a route steps ashore. */
export function sendHome(d: Campaign, f: FactionId, route: number): void {
  for (const p of d.factions[f].people) if (p.duty.type === 'sailor' && p.duty.route === route) p.duty = { type: 'idle' };
}

/** The stance that does best against what this leader is known for. */
export function bestStance(c: Campaign, f: FactionId, to: FactionId): Stance {
  const theirs = knows(c, to, f) ? c.factions[to].stance : LEADERS[c.factions[to].leader].stance;
  return (Object.keys(BEATS) as Stance[]).find((s) => BEATS[s] === theirs)!;
}

export const AIMS: Record<Aim, string> = { raid: 'Raid the stores', conquer: 'Take the island' };
