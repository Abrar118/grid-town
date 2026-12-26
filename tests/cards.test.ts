import { describe, expect, it } from 'vitest';
import {
  ACHIEVEMENTS, AGES, BUILDINGS, POLICIES, UNLOCKABLE_KINDS, canPlace, choosePolicy, currentAge, distance, earnedAchievements,
  newGame, place, recomputePollution, reroll, resolveGrowth, scoreCell,
} from '../src/core';
import type { Card, GameEvent, GameState, PolicyId, UnlockableKind } from '../src/core';
import { blankState, put, terrain } from './helpers';

const C = { q: 0, r: 0 };
const score = (s: GameState, q: number, r: number): number => scoreCell(s, { q, r }).total;
const withHand = (s: GameState, ...kinds: Card['kind'][]): GameState => ({ ...s, hand: kinds.map((kind, id) => ({ id, kind })) });
const smoky = (s: GameState): GameState => ({ ...s, cells: recomputePollution(s.cells) });
const withPolicy = (s: GameState, ...ids: PolicyId[]): GameState => ({ ...s, policies: ids });
const lvl = (s: GameState, q: number, r: number) => s.cells[`${q},${r}`].building?.level;

describe('the 20 new kinds: data', () => {
  it('are all unlockable, with an age, a small card weight and one achievement each', () => {
    expect(Object.keys(BUILDINGS)).toHaveLength(40);
    expect(UNLOCKABLE_KINDS).toHaveLength(23);
    for (const k of UNLOCKABLE_KINDS) {
      expect(BUILDINGS[k].weight).toBeLessThanOrEqual(8);
      expect(ACHIEVEMENTS.filter((a) => a.unlocks === k)).toHaveLength(1);
    }
    expect(AGES.map((a) => a.id)).toEqual(['stone', 'bronze', 'iron', 'medieval', 'industrial', 'modern', 'nuclear']);
    expect(['teahouse', 'lighthouse', 'school'].map((k) => BUILDINGS[k as UnlockableKind].age)).toEqual(['bronze', 'iron', 'medieval']);
  });
  it('has 20 policies more than before', () => expect(Object.keys(POLICIES)).toHaveLength(20));
});

describe('placement limits', () => {
  it('fishing hut and harbor: sand only; harbor also on the coast; quarry touches a mountain; castle one per island', () => {
    let s = terrain(blankState(), 2, 0, 'sand');
    s = terrain(terrain(s, 0, 0, 'sand'), -1, 0, 'mountain');
    expect(canPlace(s, { q: 1, r: 0 }, 'fishinghut')).toBe(false);
    expect(canPlace(s, { q: 2, r: 0 }, 'fishinghut')).toBe(true);
    expect(canPlace(s, { q: 0, r: 0 }, 'harbor')).toBe(false); // sand, but inland
    expect(canPlace(s, { q: 2, r: 0 }, 'harbor')).toBe(true);
    expect(canPlace(s, { q: 1, r: 0 }, 'harbor')).toBe(false);
    expect(canPlace(s, { q: 0, r: 0 }, 'quarry')).toBe(true); // touches the mountain
    expect(canPlace(s, { q: 1, r: 0 }, 'quarry')).toBe(false);
    expect(canPlace(s, { q: 1, r: 0 }, 'castle')).toBe(true);
    expect(canPlace(put(s, 0, 1, 'castle'), { q: 1, r: 0 }, 'castle')).toBe(false);
  });
  it('a built castle is not dealt again while the bag has anything else', () => {
    let s: GameState = { ...put(newGame(3, { unlocked: ['castle'] }), 0, 0, 'castle'), turn: 35, rerolls: 1000, bag: [] };
    for (let i = 0; i < 40; i++) {
      s = reroll(s).state;
      expect(s.hand.map((c) => c.kind)).not.toContain('castle');
    }
  });
});

