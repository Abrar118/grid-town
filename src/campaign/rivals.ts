// How the rival leaders play. They use the same actions and pay the same prices as the player.
import { BUILDINGS } from '../core/data';
import { key } from '../core/hex';
import { POWER } from '../core/power';
import type { BuildingKind, Hex } from '../core/types';
import { BEACON_AGE, BUILD_TABS, CARGO, DIFFICULTIES, JOBS, LEADERS, RES_VALUE, type LeaderInfo } from './data';
import { autoAssign, perform, wantOf, type Rand } from './actions';
import {
  allyHelp, armyPower, boonOffer, buildable, buildingsOf, freeTraders, freeWarships, guardOf, homesOf, incomeOf, isDamaged, joyOf, landOf, makesPer, nextAge, powerOf, price, shipSlots, siteProblem, slotsAt, soldiersOf, spotBonus, standing, whyNot, workersAt,
} from './rules';
import type { Action, BoonId, Campaign, CampaignEvent, FactionId, Res } from './types';
import { bestStance, winChance } from './war';

const MOVES = 9;
/** Turns between two raids on the player. */
const PEACE_BREAK = { calm: 10, normal: 5, fierce: 4 };

const BOON_TASTE: Record<BoonId, (l: LeaderInfo) => number> = {
  harvest: () => 2, timber: () => 1.8, guilds: (l) => 1 + l.trade, bazaar: (l) => 1 + l.trade, academy: (l) => 1 + 2 * l.learn,
  festivals: () => 1.6, shipwrights: (l) => l.trade + l.war, militia: (l) => 1.5 - l.war, drill: (l) => 2.5 * l.war, charm: (l) => l.friend,
};

/** The best open hex for a building, with its bonus. */
export function bestSite(d: Campaign, f: FactionId, kind: BuildingKind): { at: Hex; bonus: number } | null {
  let best: { at: Hex; bonus: number } | null = null;
  for (const x of landOf(d, f)) {
    if (siteProblem(d, f, kind, x)) continue;
    // Keep beaches for what needs them.
    const bonus = spotBonus(d, f, kind, x) - (x.terrain === 'sand' && !BUILDINGS[kind].terrains?.includes('sand') ? 0.15 : 0);
    if (!best || bonus > best.bonus) best = { at: { q: x.q, r: x.r }, bonus };
  }
  return best;
}

const KINDS_FOR = (id: string): BuildingKind[] => BUILD_TABS.find((t) => t.id === id)!.kinds;

/** The next thing worth doing at home, or null when nothing useful is affordable. */
function homeMove(d: Campaign, f: FactionId, who: LeaderInfo): Action | null {
  const me = d.factions[f];
  const ok = (a: Action): Action | null => (whyNot(d, f, a) ? null : a);
  if (nextAge(d, f) && me.store.ideas >= nextAge(d, f)!.cost) {
    const boon = [...boonOffer(d, f)].sort((a, b) => BOON_TASTE[b](who) - BOON_TASTE[a](who))[0];
    const a = ok({ type: 'age', boon });
    if (a) return a;
  }
  for (const k of d.damaged) if (d.cells[k].islandId === f) {
    const a = ok({ type: 'repair', at: d.cells[k] });
    if (a) return a;
  }
  const idle = me.people.filter((p) => p.duty.type === 'idle' && !p.hurt).length;
  const mine = buildingsOf(d, f);
  const open = mine.reduce((n, x) => n + (isDamaged(d, key(x)) ? 0 : slotsAt(d, key(x)) - workersAt(d, key(x)).length), 0);
  if (idle && open) return { type: 'autoAssign' };

  const allowed = buildable(d, f);
  const affordable = (kind: BuildingKind): boolean => Object.entries(JOBS[kind].cost).every(([r, n]) => me.store[r as Res] >= n);
  const make = (kinds: BuildingKind[], value: (k: BuildingKind, bonus: number) => number): Action | null => {
    let best: Action | null = null;
    let top = 0;
    for (const kind of kinds) {
      if (!allowed.includes(kind) || !affordable(kind)) continue;
      const site = bestSite(d, f, kind);
      if (!site) continue;
      const v = value(kind, site.bonus);
      if (v > top) [best, top] = [{ type: 'build', kind, at: site.at }, v];
    }
    return best;
  };
  const improve = (kinds: BuildingKind[]): Action | null => {
    for (const x of mine) if (kinds.includes(x.building!.kind)) {
      const a = ok({ type: 'improve', at: { q: x.q, r: x.r } });
      if (a) return a;
    }
    return null;
  };
  const claim = (): Action | null => {
    const spots = landOf(d, f).filter((x) => x.locked).map((x): Action => ({ type: 'claim', at: { q: x.q, r: x.r } })).filter((a) => !whyNot(d, f, a));
    return spots[0] ?? null;
  };

  const inc = incomeOf(d, f);
  const want = wantOf(d, f);
  const power = powerOf(d, f);
  // Store reactor waste before it leaks, and keep Haven powered.
  if (power.unserved > 0) {
    const a = make(['caskyard', 'vault'], (k) => (k === 'vault' ? 6 : 2));
    if (a) return a;
  }
  if (power.short) {
    const a = make(['reactor', 'coalplant', 'solar', 'hydro'], (k) => (k === 'reactor' && power.storage <= power.reactors ? 0 : (POWER[k]?.makes?.[0] ?? 0)));
    if (a) return a;
  }
  // Homes first, then happy people, then work for whoever is free.
  if (homesOf(d, f) - me.people.length < 1) {
    const a = improve(['cottage', 'tenement', 'habspire']) ?? make(['habspire', 'tenement', 'cottage'], (k) => JOBS[k].homes![0]);
    if (a) return a;
  }
  if (joyOf(d, f) < 48) {
    const a = make(['garden', 'well', 'park', 'shrine', 'chapel', 'teahouse'], (k) => JOBS[k].joy![0] / (JOBS[k].cost.wood ?? 4)) ?? improve(['garden', 'shrine', 'chapel']);
    if (a) return a;
  }
  if (idle > 0 || open === 0) {
    const taste: Partial<Record<Res, number>> = { ideas: 0.8 + 0.8 * who.learn, coins: 0.7 + 0.5 * who.trade, goods: 0.7 + 0.5 * who.trade };
    const safePower = KINDS_FOR('power').filter((k) => k !== 'caskyard' && k !== 'vault' && (k !== 'reactor' || power.storage > power.reactors));
    const a = make(
      [...KINDS_FOR('food'), ...KINDS_FOR('make'), ...KINDS_FOR('money'), ...KINDS_FOR('learn'), ...safePower],
      (k, bonus) => (1 + Math.max(0, bonus)) * Object.entries(makesPer(me, k)).reduce((n, [r, v]) => n + v * want[r as Res] * (taste[r as Res] ?? 1), 0) * (r2(inc.food) && KINDS_FOR('food').includes(k) ? 1.8 : 1),
    );
    if (a) return a;
    const b = improve(['farm', 'workshop', 'market', 'fishinghut', 'smithy', 'shrine', 'chapel', 'exchange', 'reactor']);
    if (b) return b;
  }
  const room = landOf(d, f).some((x) => !x.locked && !x.building && (x.terrain === 'grass' || x.terrain === 'sand'));
  if (!room || (me.store.coins > 30 && idle > 0)) return claim();
  return null;
}
const r2 = (food: number): boolean => food < 1;

