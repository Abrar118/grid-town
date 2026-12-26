import { baseMood, DIFFICULTIES, GROW_AT, LAST_TURN, LEADERS, RES_NAMES, RES_VALUE, TURNS_PER_SEASON } from './data';
import { addPerson, checkUnity, finish, freeWorkers, news, pay, randOf, tradeReturn, type Rand } from './actions';
import { rivalTurn } from './rivals';
import { armyPower, capOf, guardOf, hasHospital, hasLighthouse, homesOf, incomeOf, isDamaged, isSheltered, islandName, joyOf, price, routeTurns, scoreOf, standing, unservedReactors, whyNot } from './rules';
import { key, neighbors } from '../core/hex';
import type { CellKey } from '../core/types';
import type { ActResult, Campaign, CampaignEvent, FactionId, Offer, OfferKind, Raid, Res } from './types';
import { battle, shift } from './war';
import { marketWish } from './world';

/** A tiny first town stays: hunger never empties an island. */
const MIN_PEOPLE = 4;

/** Work, food, new people, practice and healing for one island. */
function live(d: Campaign, f: FactionId, ev: CampaignEvent[], rand: Rand): void {
  const me = d.factions[f];
  const inc = incomeOf(d, f);
  const hungry = me.store.food + inc.food < 0;
  const cap = capOf(d, f);
  // Full barns take no more, but what is already there stays.
  for (const r of Object.keys(inc) as Res[]) me.store[r] = Math.max(0, r === 'ideas' ? me.store[r] + inc[r] : Math.min(Math.max(cap, me.store[r]), me.store[r] + inc[r]));
  if (f === 0) ev.push({ type: 'income', gains: inc });
  if (hungry && me.people.length > MIN_PEOPLE) {
    const p = me.people.find((x) => x.duty.type === 'idle') ?? me.people.find((x) => x.duty.type === 'work');
    if (p) {
      me.people = me.people.filter((x) => x !== p);
      if (f === 0) {
        ev.push({ type: 'left', name: p.name });
        news(d, ev, `${p.name} left because there was nothing to eat`, 'bad', 0);
      }
    }
  }
  if (me.people.length < homesOf(d, f) && me.store.food >= me.people.length) {
    me.growth += me.joy >= 70 ? 3 : me.joy >= 45 ? 2 : me.joy >= 25 ? 1 : 0;
    if (me.growth >= GROW_AT) {
      me.growth -= GROW_AT;
      const p = addPerson(d, f, rand);
      if (f === 0) {
        ev.push({ type: 'arrived', person: p.id, name: p.name });
        news(d, ev, `${p.name} moves to Haven`, 'good', 0);
      }
    }
  }
  const heal = hasHospital(d, f) ? 2 : 1;
  for (const p of me.people) {
    if (p.hurt) {
      p.hurt -= heal;
      if (p.hurt <= 0) delete p.hurt;
    } else if (p.duty.type !== 'idle' && p.duty.type !== 'away') p.xp++;
  }
  me.cheer = Math.abs(me.cheer) <= 2 ? 0 : me.cheer - 2 * Math.sign(me.cheer);
  me.joy = joyOf(d, f);
}

/** Unserved reactors warn the player and have a 10% chance each turn to leak. */
function checkLeaks(d: Campaign, f: FactionId, ev: CampaignEvent[], rand: Rand): void {
  const unserved = unservedReactors(d, f);
  if (!unserved.length) return;
  const mine = f === 0;
  if (mine) {
    const already = d.log.some((e) => e.turn === d.turn && e.text.includes('no place for its waste'));
    if (!already) {
      const msg = unserved.length === 1
        ? 'Your reactor has no place for its waste. Build a Cask Yard or Deep Vault.'
        : `${unserved.length} reactors have no place for their waste. Build a Cask Yard or Deep Vault.`;
      news(d, ev, msg, 'bad', 0);
    }
  }
  const me = d.factions[f];
  for (const r of unserved) {
    const rk = key(r);
    if (isDamaged(d, rk)) continue;
    if (rand() >= 0.1) continue;
    if (isSheltered(d, f, r)) {
      if (mine) news(d, ev, 'A leak at your reactor was stopped by the shelter', 'info', 0);
      continue;
    }
    const hit: CellKey[] = [rk];
    for (const n of neighbors(r)) {
      const nk = key(n);
      if (d.cells[nk]?.islandId === f && d.cells[nk].building) hit.push(nk);
    }
    for (const hk of hit) {
      if (hk === me.hall || isDamaged(d, hk)) continue;
      d.damaged.push(hk);
      freeWorkers(d, hk);
    }
    if (mine) news(d, ev, 'Your reactor leaked! It and nearby buildings are damaged.', 'bad', 0);
  }
}

