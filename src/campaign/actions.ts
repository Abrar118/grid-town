import { AGES, buildingName } from '../core/data';
import { key, neighbors } from '../core/hex';
import { nextRandom } from '../core/rng';
import { recomputePollution } from '../core/scoring';
import type { Cell, CellKey } from '../core/types';
import { BEACON_PARTS, JOBS, LEADERS, RES_VALUE, SOLDIERS_PER_SHIP } from './data';
import {
  armyPower, costOf, giftWarmth, guardOf, incomeOf, islandName, isDamaged, joyOf, landOf, buildingsOf, capOf, giftSize, makesPer, offerCost, powerOf, raidTurns, routeTurns, skillOf, slotsAt, spotBonus, standing, unity, whyNot, workersAt,
} from './rules';
import type { ActResult, Action, Campaign, CampaignEvent, Faction, FactionId, LogEntry, Offer, Outcome, Person, Res, Store } from './types';
import { endWar, sendHome, shift, startWar } from './war';
import { freshName, makePerson } from './world';

export type Rand = () => number;

/** Random numbers that advance the campaign's own seed, so a saved game plays on the same way. */
export const randOf = (d: Campaign): Rand => () => {
  const [v, next] = nextRandom(d.rng);
  d.rng = next;
  return v;
};

export function news(d: Campaign, ev: CampaignEvent[], text: string, tone: LogEntry['tone'], about?: FactionId): void {
  const entry: LogEntry = { turn: d.turn, text, tone, about };
  d.log = [...d.log, entry].slice(-60);
  ev.push({ type: 'news', entry });
}

export function pay(f: Faction, cost: Partial<Store>, sign = -1): void {
  for (const [r, n] of Object.entries(cost)) f.store[r as Res] = Math.max(0, f.store[r as Res] + sign * n);
}

/** Smoke moves when buildings come and go. */
function resmoke(d: Campaign, f: FactionId): void {
  const cells: Record<CellKey, Cell> = {};
  for (const x of landOf(d, f)) cells[key(x)] = x;
  Object.assign(d.cells, recomputePollution(cells));
}

export function freeWorkers(d: Campaign, k: CellKey): void {
  for (const p of workersAt(d, k)) p.duty = { type: 'idle' };
}

export function addPerson(d: Campaign, f: FactionId, rand: Rand): Person {
  const me = d.factions[f];
  const p = makePerson(d.nextId++, freshName(me.people, rand()), Math.floor(rand() * 1e6));
  me.people.push(p);
  return p;
}

/** How much a faction needs one more of a resource right now. */
export function wantOf(d: Campaign, f: FactionId): Store {
  const s = d.factions[f].store;
  const inc = incomeOf(d, f);
  const short = (r: Res, stock: number, flow: number): number => (inc[r] < 0 && s[r] < 12 ? 4 : 0) + Math.max(0, (stock - s[r]) / stock) + Math.max(0, (flow - inc[r]) / flow);
  const want: Store = { food: 0.5 + short('food', 20, 4), wood: 0.8 + short('wood', 30, 8), goods: 1.4 + short('goods', 12, 4), coins: 0.9 + short('coins', 30, 8), ideas: 1.6 };
  // Nobody needs more of what already fills the barns.
  const cap = capOf(d, f);
  for (const r of ['food', 'wood', 'goods', 'coins'] as const) if (s[r] > cap * 0.8) want[r] *= 0.25;
  return want;
}

/** What a person would add by working in a building. */
function jobValue(d: Campaign, f: FactionId, k: CellKey, p: Person, want: Store): number {
  const { kind } = d.cells[k].building!;
  const info = JOBS[kind];
  let v = 0;
  for (const [r, n] of Object.entries(makesPer(d.factions[f], kind))) v += n * want[r as Res];
  v *= 1 + spotBonus(d, f, kind, d.cells[k]);
  if (info.joy && !workersAt(d, k).length && d.factions[f].joy < 60) v += Math.max(0, info.joy[0]) * 0.6;
  if (info.guard) v += info.guard * (d.factions[f].war.length ? 1.1 : 0.45);
  return v * (1 + (p.trade === kind ? 0.12 * (1 + skillOf(p)) : 0));
}

