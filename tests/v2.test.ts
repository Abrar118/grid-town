import { describe, expect, it } from 'vitest';
import {
  ACHIEVEMENTS, UNLOCKABLE_KINDS, buyLand, canBuy, canPlace, choosePolicy, distance, earnedAchievements, landCost, newGame,
  place, previewPlacement, recomputePollution, reroll, resolveGrowth, scoreCell, spendUndo, totalScore,
} from '../src/core';
import type { Card, GameEvent, GameState, Request } from '../src/core';
import { blankState, put, terrain } from './helpers';

const lvl = (s: GameState, q: number, r: number) => s.cells[`${q},${r}`].building?.level;
const withHand = (s: GameState, ...kinds: Card['kind'][]): GameState => ({ ...s, hand: kinds.map((kind, id) => ({ id, kind })) });
const polluted = (s: GameState): GameState => ({ ...s, cells: recomputePollution(s.cells) });
const types = (events: GameEvent[]) => events.map((e) => e.type);
const req = (over: Partial<Request>): Request => ({
  id: 1, at: { q: 0, r: 0 }, want: 'near', kind: 'garden', radius: 2, dueTurn: 9, text: 'x', ...over,
});

describe('v2 growth: level 3', () => {
  it('Grove -> Botanic Garden: Townhouse touching and an Orchard within 2', () => {
    let s = put(put(put(blankState(), 0, 0, 'garden', 2), 1, 0, 'cottage', 3), -2, 0, 'farm', 2);
    expect(lvl(resolveGrowth(s).state, 0, 0)).toBe(3);
    s = put(put(blankState(), 0, 0, 'garden', 2), 1, 0, 'cottage', 3);
    expect(lvl(resolveGrowth(s).state, 0, 0)).toBe(2);
  });
  it('Bazaar -> Grand Bazaar: 2 Townhouses within 2', () => {
    let s = put(put(blankState(), 0, 0, 'market', 2), 1, 0, 'cottage', 3);
    expect(lvl(resolveGrowth(s).state, 0, 0)).toBe(2);
    s = put(s, -2, 0, 'cottage', 3);
    expect(lvl(resolveGrowth(s).state, 0, 0)).toBe(3);
  });
  it('Orchard -> Homestead: touching House and a Mill within 2', () => {
    let s = put(put(blankState(), 0, 0, 'farm', 2), 1, 0, 'cottage', 2);
    expect(lvl(resolveGrowth(s).state, 0, 0)).toBe(2);
    s = put(s, 0, -2, 'workshop', 2);
    expect(lvl(resolveGrowth(s).state, 0, 0)).toBe(3);
  });
  it('Mill -> Guildhall: Grand Bazaar touching, or 2 Townhouses touching', () => {
    expect(lvl(resolveGrowth(put(put(blankState(), 0, 0, 'workshop', 2), 1, 0, 'market', 3)).state, 0, 0)).toBe(3);
    let s = put(put(blankState(), 0, 0, 'workshop', 2), 1, 0, 'cottage', 3);
    expect(lvl(resolveGrowth(s).state, 0, 0)).toBe(2);
    s = put(s, -1, 0, 'cottage', 3);
    expect(lvl(resolveGrowth(s).state, 0, 0)).toBe(3);
  });
  it('House -> Townhouse also accepts a touching Orchard; a School needs only 1 cottage friend', () => {
    let s = put(put(put(put(blankState(), 0, 0, 'cottage', 2), 1, 0, 'farm', 2), -1, 0, 'cottage'), 0, 1, 'cottage');
    expect(lvl(resolveGrowth(s).state, 0, 0)).toBe(3);
    s = put(put(put(blankState(), 0, 0, 'cottage', 2), 1, -1, 'market'), 0, 1, 'cottage');
    expect(lvl(resolveGrowth(s).state, 0, 0)).toBe(2);
    expect(lvl(resolveGrowth(put(s, 1, 0, 'school')).state, 0, 0)).toBe(3);
  });
  it('the new buildings never grow', () => {
    const s = put(put(put(blankState(), 0, 0, 'teahouse'), 1, 0, 'school'), -1, 0, 'lighthouse');
    expect(resolveGrowth(s).events).toEqual([]);
  });
  it('preview reports the chain length (3 passes here)', () => {
    let s = blankState();
    for (const [q, r, k, l] of [[0, 0, 'market', 1], [1, 0, 'cottage', 1], [-1, 0, 'cottage', 2], [0, -1, 'cottage', 2], [-1, 1, 'workshop', 1]] as const) s = put(s, q, r, k, l);
    s = withHand(terrain(s, -2, 1, 'forest'), 'garden');
    expect(previewPlacement(s, 0, { q: 2, r: -1 })!.chain).toBe(3);
    expect(previewPlacement(s, 0, { q: 0, r: 2 })!.chain).toBe(0);
  });
});