function sailTraders(d: Campaign, ev: CampaignEvent[], rand: Rand): void {
  for (const r of [...d.routes]) {
    if (--r.due > 0) continue;
    const me = d.factions[r.owner];
    const them = d.factions[r.to];
    r.due = routeTurns(d, r.owner, r.to);
    const p = price(d, r.owner, r.to, r.give, r.get);
    if (me.store[r.give] < p.give) {
      if (r.owner === 0) news(d, ev, `Your ship to ${islandName(d, r.to)} waits: not enough ${RES_NAMES[r.give].toLowerCase()}`, 'info', r.to);
      continue;
    }
    pay(me, { [r.give]: p.give });
    const pirate = me.war.find((id) => d.factions[id].warships > 0);
    if (pirate !== undefined && !hasLighthouse(d, r.owner) && rand() < 0.2) {
      pay(d.factions[pirate], { [r.give]: p.give }, 1);
      if (r.owner === 0) news(d, ev, `${islandName(d, pirate)} took your cargo of ${p.give} ${RES_NAMES[r.give].toLowerCase()}`, 'bad', pirate);
      continue;
    }
    pay(me, { [r.get]: p.get }, 1);
    pay(them, { [r.give]: p.give }, 1);
    pay(them, { [r.get]: Math.floor(p.get / 2) });
    r.trips++;
    shift(d, r.to, r.owner, 2);
    shift(d, r.owner, r.to, 2);
    if (r.owner === 0) ev.push({ type: 'cargo', route: r.id, gave: p.give, got: p.get, give: r.give, get: r.get });
  }
}

function moveRaids(d: Campaign, ev: CampaignEvent[], rand: Rand): void {
  for (const r of [...d.raids]) {
    if (--r.left > 0) continue;
    const me = d.factions[r.owner];
    if (r.returning) {
      pay(me, r.loot ?? {}, 1);
      for (const p of me.people) if (p.duty.type === 'away' && p.duty.raid === r.id) p.duty = { type: 'soldier' };
      d.raids = d.raids.filter((x) => x !== r);
      const loot = Object.entries(r.loot ?? {}).map(([k, n]) => `${n} ${RES_NAMES[k as Res].toLowerCase()}`);
      if (r.owner === 0) news(d, ev, `Your soldiers are home${loot.length ? ` with ${loot.join(', ')}` : ''}`, 'good', 0);
      continue;
    }
    if (['ally', 'vassal'].includes(standing(d, r.owner, r.to)) || !me.war.includes(r.to)) turnBack(r); // peace came first
    else {
      const report = battle(d, r, rand);
      ev.push({ type: 'battle', report });
      const [a, b] = [islandName(d, r.owner), islandName(d, r.to)];
      const mine = r.owner === 0 || r.to === 0;
      const good = (r.owner === 0) === report.won;
      const text = report.conquered ? `${a} takes ${b}!` : report.won ? `${a} raids ${b}` : `${b} drives off ${a}`;
      news(d, ev, text, mine ? (good ? 'good' : 'bad') : 'info', report.won ? r.owner : r.to);
      turnBack(r);
      if (!r.soldiers.length) {
        me.warships = Math.max(0, me.warships - r.ships);
        d.raids = d.raids.filter((x) => x !== r);
      }
    }
  }
}

function turnBack(r: Raid): void {
  r.returning = true;
  r.left = r.turns;
}

/** Feelings slowly return to what they were; envoys and shared enemies warm them. */
function drift(d: Campaign): void {
  for (const a of d.factions) {
    for (const b of d.factions) {
      if (a.id === b.id) continue;
      const base = baseMood(a.leader, b.leader);
      const rel = a.relations[b.id];
      if (d.turn % 2 === 0 && rel !== base && !a.allies.includes(b.id)) shift(d, a.id, b.id, Math.sign(base - rel));
      if (b.people.some((p) => p.duty.type === 'envoy' && p.duty.to === a.id)) shift(d, a.id, b.id, b.boons.includes('charm') ? 2 : 1);
      if (a.war.some((x) => b.war.includes(x))) shift(d, a.id, b.id, 2);
    }
  }
}

function newSeason(d: Campaign, rand: Rand): void {
  for (const f of d.factions) {
    f.gifts = f.gifts.map(() => 0);
    Object.assign(f, marketWish(rand));
  }
}