/** Sends idle people to the open jobs that help most. */
export function autoAssign(d: Campaign, f: FactionId): void {
  const me = d.factions[f];
  for (const p of me.people) {
    if (p.duty.type !== 'idle' || p.hurt) continue;
    const want = wantOf(d, f);
    let best: CellKey | null = null;
    let top = 0;
    for (const x of buildingsOf(d, f)) {
      const k = key(x);
      if (isDamaged(d, k) || workersAt(d, k).length >= slotsAt(d, k)) continue;
      const v = jobValue(d, f, k, p, want);
      if (v > top) [best, top] = [k, v];
    }
    if (!best) return;
    startWork(p, { type: 'work', at: best }, d.cells[best].building!.kind);
  }
}

function startWork(p: Person, duty: Person['duty'], trade: Person['trade']): void {
  if (p.trade !== trade) {
    p.trade = trade;
    p.xp = 0;
  }
  p.duty = duty;
}

export function finish(d: Campaign, ev: CampaignEvent[], outcome: Outcome): void {
  if (d.phase !== 'playing') return;
  d.phase = outcome.startsWith('lost') ? 'lost' : 'won';
  d.outcome = outcome;
  d.offers = [];
  ev.push({ type: 'over', outcome });
}

export function checkUnity(d: Campaign, ev: CampaignEvent[]): void {
  const u = unity(d);
  if (u.joined === u.needed && d.factions[0].overlord === undefined) finish(d, ev, 'united');
}

export function befriend(d: Campaign, a: FactionId, b: FactionId): void {
  endWar(d, a, b);
  if (!d.factions[a].allies.includes(b)) d.factions[a].allies.push(b);
  if (!d.factions[b].allies.includes(a)) d.factions[b].allies.push(a);
}