describe('v2 scoring', () => {
  const at = { q: 0, r: 0 };
  it('level 3 base scores', () => {
    expect(scoreCell(put(blankState(), 0, 0, 'garden', 3), at).total).toBe(7);
    expect(scoreCell(put(put(blankState(), 0, 0, 'market', 3), 1, 0, 'cottage'), at).total).toBe(4 + 1);
    expect(scoreCell(put(blankState(), 0, 0, 'farm', 3), at).total).toBe(5);
    expect(scoreCell(put(blankState(), 0, 0, 'workshop', 3), at).total).toBe(8);
  });
  it('tea house, school, lighthouse', () => {
    expect(scoreCell(put(put(put(blankState(), 0, 0, 'teahouse'), 1, 0, 'market'), -1, 0, 'cottage'), at).total).toBe(2 + 2 + 1);
    expect(scoreCell(put(put(put(blankState(), 0, 0, 'school'), 1, 0, 'cottage'), -2, 0, 'cottage'), at).total).toBe(2 + 2);
    expect(scoreCell(put(blankState(), 0, 0, 'lighthouse'), at).total).toBe(1);
  });
  it('requestBonus counts toward the score', () => {
    const s = { ...put(blankState(), 0, 0, 'lighthouse'), requestBonus: -4 };
    expect(place(withHand(s, 'cottage'), 0, { q: 2, r: 0 }).state.score).toBe(1 + 1 - 4);
  });
});

describe('pollution', () => {
  it('a workshop smokes touching cells, a Mill smokes 2 steps, and smoke costs -2', () => {
    let s = polluted(put(put(blankState(), 0, 0, 'cottage'), 1, 0, 'workshop'));
    expect(s.cells['0,0'].polluted).toBe(true);
    expect(scoreCell(s, { q: 0, r: 0 }).total).toBe(1 - 2 - 2);
    expect(polluted(put(put(blankState(), 0, 0, 'cottage'), 2, 0, 'workshop')).cells['0,0'].polluted).toBe(false);
    s = polluted(put(put(blankState(), 0, 0, 'cottage'), 2, 0, 'workshop', 2));
    expect(s.cells['0,0'].polluted).toBe(true);
  });
  it('a garden clears the cells touching it, but a lone garden by a workshop is smoky', () => {
    let s = polluted(put(put(put(blankState(), 0, 0, 'cottage'), 1, 0, 'workshop'), 0, 1, 'garden'));
    expect(s.cells['0,0'].polluted).toBe(false);
    s = polluted(put(put(blankState(), 0, 0, 'garden'), 1, 0, 'workshop'));
    expect(scoreCell(s, { q: 0, r: 0 }).total).toBe(2 - 2);
    s = polluted(put(put(put(blankState(), 0, 0, 'farm'), 1, 0, 'workshop'), -1, 0, 'garden'));
    expect(s.cells['0,0'].polluted).toBe(false);
  });
  it('is recomputed by place() and does not mutate', () => {
    const s = withHand(put(put(blankState(), 0, 0, 'cottage'), 1, 0, 'farm'), 'workshop');
    const copy = structuredClone(s);
    const r = place(s, 0, { q: 0, r: 1 });
    expect(s).toEqual(copy);
    expect(r.state.cells['0,0'].polluted).toBe(true);
    expect(r.state.cells['1,0'].polluted).toBe(true);
  });
});