/** At most one leader (or event) comes to the player each turn. */
function newOffer(d: Campaign, rand: Rand): void {
  if (d.offers.length || d.turn < 3) return;
  const me = d.factions[0];
  const level = DIFFICULTIES[d.difficulty];
  const make = (from: FactionId, kind: OfferKind, amount: number, text: string, options: [string, string][], about?: FactionId): void => {
    const o: Offer = { id: d.nextId++, from, kind, amount, text, options: options.map(([label, hint]) => ({ label, hint })), about };
    d.offers.push(o);
  };
  const rivals = d.factions.filter((f) => f.id).sort(() => rand() - 0.5);
  for (const f of rivals) {
    const who = LEADERS[f.leader];
    const st = standing(d, 0, f.id);
    const rel = f.relations[0];
    if (st === 'war' && f.overlord === undefined && rand() < 0.1 + (armyPower(d, 0) > armyPower(d, f.id) ? 0.2 : 0)) {
      const n = Math.min(f.store.coins, 10 + 3 * f.age);
      return make(f.id, 'peace', n, 'Enough of this. Let our ships go home, and I will pay for the damage.', [['Make peace', `You get ${n} coins`], ['Keep fighting', 'The war goes on']]);
    }
    if (st !== 'peace') continue;
    if (who.war > 0.6 && d.turn >= level.warFrom - 2 && d.turn - d.lastRaid > 5 && armyPower(d, f.id) > armyPower(d, 0) + 0.5 * guardOf(d, 0) && rand() < 0.3) {
      const n = 8 + 3 * me.age;
      return make(f.id, 'tribute', n, `Nice little town. It would be a pity if my ships came by. Pay ${n} coins and they will not.`, [[`Pay ${n} coins`, 'No raid for a while'], ['Refuse', 'He may declare war']]);
    }
    if (!whyNot(d, 0, { type: 'ally', to: f.id }) && rand() < 0.3) return make(f.id, 'alliance', 0, 'Our people sing the same songs by now. Shall we stand together?', [['Become allies', 'They join you for good'], ['Not yet', 'They will be a little sad']]);
    if (rel >= 35 && rand() < 0.08) {
      const n = 8 + 2 * f.age;
      return make(f.id, 'gift', n, 'Our barns are full, and we thought of you.', [['Thank them', `You get ${n} food`], ['Send 3 goods back', `${n} food, and they like you much more`]]);
    }
    const foe = f.war.find((id) => id !== 0);
    if (foe !== undefined && rel > -10 && rand() < 0.15) {
      const n = 8 + 2 * me.age;
      return make(f.id, 'help', n, `${islandName(d, foe)} is at our shores. Can you spare some coins for our defence?`, [[`Send ${n} coins`, 'They will not forget it'], ['Stay out of it', 'They will not forget that either']], foe);
    }
    if (rel > -20 && who.trade > 0.4 && rand() < 0.12 && f.wants !== 'ideas') {
      const n = Math.max(4, Math.round(16 / RES_VALUE[f.wants]));
      if (me.store[f.wants] >= n) {
        const got = tradeReturn(d, { from: f.id, amount: n });
        return make(f.id, 'trade', n, `We badly need ${RES_NAMES[f.wants].toLowerCase()}. I will pay better than any market.`, [[`Give ${n} ${RES_NAMES[f.wants].toLowerCase()}`, `You get ${got} ${RES_NAMES[f.sells].toLowerCase()}`], ['No, thank you', 'No hard feelings']]);
      }
    }
  }
  if (d.turn > 6 && rand() < 0.06) make(0, 'settlers', 2, 'A small boat lands on your beach. Two people ask if they may stay.', [['Welcome them', '2 new people'], ['Send them on', 'Your people feel a little ashamed']]);
  else if (d.turn > 8 && rand() < 0.08) {
    const n = 8 + me.people.length;
    if (me.store.food > n * 1.5 && me.store.coins > 12) make(0, 'festival', n, 'The harvest is in, and people are asking for a festival. Even the other islands would hear the music.', [['Hold it', `${n} food and 5 coins. Joy goes up, and other islands like you more`], ['Not this year', 'Save the food']]);
  }
}

/** Everything that happens after the player presses End turn. */
export function endTurn(c: Campaign): ActResult {
  if (c.phase !== 'playing') return { c, events: [] };
  const d = structuredClone(c);
  const ev: CampaignEvent[] = [];
  const rand = randOf(d);
  for (const f of d.factions) live(d, f.id, ev, rand);
  for (const f of d.factions) checkLeaks(d, f.id, ev, rand);
  sailTraders(d, ev, rand);
  moveRaids(d, ev, rand);
  for (const f of d.factions) if (f.id && d.phase === 'playing') rivalTurn(d, f.id, ev, rand);
  drift(d);
  d.offers = [];
  for (const f of d.factions) f.talked = [];
  if (d.turn % TURNS_PER_SEASON === 0) newSeason(d, rand);
  checkUnity(d, ev);
  if (d.phase === 'playing' && d.turn >= LAST_TURN) {
    const best = d.factions.map((f) => scoreOf(d, f.id));
    finish(d, ev, best[0] >= Math.max(...best.slice(1)) ? 'points' : 'lost-points');
  }
  if (d.phase === 'playing') {
    d.turn++;
    newOffer(d, rand);
  }
  for (const f of d.factions) f.joy = joyOf(d, f.id);
  return { c: d, events: ev };
}