describe('scoring of the new kinds', () => {
  it('fishing hut: +1 per touching water (up to 3); Fishery on a market', () => {
    const s = terrain(blankState(), 2, 0, 'sand');
    expect(score(s, 2, 0)).toBe(0); // empty
    expect(score(put(s, 2, 0, 'fishinghut'), 2, 0)).toBe(1 + 3); // 3 sea sides, capped
    expect(lvl(resolveGrowth(put(put(s, 2, 0, 'fishinghut'), 1, 0, 'market')).state, 2, 0)).toBe(2);
  });
  it('well, shrine, windmill (forest blocks), pasture', () => {
    expect(score(put(put(put(blankState(), 0, 0, 'well'), 1, 0, 'cottage'), 0, 1, 'tenement'), 0, 0)).toBe(1 + 2);
    expect(score(put(terrain(blankState(), 1, 0, 'mountain'), 0, 0, 'shrine'), 0, 0)).toBe(2 + 1);
    const wind = put(put(blankState(), 0, 0, 'windmill'), 1, 0, 'farm');
    expect(score(wind, 0, 0)).toBe(2 + 1);
    expect(score(terrain(wind, 0, 1, 'forest'), 0, 0)).toBe(0);
    const pasture = put(put(put(blankState(), 0, 0, 'pasture'), 1, 0, 'farm'), 0, 1, 'cottage');
    expect(score(pasture, 0, 0)).toBe(1 + 1 - 1);
  });
  it('quarry lifts touching workshops; stonemasons double the mountain bonus', () => {
    let s = terrain(put(put(blankState(), 0, 0, 'quarry'), 1, 0, 'workshop'), 0, -1, 'mountain');
    expect(score(s, 0, 0)).toBe(2 + 1);
    expect(score(s, 1, 0)).toBe(3 + 1);
    s = withPolicy(s, 'stonemasons');
    expect(score(s, 0, 0)).toBe(2 + 2);
  });
  it('smithy: mountains and quarries; castle: houses minus noisy neighbours; factory; inn', () => {
    const smithy = put(put(terrain(blankState(), 0, -1, 'mountain'), 0, 0, 'smithy'), 1, 0, 'quarry');
    expect(score(smithy, 0, 0)).toBe(3 + 2);
    const castle = put(put(put(blankState(), 0, 0, 'castle'), 1, -1, 'cottage', 2), 0, 1, 'smithy');
    expect(score(castle, 0, 0)).toBe(4 + 1 - 2);
    const fac = put(put(blankState(), 0, 0, 'factory'), 1, 0, 'workshop');
    expect(score(fac, 0, 0)).toBe(5 + 1);
    expect(score(put(put(put(blankState(), 0, 0, 'inn'), 1, 0, 'market'), 0, 1, 'workshop'), 0, 0)).toBe(1 + 2 + 1);
  });
  it('chapel and hospital count cottages near (tenements too), with caps', () => {
    let s = put(blankState(), 0, 0, 'chapel');
    for (const [q, r] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, -1], [-1, 1]]) s = put(s, q, r, 'cottage');
    expect(score(s, 0, 0)).toBe(2 + 4);
    expect(score(put(s, 0, 0, 'hospital'), 0, 0)).toBe(2 + 6);
  });
  it('harbor, railstation, watchtower, solar, potter, park', () => {
    const sea = terrain(blankState(), 2, 0, 'sand');
    expect(score(put(sea, 2, 0, 'harbor'), 2, 0)).toBe(2 + 6);
    const rail = put(put(put(blankState(), 0, 0, 'railstation'), 1, 0, 'cottage'), 0, 1, 'market');
    expect(score(put(rail, -1, 0, 'cottage'), 0, 0)).toBe(1 + 2);
    const tower = terrain(put(put(blankState(), 0, 0, 'watchtower'), 1, 0, 'cottage'), 1, 0, 'sand');
    expect(score(tower, 0, 0)).toBe(1 + 1);
    expect(score(put(blankState(), 0, 0, 'solar'), 0, 0)).toBe(3 + 1);
    expect(score(put(put(blankState(), 0, 0, 'potter'), 1, 0, 'cottage'), 1, 0)).toBe(1); // no workshop penalty
    expect(score(put(put(blankState(), 0, 0, 'park'), 1, 0, 'park'), 0, 0)).toBe(3 - 1);
  });
  it('tenement is a cottage for others and ignores workshops, factories and smoke; cottages hate smithies and factories', () => {
    const s = smoky(put(put(put(blankState(), 0, 0, 'tenement'), 1, 0, 'workshop'), 0, 1, 'garden'));
    expect(score(s, 0, 0)).toBe(3 - 1);
    const mk = put(put(blankState(), 0, 0, 'market'), 1, 0, 'tenement');
    expect(score(mk, 0, 0)).toBe(1 + 1); // adjacent cottage-family unlocks the market
    const c = smoky(put(put(blankState(), 0, 0, 'cottage'), 1, 0, 'smithy'));
    expect(score(c, 0, 0)).toBe(1 - 2 - 2); // adjacent smithy and its smoke
    expect(score(withPolicy(c, 'clean-air'), 0, 0)).toBe(1 - 1 - 1);
    expect(score(smoky(put(put(blankState(), 0, 0, 'cottage'), -2, 0, 'factory')), 0, 0)).toBe(1 - 2 - 2);
  });
});