describe('requests', () => {
  it('turn 5 adds a request with friendly text, due 7 turns later', () => {
    const s = withHand({ ...put(blankState(), 0, 0, 'cottage'), turn: 4 }, 'cottage');
    const { state, events } = place(s, 0, { q: 2, r: 0 });
    expect(state.requests).toHaveLength(1);
    const r = state.requests[0];
    expect(r.dueTurn).toBe(12);
    expect(r.text).toMatch(/^(I'd love an? \w+ within 2 steps of home|Please, no workshop within 2 steps of home)$/);
    expect(['0,0', '2,0']).toContain(`${r.at.q},${r.at.r}`);
    expect(events.find((e) => e.type === 'requestNew')).toMatchObject({ request: r });
    expect(place(withHand({ ...s, turn: 5 }, 'cottage'), 0, { q: 2, r: 0 }).state.requests).toHaveLength(0);
  });
  it('never more than 3 open', () => {
    const open = [req({ id: 1 }), req({ id: 2 }), req({ id: 3 })];
    const s = withHand({ ...put(blankState(), 0, 0, 'cottage'), turn: 4, requests: open }, 'cottage');
    expect(place(s, 0, { q: 2, r: 0 }).state.requests).toHaveLength(3);
  });
  it('a near request completes the moment it is met: +5 bonus, +3 coins', () => {
    const s = withHand({ ...put(blankState(), 0, 0, 'cottage'), turn: 6, requests: [req({})] }, 'garden');
    const p = previewPlacement(s, 0, { q: 1, r: 1 })!;
    expect(p.requestsDone).toEqual([1]);
    const { state, events } = place(s, 0, { q: 1, r: 1 });
    expect(state.requestBonus).toBe(5);
    expect(state.coins).toBe(3);
    expect(state.requests).toEqual([]);
    expect(state.stats.requestsDone).toBe(1);
    expect(types(events)).toEqual(expect.arrayContaining(['requestDone', 'coins']));
    expect(state.score).toBe(scoreCell(state, { q: 0, r: 0 }).total + scoreCell(state, { q: 1, r: 1 }).total + 5);
  });
  it('an unmet request fails on its due turn: -4 bonus and the home drops a level', () => {
    const s = withHand({ ...put(blankState(), 0, 0, 'cottage', 2), turn: 6, requests: [req({ dueTurn: 7 })] }, 'cottage');
    const { state, events } = place(s, 0, { q: 2, r: -2 });
    expect(state.requestBonus).toBe(-4);
    expect(lvl(state, 0, 0)).toBe(1);
    expect(state.requests).toEqual([]);
    expect(state.stats.requestsFailed).toBe(1);
    expect(events).toContainEqual({ type: 'shrank', at: { q: 0, r: 0 }, kind: 'cottage', level: 1 });
    // a level 1 home just stays level 1
    expect(lvl(place(withHand({ ...s, cells: put(s, 0, 0, 'cottage').cells }, 'cottage'), 0, { q: 2, r: -2 }).state, 0, 0)).toBe(1);
  });
  it('an avoid request holds until due, then pays; breaking it fails', () => {
    const base = { ...put(blankState(), 0, 0, 'cottage'), turn: 6, requests: [req({ want: 'avoid', kind: 'workshop', dueTurn: 7 })] };
    const ok = place(withHand(base, 'cottage'), 0, { q: 2, r: -2 }).state;
    expect([ok.requestBonus, ok.coins]).toEqual([5, 3]);
    const bad = place(withHand(base, 'workshop'), 0, { q: 1, r: 1 }).state;
    expect(bad.requestBonus).toBe(-4);
    const early = place(withHand({ ...base, requests: [req({ want: 'avoid', kind: 'workshop', dueTurn: 11 })] }, 'cottage'), 0, { q: 2, r: -2 }).state;
    expect(early.requests).toHaveLength(1);
  });
  it('a request whose home is gone is dropped without a penalty', () => {
    const s = withHand({ ...blankState(), turn: 6, requests: [req({})] }, 'cottage');
    const r = place(s, 0, { q: 2, r: -2 }).state;
    expect(r.requests).toEqual([]);
    expect(r.requestBonus).toBe(0);
  });
});

describe('coins and land', () => {
  it('earns 1 coin per market level each turn', () => {
    const s = withHand(put(put(blankState(), 0, 0, 'market', 2), 1, 1, 'market'), 'cottage');
    const { state, events } = place(s, 0, { q: -2, r: 2 });
    expect(state.coins).toBe(3);
    expect(events).toContainEqual({ type: 'coins', amount: 3 });
  });
  it('the island starts open except 6 to 10 wild beach cells at the shore', () => {
    for (const seed of [7, 8, 9, 10, 11]) {
      const s = newGame(seed);
      const locked = Object.values(s.cells).filter((c) => c.locked);
      expect(locked.length).toBeGreaterThanOrEqual(6);
      expect(locked.length).toBeLessThanOrEqual(10);
      for (const c of locked) expect(distance({ q: 0, r: 0 }, c)).toBe(5);
      for (const c of Object.values(s.cells)) expect(c.polluted || c.floodWarning).toBe(false);
      expect(canPlace(s, locked[0])).toBe(false);
    }
  });
  it('buyLand costs 4 + 2 per bought, uses no turn, and needs an open neighbour and coins', () => {
    let s = { ...newGame(7), coins: 20 };
    // ring4 here = the first locked ring (distance 5), next to open land.
    const ring4 = Object.values(s.cells).filter(
      (c) =>
        c.locked &&
        distance({ q: 0, r: 0 }, c) === 5 &&
        (c.terrain === 'grass' || c.terrain === 'sand') &&
        Object.values(s.cells).some((n) => !n.locked && distance(n, c) === 1),
    );
    const open = Object.values(s.cells).find((c) => !c.locked && c.terrain === 'grass')!;
    expect(canBuy(s, open)).toBe(false);
    expect(() => buyLand(s, open)).toThrow();
    expect(canBuy({ ...s, coins: 3 }, ring4[0])).toBe(false);
    expect(landCost(s)).toBe(4);
    const copy = structuredClone(s);
    const r = buyLand(s, ring4[0]);
    expect(s).toEqual(copy);
    expect(r.events).toEqual([{ type: 'landBought', at: { q: ring4[0].q, r: ring4[0].r }, cost: 4 }]);
    s = r.state;
    expect([s.coins, s.landBought, s.turn, landCost(s)]).toEqual([16, 1, 0, 6]);
    expect(canPlace(s, ring4[0])).toBe(true);
    expect(() => buyLand(s, ring4[0])).toThrow();
    const next = Object.values(s.cells).find((c) => c.locked && canBuy(s, c))!;
    expect(next).toBeDefined();
  });
  it('land never becomes free', () => {
    let s = { ...blankState(), landBought: 5 };
    expect(landCost(s)).toBe(14);
    for (const c of Object.values(s.cells)) s = put(s, c.q, c.r, 'cottage');
    expect(landCost(s)).toBe(14);
  });
  it('every island opens with room for a whole run (>= 63 buildable cells) over 200 seeds', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const open = Object.values(newGame(seed).cells).filter(
        (c) => !c.locked && (c.terrain === 'grass' || c.terrain === 'sand'),
      ).length;
      expect(open, `seed ${seed}`).toBeGreaterThanOrEqual(63);
    }
  });
  it('a lighthouse can only go on sand', () => {
    let s = withHand(blankState(), 'lighthouse');
    expect(canPlace(s, { q: 0, r: 0 })).toBe(true);
    expect(canPlace(s, { q: 0, r: 0 }, 'lighthouse')).toBe(false);
    expect(() => place(s, 0, { q: 0, r: 0 })).toThrow();
    expect(previewPlacement(s, 0, { q: 0, r: 0 })).toBeNull();
    s = terrain(s, 0, 0, 'sand');
    expect(place(s, 0, { q: 0, r: 0 }).state.cells['0,0'].building?.kind).toBe('lighthouse');
  });
});