/** Soldiers, ships and trade. */
function outwardMove(d: Campaign, f: FactionId, who: LeaderInfo): Action | null {
  const me = d.factions[f];
  const level = DIFFICULTIES[d.difficulty];
  const inc = incomeOf(d, f);
  const army = me.people.filter((p) => p.duty.type === 'soldier' || p.duty.type === 'away').length;
  const wanted = Math.floor((0.4 + 1.8 * who.war) * (d.turn / 8) * level.rivalYield) + (me.war.length ? 2 : 0);
  if (army < Math.min(wanted, Math.floor(me.people.length / 3)) && inc.coins > -1 && (inc.food >= 0 || me.store.food > 25) && me.people.length > 6) {
    const p = me.people.find((x) => x.duty.type === 'idle' && !x.hurt) ?? me.people.find((x) => x.duty.type === 'work' && !x.hurt);
    if (p) {
      const a: Action = { type: 'assign', person: p.id, duty: { type: 'soldier' } };
      if (!whyNot(d, f, a)) return a;
    }
  }
  const towers = buildingsOf(d, f).filter((x) => x.building!.kind === 'watchtower').length;
  if (me.war.length && towers < 1 + d.turn / 25 && guardOf(d, f) < 8 + d.turn / 4) {
    const site = bestSite(d, f, 'watchtower');
    if (site && !whyNot(d, f, { type: 'build', kind: 'watchtower', at: site.at })) return { type: 'build', kind: 'watchtower', at: site.at };
  }
  if (me.traders + me.warships < shipSlots(d, f)) {
    if (who.war > 0.2 && d.turn >= level.warFrom - 3 && me.warships < 1 + Math.floor(army / 5)) {
      const a: Action = { type: 'ship', kind: 'warship' };
      if (!whyNot(d, f, a)) return a;
    } else if (me.traders < 1 + Math.round(who.trade) && d.turn > 5) {
      const a: Action = { type: 'ship', kind: 'trader' };
      if (!whyNot(d, f, a)) return a;
    }
  }
  // Rivals trade among themselves; with the player they ask first (see offers in turn.ts).
  if (freeTraders(d, f) > 0) {
    const want = wantOf(d, f);
    let best: Action | null = null;
    let top = 1.1;
    for (const to of d.factions) for (const give of CARGO) for (const get of CARGO) {
      if (!to.id || give === get || to.id === f) continue;
      const a: Action = { type: 'route', to: to.id, give, get };
      if (me.store[give] < 15 || whyNot(d, f, a)) continue;
      const p = price(d, f, to.id, give, get);
      const v = (p.get * RES_VALUE[get] * want[get]) / (p.give * RES_VALUE[give] * want[give]);
      if (v > top) [best, top] = [a, v];
    }
    if (best) return best;
  }
  return null;
}