describe('smoke', () => {
  it('smithy and factory smoke; park clears within 2; solar clears itself', () => {
    const s = smoky(put(put(blankState(), 0, 0, 'factory'), 2, 0, 'cottage'));
    expect(s.cells['2,0'].polluted).toBe(true); // factory smokes 2 steps
    expect(smoky(put(s, 1, -1, 'park')).cells['2,0'].polluted).toBe(false);
    expect(smoky(put(s, 2, 0, 'solar')).cells['2,0'].polluted).toBe(false);
    expect(smoky(put(blankState(), 0, 0, 'smithy')).cells['1,0'].polluted).toBe(true);
  });
});

describe('growth of the new kinds', () => {
  it('Shrine -> Temple with 3 kinds touching; Pasture -> Ranch with 2 farms; Tenement -> Apartments', () => {
    const temple = put(put(put(put(blankState(), 0, 0, 'shrine'), 1, 0, 'cottage'), 0, 1, 'garden'), -1, 0, 'farm');
    expect(lvl(resolveGrowth(temple).state, 0, 0)).toBe(2);
    const ranch = put(put(put(blankState(), 0, 0, 'pasture'), 1, 0, 'farm'), 0, 1, 'farm');
    expect(lvl(resolveGrowth(ranch).state, 0, 0)).toBe(2);
    const apt = put(put(put(blankState(), 0, 0, 'tenement'), 1, 0, 'market'), -1, 0, 'factory');
    expect(lvl(resolveGrowth(apt).state, 0, 0)).toBe(2);
    expect(lvl(resolveGrowth(put(put(blankState(), 0, 0, 'tenement'), 1, 0, 'market')).state, 0, 0)).toBe(1);
  });
});

describe('hazards', () => {
  const dry = (s: GameState): GameState => {
    let t = s;
    for (const c of Object.values(t.cells)) if (distance(c, C) === 2) t = terrain(t, c.q, c.r, 'sand');
    return { ...t, seasonIndex: 1, turn: 22 };
  };
  const turn = (s: GameState, at = { q: 2, r: -2 }): { state: GameState; events: GameEvent[] } => place(withHand(s, 'lighthouse'), 0, at);
  it('a well keeps touching hexes from catching fire; a watchtower protects buildings within 2', () => {
    for (const guard of ['well', 'watchtower'] as const) {
      let s = dry(put(blankState(), 0, 0, 'workshop'));
      s = put(s, guard === 'well' ? 1 : 2, guard === 'well' ? 0 : -1, guard);
      s = { ...s, cells: { ...s.cells, '0,0': { ...s.cells['0,0'], fireWarning: true } } };
      const r = turn(s);
      expect(r.state.cells['0,0'].burning).toBeUndefined();
      expect(r.events.map((e) => e.type)).not.toContain('fireStart');
    }
    const open = dry(put(blankState(), 0, 0, 'workshop'));
    const lit = turn({ ...open, cells: { ...open.cells, '0,0': { ...open.cells['0,0'], fireWarning: true } } });
    expect(lit.state.cells['0,0'].burning).toBe(0);
    expect(lit.state.stats.fires).toBe(1);
  });
  it('firebreaks stop fire spreading', () => {
    let s = dry(put(put(blankState(), 0, 0, 'workshop'), 1, 0, 'cottage'));
    s = { ...s, cells: { ...s.cells, '0,0': { ...s.cells['0,0'], burning: 0 } } };
    expect(turn(s).state.cells['1,0'].burning).toBe(0);
    expect(turn(withPolicy(s, 'firebreaks')).state.cells['1,0'].burning).toBeUndefined();
  });
  const monsoon = (s: GameState): GameState => ({ ...terrain(s, 2, 0, 'sand'), seasonIndex: 2, turn: 33 });
  const flood = (s: GameState): GameState => {
    const warn = place(withHand(s, 'cottage'), 0, { q: -2, r: 0 });
    return place(withHand(warn.state, 'cottage'), 0, { q: 0, r: -2 }).state;
  };
  it('a granary protects touching farms from floods; levees protect everything', () => {
    const farm = monsoon(put(put(blankState(), 2, 0, 'farm', 2), 1, 1, 'granary'));
    expect(lvl(flood(farm), 2, 0)).toBe(2);
    const plain = monsoon(put(blankState(), 2, 0, 'farm', 2));
    expect(lvl(flood(plain), 2, 0)).toBe(1);
    expect(lvl(flood(withPolicy(plain, 'levees')), 2, 0)).toBe(2);
  });
  it('a hospital restores a flooded building a turn later', () => {
    const s = monsoon(put(put(blankState(), 2, 0, 'cottage', 3), 0, 1, 'hospital'));
    const hit = flood(s);
    expect(lvl(hit, 2, 0)).toBe(2);
    const next = place(withHand(hit, 'cottage'), 0, { q: -2, r: 2 });
    expect(lvl(next.state, 2, 0)).toBe(3);
    expect(next.events).toContainEqual({ type: 'recovered', at: { q: 2, r: 0 }, kind: 'cottage', level: 3 });
    const none = place(withHand(flood(monsoon(put(blankState(), 2, 0, 'cottage', 3))), 'cottage'), 0, { q: -2, r: 2 });
    expect(lvl(none.state, 2, 0)).toBe(2);
  });
  it('a harbor pays a coin each turn', () => {
    const s = terrain(put(blankState(), 2, 0, 'harbor'), 2, 0, 'sand');
    expect(place(withHand(s, 'cottage'), 0, { q: -2, r: 0 }).state.coins).toBe(1);
  });
});