describe('floods (monsoon)', () => {
  const monsoon = (s: GameState, turn: number): GameState => ({ ...terrain(s, 2, 0, 'sand'), seasonIndex: 2, turn });
  it('warns the turn before, then floods on turn 5: shrink or wash away', () => {
    let s = withHand(monsoon(put(blankState(), 2, 0, 'cottage', 2), 33), 'cottage');
    const warn = place(s, 0, { q: -2, r: 0 });
    expect(warn.events).toContainEqual({ type: 'floodWarning', cells: [{ q: 2, r: 0 }] });
    expect(warn.state.cells['2,0'].floodWarning).toBe(true);
    const flood = place(withHand(warn.state, 'cottage'), 0, { q: 0, r: -2 });
    expect(flood.events).toContainEqual({ type: 'flood', hits: [{ at: { q: 2, r: 0 }, washedAway: false, protected: false }] });
    expect(flood.events).toContainEqual({ type: 'shrank', at: { q: 2, r: 0 }, kind: 'cottage', level: 1 });
    expect(flood.state.cells['2,0'].floodWarning).toBe(false);
    expect(flood.state.stats.floods).toBe(1);
    // level 1 is washed away
    s = withHand(monsoon(put(blankState(), 2, 0, 'cottage'), 33), 'cottage');
    const wash = place(withHand(place(s, 0, { q: -2, r: 0 }).state, 'cottage'), 0, { q: 0, r: -2 });
    expect(wash.state.cells['2,0'].building).toBeNull();
    expect(wash.state.stats.washedAway).toBe(1);
    expect(wash.events.find((e) => e.type === 'flood')).toMatchObject({ hits: [{ washedAway: true }] });
  });
  it('a lighthouse within 2 protects, and flood turns exist only in monsoon', () => {
    const s = withHand(monsoon(put(put(blankState(), 2, 0, 'cottage'), 1, 0, 'lighthouse'), 33), 'cottage');
    const flood = place(withHand(place(s, 0, { q: -2, r: 0 }).state, 'cottage'), 0, { q: 0, r: -2 });
    expect(flood.state.cells['2,0'].building?.level).toBe(1);
    expect(flood.events.find((e) => e.type === 'flood')).toMatchObject({ hits: [{ protected: true, washedAway: false }] });
    const spring = place(withHand({ ...s, seasonIndex: 1, turn: 20 }, 'cottage'), 0, { q: -2, r: 0 });
    expect(types(spring.events)).not.toContain('floodWarning');
  });
  it('the flooded turn keeps the score consistent with the deltas', () => {
    const s = withHand(monsoon(put(blankState(), 2, 0, 'cottage', 2), 34), 'cottage');
    const warned = { ...s, score: totalScore(s), cells: { ...s.cells, '2,0': { ...s.cells['2,0'], floodWarning: true } } };
    const r = place(warned, 0, { q: -2, r: 0 });
    const deltas = r.events.filter((e) => e.type === 'scoreDelta') as { delta: number }[];
    expect(deltas.reduce((a, d) => a + d.delta, 0)).toBe(r.state.score - warned.score);
  });
});

