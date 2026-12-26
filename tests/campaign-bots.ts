// Three simple computer players for Haven, one for each way to win. Shared by the campaign tests.
import {
  act, answerable, bestStance, endTurn, freeTraders, freeWarships, giftSize, LEADERS, newCampaign, rivalTurn, scoreOf, soldiersOf, standing, whyNot, winChance,
  type Action, type BattleReport, type Campaign, type Difficulty, type LeaderInfo,
} from '../src/campaign';

export type Plan = 'builder' | 'friend' | 'warlord' | 'idle';

const HOME: Record<Exclude<Plan, 'idle'>, LeaderInfo> = {
  builder: { ...LEADERS.olin, war: 0.2, trade: 0.4, friend: 0 },
  friend: { ...LEADERS.suri, war: 0.3, trade: 0.9, learn: 0.9 },
  warlord: { ...LEADERS.brakk, war: 1, learn: 0.6, trade: 0.4 },
};

export interface Played {
  c: Campaign;
  battles: BattleReport[];
  /** Fewest people Haven ever had. */
  low: number;
}

export function play(seed: number, difficulty: Difficulty, plan: Plan, check?: (c: Campaign) => void): Played {
  let c = newCampaign(seed, difficulty);
  const battles: BattleReport[] = [];
  let low = 99;
  const go = (a: Action): boolean => {
    if (whyNot(c, 0, a)) return false;
    c = act(c, a).c;
    return true;
  };
  while (c.phase === 'playing') {
    for (const o of [...c.offers]) if (!go({ type: 'answer', offer: o.id, option: answerable(c, o, 0) ? 0 : 1 })) go({ type: 'answer', offer: o.id, option: 1 });
    if (plan !== 'idle' && c.phase === 'playing') {
      // The home town is run the way a rival would run it.
      const d = structuredClone(c);
      let n = d.rng;
      rivalTurn(d, 0, [], () => (n = (Math.imul(n, 1664525) + 1013904223) >>> 0) / 2 ** 32, HOME[plan], true);
      c = d;
      if (plan === 'friend') befriend();
      if (plan === 'warlord') fight();
      go({ type: 'beacon' });
    }
    low = Math.min(low, c.factions[0].people.length);
    if (c.phase !== 'playing') break;
    const r = endTurn(c);
    c = r.c;
    for (const e of r.events) if (e.type === 'battle') battles.push(e.report);
    check?.(c);
  }
  return { c, battles, low };

  function befriend(): void {
    const me = (): Campaign['factions'][0] => c.factions[0];
    for (const f of c.factions.slice(1)) {
      go({ type: 'peace', to: f.id });
      if (go({ type: 'ally', to: f.id }) || standing(c, 0, f.id) !== 'peace') continue;
      const spare = me().people.find((p) => p.duty.type === 'idle' && !p.hurt) ?? me().people.find((p) => p.duty.type === 'work' && !p.hurt);
      if (spare && me().people.length > 7 && !me().people.some((p) => p.duty.type === 'envoy' && p.duty.to === f.id)) go({ type: 'assign', person: spare.id, duty: { type: 'envoy', to: f.id } });
      if (!c.routes.some((r) => r.owner === 0 && r.to === f.id)) {
        if (!freeTraders(c, 0)) go({ type: 'ship', kind: 'trader' });
        go({ type: 'route', to: f.id, give: 'wood', get: 'coins' });
      }
      const res = f.wants !== 'ideas' && me().store[f.wants] > giftSize(f.wants) + 8 ? f.wants : 'wood';
      if (me().gifts[f.id] < 3 && me().store[res] > giftSize(res) + 8) go({ type: 'gift', to: f.id, res });
    }
  }

  function fight(): void {
    const army = soldiersOf(c, 0);
    const ships = freeWarships(c, 0);
    if (army.length > ships * 4) go({ type: 'ship', kind: 'warship' });
    const n = Math.min(army.length, freeWarships(c, 0) * 4);
    const targets = c.factions.slice(1).filter((f) => !['ally', 'vassal'].includes(standing(c, 0, f.id))).map((f) => ({ f, p: winChance(c, 0, f.id, n, bestStance(c, 0, f.id)) }));
    const best = targets.sort((a, b) => b.p - a.p)[0];
    if (best && best.p > 0.7) go({ type: 'raid', to: best.f.id, aim: 'conquer', stance: bestStance(c, 0, best.f.id), soldiers: army.slice(0, n).map((p) => p.id) });
  }
}

export const line = (p: Played): string =>
  `${p.c.outcome} t${p.c.turn} low ${p.low} | raids on Haven ${p.battles.filter((b) => b.defender === 0).length} lost ${p.battles.filter((b) => b.defender === 0 && b.won).length} | ours ${p.battles.filter((b) => b.attacker === 0 && b.won).length}/${p.battles.filter((b) => b.attacker === 0).length} | all ${p.battles.length} taken ${p.battles.filter((b) => b.conquered).length} | ` +
  p.c.factions.map((f) => `${f.people.length}p a${f.age} s${scoreOf(p.c, f.id)} j${f.joy} b${f.beacon} ${f.id ? `r${f.relations[0]}${standing(p.c, 0, f.id)[0]}` : `v${f.overlord ?? '-'}`}`).join(' ; ');