/** Whom to attack, if anyone looks weak enough. */
function warMove(d: Campaign, f: FactionId, who: LeaderInfo, rand: Rand): Action | null {
  const level = DIFFICULTIES[d.difficulty];
  if (d.turn < level.warFrom || d.raids.some((r) => r.owner === f)) return null;
  const me = d.factions[f];
  const army = soldiersOf(d, f);
  const ships = freeWarships(d, f);
  if (army.length < 3 || !ships) return null;
  const n = Math.min(army.length - (me.war.length > 1 ? 1 : 0), ships * 4);
  if (rand() > 0.25 + 0.6 * who.war) return null;
  let best: Action | null = null;
  let top = 0;
  for (const t of d.factions) {
    const st = t.id === f ? 'ally' : standing(d, f, t.id);
    if (st !== 'war' && st !== 'peace') continue;
    if (st === 'peace' && me.relations[t.id] > (who.war < 0.6 ? -45 : -15)) continue;
    if (t.id === 0 && (d.turn - d.lastRaid < PEACE_BREAK[d.difficulty] || d.raids.some((r) => r.to === 0))) continue;
    const stance = bestStance(d, f, t.id);
    const chance = winChance(d, f, t.id, n, stance);
    // Haven is the richest catch, so it draws raiders first.
    const lure = chance + (t.id === 0 ? 0.3 : 0);
    if (lure <= top || chance < (t.id === 0 ? level.daring : 0.6)) continue;
    top = lure;
    // Islands are seldom taken outright: only a clear winner in a fierce world tries it, and never early.
    const conquer = d.difficulty !== 'calm' && chance > 0.9 && d.turn > (d.difficulty === 'fierce' ? 22 : 32) && who.war > 0.6;
    best = { type: 'raid', to: t.id, aim: conquer ? 'conquer' : 'raid', stance, soldiers: army.slice(0, n).map((p) => p.id) };
  }
  return best && !whyNot(d, f, best) ? best : null;
}

/** Friendships, quarrels and peace among the rivals. */
function talkMove(d: Campaign, f: FactionId, who: LeaderInfo, rand: Rand): Action | null {
  const me = d.factions[f];
  for (const t of d.factions) {
    if (!t.id || t.id === f) continue;
    const st = standing(d, f, t.id);
    const rel = me.relations[t.id];
    if (st === 'war' && rand() < 0.12 + 0.1 * who.friend) {
      const a: Action = { type: 'peace', to: t.id };
      if (!whyNot(d, f, a)) return a;
    }
    if (st === 'peace' && rel < -45 && who.war > 0.6 && d.turn > DIFFICULTIES[d.difficulty].warFrom && rand() < 0.15 && armyPower(d, f) > armyPower(d, t.id) + allyHelp(d, t.id, f)) return { type: 'war', to: t.id };
    if (st === 'peace' && rel >= 70 && rand() < 0.1 * who.friend) {
      const a: Action = { type: 'ally', to: t.id };
      if (!whyNot(d, f, a)) return a;
    }
    if (st === 'peace' && rel < 60 && me.store[t.wants] > 40 && rand() < 0.08 * who.friend && t.wants !== 'ideas') {
      const a: Action = { type: 'gift', to: t.id, res: t.wants };
      if (!whyNot(d, f, a)) return a;
    }
  }
  return null;
}

/** One rival's turn. Tests let it run the player's town too: `who` sets the character, `homeOnly` leaves out talks, war and the Beacon. */
export function rivalTurn(d: Campaign, f: FactionId, ev: CampaignEvent[], rand: Rand, who: LeaderInfo = LEADERS[d.factions[f].leader], homeOnly = false): void {
  const run = (a: Action | null): boolean => {
    if (!a || d.phase !== 'playing' || whyNot(d, f, a)) return false;
    perform(d, f, a, ev, rand);
    return true;
  };
  const me = d.factions[f];
  const level = DIFFICULTIES[d.difficulty];
  if (!homeOnly && me.age >= BEACON_AGE && d.turn >= level.beaconFrom && d.turn % level.beaconPace === 0) run({ type: 'beacon' });
  // Everyone looks for the most useful work again; practice keeps most people where they are.
  for (const p of me.people) if (p.duty.type === 'work') p.duty = { type: 'idle' };
  autoAssign(d, f);
  let moves = 0;
  while (moves < MOVES && run(homeMove(d, f, who))) moves++;
  for (let i = 0; i < 3 && run(outwardMove(d, f, who)); i++);
  if (homeOnly) return;
  run(talkMove(d, f, who, rand));
  run(warMove(d, f, who, rand));
  if (me.overlord !== undefined && me.store.coins > 90) run({ type: 'free' });
}