describe('undo and run setup', () => {
  it('spendUndo gives back the previous state with one undo spent', () => {
    const prev = newGame(3);
    const cur = place(prev, 0, Object.values(prev.cells).find((c) => canPlace(prev, c))!).state;
    const undone = spendUndo(prev, cur);
    expect(undone).toEqual({ ...prev, undos: 0 });
    expect(() => spendUndo(prev, { ...cur, undos: 0 })).toThrow();
    expect(() => spendUndo(prev, { ...cur, seasonIndex: 1 })).toThrow();
  });
  it('each season starts with 1 undo', () => {
    let s: GameState = { ...newGame(2), seasonTargets: [0, 0, 0, 0], undos: 0 };
    while (s.phase === 'placing') {
      let c = Object.values(s.cells).find((x) => canPlace(s, x));
      if (!c) c = Object.values(s.cells).find((x) => canBuy(s, x));
      if (c && !canPlace(s, c)) s = buyLand(s, c).state;
      else s = place(s, 0, c!).state;
    }
    expect(choosePolicy(s, s.policyOffer[0]).state.undos).toBe(1);
  });
  it('unlocked kinds join the deck; daily ignores them', () => {
    const seen = (init: GameState): Set<string> => {
      const kinds = new Set<string>();
      let s: GameState = { ...init, rerolls: 1000, turn: 40, bag: [] };
      for (let i = 0; i < 300; i++) {
        s = reroll(s).state;
        s.hand.forEach((c) => kinds.add(c.kind));
      }
      return kinds;
    };
    expect(seen(newGame(5))).toEqual(new Set(['cottage', 'garden', 'market', 'farm', 'workshop']));
    expect(seen(newGame(5, { unlocked: ['school', 'lighthouse'] }))).toEqual(
      new Set(['cottage', 'garden', 'market', 'farm', 'workshop', 'school', 'lighthouse']),
    );
    expect(newGame(5, { daily: true, unlocked: ['school'] }).unlocked).toEqual([]);
    expect(newGame(5, { daily: true, unlocked: ['school'] }).daily).toBe(true);
    expect(seen(newGame(5, { daily: true, unlocked: ['school'] })).has('school')).toBe(false);
  });
});

describe('achievements', () => {
  const done = (over: Partial<GameState>): GameState => ({ ...blankState(), phase: 'won', ...over });
  it('has unique ids and one unlock per unlockable kind', () => {
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(ACHIEVEMENTS.length);
    expect(ACHIEVEMENTS.flatMap((a) => (a.unlocks ? [a.unlocks] : [])).sort()).toEqual([...UNLOCKABLE_KINDS].sort());
  });
  it('is empty while the run is going', () => {
    expect(earnedAchievements({ ...blankState(), score: 999 })).toEqual([]);
  });
  it('judges a finished run', () => {
    expect(earnedAchievements(done({}))).toEqual(['first-win', 'no-workshop']);
    expect(earnedAchievements(done({ phase: 'lost', score: 260, landBought: 6 }))).toEqual(['score-250', 'land-6', 'score-150']);
    let s = done({ daily: true, score: 250, landBought: 6 });
    s = { ...s, stats: { ...s.stats, requestsDone: 5, longestChain: 4 } };
    s = put(put(put(put(s, 0, 0, 'cottage', 3), 1, 0, 'cottage', 3), -1, 0, 'cottage', 3), 0, 1, 'workshop');
    expect(earnedAchievements(s).sort()).toEqual(
      ['chain-3', 'chain-4', 'daily-win', 'first-win', 'five-requests', 'land-6', 'score-150', 'score-250', 'three-townhouses'].sort(),
    );
  });
});