/** Does one action on the draft. The caller has checked whyNot(). */
export function perform(d: Campaign, f: FactionId, a: Action, ev: CampaignEvent[], rand: Rand): void {
  const me = d.factions[f];
  const mine = f === 0;
  pay(me, costOf(d, f, a));
  switch (a.type) {
    case 'build':
      d.cells[key(a.at)] = { ...d.cells[key(a.at)], building: { kind: a.kind, level: 1, placedTurn: d.turn } };
      resmoke(d, f);
      ev.push({ type: 'built', at: a.at, kind: a.kind, faction: f });
      if (mine && a.kind === 'reactor' && powerOf(d, f).unserved > 0) {
        news(d, ev, 'Your reactor has no place for its waste. Build a Cask Yard or Deep Vault.', 'bad', 0);
      }
      break;
    case 'improve': {
      const b = d.cells[key(a.at)].building!;
      b.level = (b.level + 1) as 2 | 3;
      resmoke(d, f);
      ev.push({ type: 'improved', at: a.at, kind: b.kind, faction: f });
      break;
    }
    case 'repair':
      d.damaged = d.damaged.filter((k) => k !== key(a.at));
      if (mine) news(d, ev, `Your ${buildingName(d.cells[key(a.at)].building!.kind, d.cells[key(a.at)].building!.level)} stands again`, 'good', 0);
      break;
    case 'remove': {
      const k = key(a.at);
      freeWorkers(d, k);
      pay(me, { wood: Math.floor((JOBS[d.cells[k].building!.kind].cost.wood ?? 0) / 2) }, 1);
      d.cells[k] = { ...d.cells[k], building: null };
      d.damaged = d.damaged.filter((x) => x !== k);
      resmoke(d, f);
      break;
    }
    case 'claim': {
      d.cells[key(a.at)].locked = false;
      me.landBought++;
      // Wild hexes beside the new land come with it, so forests and mountains never wall anyone in.
      for (const n of neighbors(a.at)) {
        const x = d.cells[key(n)];
        if (x?.islandId === f && x.locked && x.terrain !== 'grass' && x.terrain !== 'sand') x.locked = false;
      }
      ev.push({ type: 'claimed', at: a.at, faction: f });
      break;
    }
    case 'assign': {
      const p = me.people.find((x) => x.id === a.person)!;
      if (a.duty.type === 'idle') p.duty = { type: 'idle' };
      else startWork(p, a.duty, a.duty.type === 'work' ? d.cells[a.duty.at].building!.kind : a.duty.type);
      break;
    }
    case 'autoAssign':
      autoAssign(d, f);
      break;
    case 'ship':
      if (a.kind === 'trader') me.traders++;
      else me.warships++;
      break;
    case 'route': {
      const id = d.nextId++;
      const idle = me.people.filter((p) => p.duty.type === 'idle' && !p.hurt);
      startWork(idle.find((p) => p.trade === 'sailor') ?? idle[0], { type: 'sailor', route: id }, 'sailor');
      d.routes.push({ id, owner: f, to: a.to, give: a.give, get: a.get, due: routeTurns(d, f, a.to), trips: 0 });
      break;
    }
    case 'endRoute':
      sendHome(d, f, a.id);
      d.routes = d.routes.filter((r) => r.id !== a.id);
      break;
    case 'gift': {
      const them = d.factions[a.to];
      pay(them, { [a.res]: giftSize(a.res) }, 1);
      shift(d, a.to, f, giftWarmth(d, f, a.to, a.res));
      me.gifts[a.to]++;
      me.talked.push(a.to);
      if (mine) news(d, ev, `${LEADERS[them.leader].name} ${them.wants === a.res ? 'loves' : 'likes'} your gift`, 'good', a.to);
      break;
    }
    case 'ally':
      befriend(d, f, a.to);
      me.talked.push(a.to);
      news(d, ev, mine ? `${islandName(d, a.to)} is now your ally!` : `${islandName(d, f)} and ${islandName(d, a.to)} are allies now`, mine ? 'good' : 'info', a.to);
      break;
    case 'demand': {
      const them = d.factions[a.to];
      me.talked.push(a.to);
      const scared = armyPower(d, f) > 1.3 * (armyPower(d, a.to) + 0.5 * guardOf(d, a.to));
      shift(d, a.to, f, scared ? -18 : -14);
      if (scared) {
        const got = { coins: Math.min(them.store.coins, 8 + 3 * them.age), goods: Math.min(them.store.goods, 4 + them.age) };
        pay(them, got);
        pay(me, got, 1);
        if (mine) news(d, ev, `${islandName(d, a.to)} pays you ${got.coins} coins and ${got.goods} goods`, 'good', a.to);
      } else if (mine) news(d, ev, `${LEADERS[them.leader].name} is not afraid of you`, 'bad', a.to);
      break;
    }
    case 'war':
      if (me.overlord === a.to) me.overlord = undefined;
      startWar(d, f, a.to);
      news(d, ev, mine ? `You are at war with ${islandName(d, a.to)}` : `${islandName(d, f)} declares war on ${islandName(d, a.to)}`, 'bad', mine ? a.to : f);
      break;
    case 'peace':
      endWar(d, f, a.to);
      shift(d, a.to, f, 15);
      shift(d, f, a.to, 15);
      me.talked.push(a.to);
      news(d, ev, mine ? `Peace with ${islandName(d, a.to)}` : `${islandName(d, f)} and ${islandName(d, a.to)} make peace`, mine ? 'good' : 'info', a.to);
      break;
    case 'raid': {
      if (standing(d, f, a.to) === 'overlord') me.overlord = undefined;
      if (!me.war.includes(a.to)) startWar(d, f, a.to);
      const id = d.nextId++;
      for (const p of me.people) if (a.soldiers.includes(p.id)) p.duty = { type: 'away', raid: id };
      const turns = raidTurns(d, f, a.to);
      d.raids.push({ id, owner: f, to: a.to, aim: a.aim, stance: a.stance, soldiers: [...a.soldiers], ships: Math.ceil(a.soldiers.length / SOLDIERS_PER_SHIP), left: turns, turns });
      ev.push({ type: 'sails', raid: id });
      if (a.to === 0) d.lastRaid = d.turn;
      if (mine || a.to === 0) news(d, ev, mine ? `Your ships sail for ${islandName(d, a.to)}: ${turns} turns` : `Warships from ${islandName(d, f)} are coming! They land in ${turns} turns`, mine ? 'info' : 'bad', f);
      break;
    }
    case 'stance':
      me.stance = a.stance;
      break;
    case 'free':
      pay(d.factions[me.overlord!], costOf(d, f, a), 1);
      if (mine) news(d, ev, 'You bought your freedom', 'good', me.overlord);
      me.overlord = undefined;
      break;
    case 'age':
      me.age++;
      me.boons.push(a.boon);
      me.cheer += 6;
      ev.push({ type: 'ageUp', faction: f, age: me.age });
      news(d, ev, mine ? `Haven enters the ${AGES[me.age].name}!` : `${islandName(d, f)} enters the ${AGES[me.age].name}`, mine ? 'good' : 'info', f);
      break;
    case 'beacon':
      me.beacon++;
      me.beaconTurn = d.turn;
      ev.push({ type: 'beaconPart', faction: f, parts: me.beacon });
      news(d, ev, `${mine ? 'You finished' : `${islandName(d, f)} finished`} part ${me.beacon} of ${BEACON_PARTS} of the Great Beacon`, mine ? 'good' : 'bad', f);
      if (me.beacon >= BEACON_PARTS) finish(d, ev, mine ? 'beacon' : 'lost-beacon');
      break;
    case 'answer':
      answer(d, a.offer, a.option, ev, rand);
      break;
  }
  me.joy = joyOf(d, f);
  if (mine || a.type === 'ally') checkUnity(d, ev);
}