describe('policies', () => {
  it('the council offers 4 distinct unowned policies', () => {
    let s: GameState = { ...newGame(4), seasonTargets: [0, 0, 0, 0], policies: ['green-charter', 'row-houses'] };
    while (s.phase === 'placing') s = place(s, 0, Object.values(s.cells).find((c) => canPlace(s, c, s.hand[0].kind))!).state;
    expect(s.policyOffer).toHaveLength(4);
    expect(new Set(s.policyOffer).size).toBe(4);
    expect(s.policyOffer).not.toContain('green-charter');
  });
  it('extra hands, trade winds, patronage, big families, market charter, rich soil, fishers guild, sacred grounds', () => {
    const chosen = choosePolicy({ ...newGame(4), phase: 'choosingPolicy', policyOffer: ['extra-hands'] }, 'extra-hands').state;
    expect(chosen.rerolls).toBe(3);
    expect(Object.keys(POLICIES)).toContain('trade-winds');
    expect(score(withPolicy(put(blankState(), 0, 0, 'well'), 'patronage'), 0, 0)).toBe(2);
    expect(score(withPolicy(put(blankState(), 0, 0, 'cottage'), 'patronage'), 0, 0)).toBe(1); // not at the top level
    let big = put(blankState(), 0, 0, 'cottage');
    for (const [q, r] of [[1, 0], [-1, 0], [0, 1]]) big = put(big, q, r, 'cottage');
    expect(score(withPolicy(big, 'big-families'), 0, 0)).toBe(1 + 3);
    const mk = put(put(blankState(), 0, 0, 'market'), 1, 0, 'cottage');
    const edge = { q: 3, r: 0, terrain: 'grass', variety: 0, building: { kind: 'cottage', level: 1, placedTurn: 0 }, locked: false, polluted: false, floodWarning: false } as const;
    const far = { ...mk, cells: { ...mk.cells, '3,0': edge } }; // 3 steps from the market
    expect(score(far, 0, 0)).toBe(1 + 1);
    expect(score(withPolicy(far, 'market-charter'), 0, 0)).toBe(1 + 2);
    const soil = put(put(blankState(), 0, 0, 'farm'), 1, 0, 'farm');
    expect(lvl(resolveGrowth(soil).state, 0, 0)).toBe(1);
    expect(lvl(resolveGrowth(withPolicy(soil, 'rich-soil')).state, 0, 0)).toBe(2);
    expect(score(withPolicy(put(terrain(blankState(), 2, 0, 'sand'), 2, 0, 'fishinghut'), 'fishers-guild', 'sacred-grounds'), 2, 0)).toBe(1 + 3 + 2);
    expect(score(withPolicy(put(blankState(), 0, 0, 'shrine'), 'sacred-grounds'), 0, 0)).toBe(4);
  });
});