/** The first option is always the friendly one. */
function answer(d: Campaign, id: number, option: number, ev: CampaignEvent[], rand: Rand): void {
  const o = d.offers.find((x) => x.id === id)!;
  d.offers = d.offers.filter((x) => x !== o);
  const me = d.factions[0];
  pay(me, offerCost(d, o, option));
  const them = d.factions[o.from];
  const name = islandName(d, o.from);
  const yes = option === 0;
  switch (o.kind) {
    case 'tribute':
      if (yes) {
        pay(them, { coins: o.amount }, 1);
        shift(d, o.from, 0, 12);
        d.lastRaid = d.turn; // paid for: no raid for a while
        news(d, ev, `You pay ${o.amount} coins. ${name} leaves you alone for now`, 'info', o.from);
      } else {
        shift(d, o.from, 0, -15);
        news(d, ev, `You refuse. ${LEADERS[them.leader].name} is furious`, 'bad', o.from);
        if (rand() < 0.6) {
          startWar(d, o.from, 0);
          news(d, ev, `${name} declares war on you`, 'bad', o.from);
        }
      }
      break;
    case 'trade':
      if (yes) {
        const [give, get] = [them.wants, them.sells];
        pay(them, { [give]: o.amount }, 1);
        pay(me, { [get]: tradeReturn(d, o) }, 1);
        shift(d, o.from, 0, 8);
        news(d, ev, `A good trade with ${name}`, 'good', o.from);
      }
      break;
    case 'alliance':
      if (yes) {
        befriend(d, 0, o.from);
        news(d, ev, `${name} is now your ally!`, 'good', o.from);
      } else shift(d, o.from, 0, -8);
      break;
    case 'peace':
      if (yes) {
        endWar(d, 0, o.from);
        const n = Math.min(them.store.coins, o.amount);
        pay(them, { coins: n });
        pay(me, { coins: n }, 1);
        shift(d, o.from, 0, 20);
        news(d, ev, `Peace with ${name}. They pay ${n} coins`, 'good', o.from);
      }
      break;
    case 'gift':
      pay(me, { food: o.amount }, 1);
      if (!yes) {
        shift(d, o.from, 0, 14);
      }
      break;
    case 'help':
      if (yes) {
        pay(them, { coins: o.amount }, 1);
        shift(d, o.from, 0, 22);
        news(d, ev, `${name} will not forget your help`, 'good', o.from);
      } else shift(d, o.from, 0, -8);
      break;
    case 'settlers':
      if (yes) {
        for (let i = 0; i < o.amount; i++) {
          const p = addPerson(d, 0, rand);
          ev.push({ type: 'arrived', person: p.id, name: p.name });
        }
        news(d, ev, `${o.amount} new people settle in Haven`, 'good', 0);
      } else me.cheer -= 3;
      break;
    case 'festival':
      if (yes) {
        me.cheer += 16;
        for (const x of d.factions) if (x.id && !me.war.includes(x.id)) shift(d, x.id, 0, 6);
        news(d, ev, 'The whole island dances till dawn', 'good', 0);
      }
      break;
  }
}

/** What the player gets for an accepted trade offer: a better price than a normal trip. */
export const tradeReturn = (d: Campaign, o: Pick<Offer, 'from' | 'amount'>): number => {
  const them = d.factions[o.from];
  return Math.max(1, Math.round((o.amount * RES_VALUE[them.wants] * 1.35) / RES_VALUE[them.sells]));
};

/** Does an action for a faction. Throws when it is not allowed: ask whyNot() first. */
export function act(c: Campaign, a: Action, f: FactionId = 0): ActResult {
  const no = whyNot(c, f, a);
  if (no) throw new Error(no);
  const d = structuredClone(c);
  const events: CampaignEvent[] = [];
  perform(d, f, a, events, randOf(d));
  return { c: d, events };
}