describe('ages', () => {
  it('advance every 10 turns, ending in the Modern Age', () => {
    const at = (turn: number) => currentAge({ ...blankState(), turn }).id;
    expect([0, 9, 10, 20, 30, 40, 50, 59].map(at)).toEqual(['stone', 'stone', 'bronze', 'iron', 'medieval', 'industrial', 'modern', 'modern']);
  });
  it('the bag only holds base kinds and unlocked kinds of the current age or earlier', () => {
    const all = [...UNLOCKABLE_KINDS];
    const kinds = (s: GameState): Set<string> => {
      const seen = new Set<string>();
      let t: GameState = { ...s, rerolls: 10000, bag: [] };
      for (let i = 0; i < 400; i++) {
        t = reroll(t).state;
        t.hand.forEach((c) => seen.add(c.kind));
      }
      return seen;
    };
    const base = ['cottage', 'garden', 'market', 'farm', 'workshop'];
    const start = newGame(8, { unlocked: all });
    expect(kinds(start)).toEqual(new Set([...base, 'fishinghut', 'well', 'shrine']));
    expect(kinds({ ...start, turn: 10 })).toEqual(new Set([...base, 'fishinghut', 'well', 'shrine', 'teahouse', 'granary', 'potter', 'pasture']));
    expect(kinds({ ...start, turn: 55 }).size).toBe(28);
    const daily = newGame(8, { daily: true });
    expect(kinds({ ...daily, turn: 55 })).toEqual(new Set(base));
  });
  it('a new age adds its unlocked kinds to the bag in place()', () => {
    let s: GameState = { ...newGame(9, { unlocked: ['teahouse'] }), turn: 9 };
    s = { ...s, bag: ['cottage'] };
    const r = place(s, 0, Object.values(s.cells).find((c) => canPlace(s, c, s.hand[0].kind))!);
    expect(r.events).toContainEqual({ type: 'ageStart', age: 'bronze' });
    expect(r.state.bag).toContain('teahouse');
    // no unlocked kinds in the new age: the bag is left alone
    const plain: GameState = { ...newGame(9), turn: 9, bag: ['cottage', 'garden', 'farm', 'market'] };
    const r2 = place(plain, 0, Object.values(plain.cells).find((c) => canPlace(plain, c, plain.hand[0].kind))!);
    expect(r2.state.bag.length).toBeLessThanOrEqual(4);
  });
});

describe('new achievements', () => {
  const done = (over: Partial<GameState>): GameState => ({ ...blankState(), phase: 'won', ...over });
  const withStats = (s: GameState, stats: Partial<GameState['stats']>): GameState => ({ ...s, stats: { ...s.stats, ...stats } });
  it('unlock the right kinds', () => {
    const id = (a: string) => ACHIEVEMENTS.find((x) => x.id === a)!.unlocks;
    expect([id('sand-5'), id('extinguish-2'), id('no-workshop'), id('three-townhouses'), id('score-500')]).toEqual([
      'fishinghut', 'well', 'potter', 'castle', 'solar',
    ]);
  });
  it('are judged from run stats and the final board', () => {
    const earned = (s: GameState): string[] => earnedAchievements(s);
    const s = withStats(done({ score: 320 }), {
      sandPlaced: 5, extinguished: 2, reached: { farm2: 3, farm1: 8, workshop2: 3, market2: 2 }, longestChain: 3, floods: 1, fires: 1,
    });
    for (const a of ['sand-5', 'extinguish-2', 'score-150', 'score-300', 'orchards-3', 'farms-8', 'mills-3', 'bazaars-2', 'chain-3', 'flood-fire'])
      expect(earned(s)).toContain(a);
    for (const a of ['score-400', 'huts-3', 'summer-safe', 'neighbourly', 'win-factory']) expect(earned(s)).not.toContain(a);
    expect(earned({ ...s, seasonIndex: 3 })).toContain('summer-safe');
    expect(earned(withStats({ ...s, seasonIndex: 3 }, { summerBurned: 1 }))).not.toContain('summer-safe');
    expect(earned(put(withStats(s, { requestsDone: 5 }), 0, 0, 'lighthouse'))).toContain('neighbourly');
    expect(earned(put(s, 0, 0, 'factory'))).toContain('win-factory');
    expect(earned({ ...put(s, 0, 0, 'factory'), phase: 'lost' })).not.toContain('win-factory');
  });
  it('count cottages and kinds at the end', () => {
    let s = done({});
    const kinds = ['cottage', 'garden', 'market', 'farm', 'workshop', 'teahouse', 'school', 'lighthouse', 'well', 'shrine'] as const;
    kinds.forEach((k, i) => (s = put(s, i - 2, 0, k)));
    expect(earnedAchievements(s)).toContain('kinds-10');
    let h = done({});
    for (let i = 0; i < 12; i++) h = put(h, ((i % 5) - 2), Math.floor(i / 5) - 1, 'cottage');
    expect(earnedAchievements(h)).toContain('cottages-12');
  });
});
