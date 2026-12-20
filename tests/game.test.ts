import { describe, expect, it } from 'vitest';
import {
  BASE_KINDS, BUILDINGS, POLICIES, SEASON_TARGETS, canPlace, choosePolicy, currentSeason, newGame, place, previewPlacement,
  buyLand, canBuy, reroll, turnInSeason,
} from '../src/core';
import type { GameState, Hex, PolicyId } from '../src/core';

const freeHexes = (s: GameState): Hex[] =>
  Object.values(s.cells).filter((c) => canPlace(s, c)).map((c) => ({ q: c.q, r: c.r }));

/** Buys the first buyable locked cell (free once the open island is full). */
function buyAny(s: GameState): GameState {
  const c = Object.values(s.cells).find((x) => canBuy(s, x))!;
  return buyLand(s, c).state;
}

/** Plays the first card at the first free hex until the phase changes or `turns` placements pass. */
function playTurns(s: GameState, turns: number): { state: GameState; events: ReturnType<typeof place>['events'] } {
  let events: ReturnType<typeof place>['events'] = [];
  for (let i = 0; i < turns && s.phase === 'placing'; i++) {
    if (freeHexes(s).length === 0) s = buyAny(s);
    const r = place(s, 0, freeHexes(s)[0]);
    s = r.state;
    events = r.events;
  }
  return { state: s, events };
}

describe('newGame', () => {
  it('starts in spring with a hand of 4, 2 rerolls', () => {
    const s = newGame(123);
    expect(s.phase).toBe('placing');
    expect(s.hand).toHaveLength(4);
    expect(s.rerolls).toBe(2);
    expect(s.turn).toBe(0);
    expect(s.seasonTargets).toEqual(SEASON_TARGETS);
    expect(currentSeason(s).id).toBe('spring');
    expect(turnInSeason(s)).toBe(1);
  });
  it('is deterministic per seed', () => {
    expect(newGame(5)).toEqual(newGame(5));
    expect(newGame(5).cells).not.toEqual(newGame(6).cells);
  });
  it('draws from a bag that holds every kind in proportion to its weight', () => {
    const s = newGame(9);
    const all = [...s.hand.map((c) => c.kind), ...s.bag];
    for (const k of BASE_KINDS) {
      expect(all.filter((x) => x === k).length).toBe(Math.max(1, Math.round(BUILDINGS[k].weight / 5)));
    }
    expect(all).toHaveLength(16);
  });
  it('every kind comes up within one bag cycle', () => {
    let s = newGame(9);
    const seen = new Set(s.hand.map((c) => c.kind));
    for (let i = 0; i < 12; i++) {
      s = place(s, 0, freeHexes(s)[0]).state;
      seen.add(s.hand[0].kind);
    }
    expect(seen).toEqual(new Set(BASE_KINDS));
  });
  it('never repeats a kind within the hand while another is available', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      let s = { ...newGame(seed), rerolls: 1000 };
      for (let i = 0; i < 14; i++) {
        expect(new Set(s.hand.map((c) => c.kind)).size).toBe(s.hand.length);
        s = i % 3 === 0 ? reroll(s).state : place(s, i % 4, freeHexes(s)[0]).state;
      }
    }
  });
});

describe('place', () => {
  it('places, replaces only the played slot, emits ordered events, never mutates', () => {
    const s = newGame(3);
    const copy = structuredClone(s);
    const h = freeHexes(s)[0];
    const { state, events } = place(s, 1, h);
    expect(s).toEqual(copy);
    expect(state.cells[`${h.q},${h.r}`].building?.kind).toBe(s.hand[1].kind);
    expect(state.turn).toBe(1);
    expect(state.stats.placed).toBe(1);
    expect(events[0]).toEqual({ type: 'placed', at: h, kind: s.hand[1].kind });
    expect(events[events.length - 1].type).toBe('handDrawn');
    expect(state.hand).toHaveLength(4);
    expect(state.hand.map((c) => c.id)).not.toContain(s.hand[1].id);
    for (const i of [0, 2, 3]) expect(state.hand[i]).toEqual(s.hand[i]);
  });
  it('loads an old save without a bag and refills it', () => {
    const old = JSON.parse(JSON.stringify(newGame(3))) as Partial<GameState>;
    delete old.bag;
    const r = place(old as GameState, 0, freeHexes(old as GameState)[0]);
    expect(r.state.hand).toHaveLength(4);
    expect(r.state.bag.length).toBeGreaterThan(0);
  });
  it('throws on illegal moves', () => {
    const s = newGame(3);
    const h = freeHexes(s)[0];
    expect(() => place(s, 5, h)).toThrow();
    expect(() => place(s, 0, { q: 99, r: 99 })).toThrow();
    const forest = Object.values(s.cells).find((c) => c.terrain === 'forest')!;
    expect(() => place(s, 0, forest)).toThrow();
    const placed = place(s, 0, h).state;
    expect(() => place(placed, 0, h)).toThrow();
    expect(canPlace(placed, h)).toBe(false);
    expect(canPlace(s, forest)).toBe(false);
  });
  it('emits scoreDelta for changed cells that matches the score change', () => {
    let s = newGame(11);
    for (let i = 0; i < 8; i++) {
      const before = s.score;
      const r = place(s, 0, freeHexes(s)[i % 5]);
      const deltas = r.events.filter((e) => e.type === 'scoreDelta') as { delta: number }[];
      const chain = r.events.find((e) => e.type === 'chain') as { bonus: number } | undefined;
      const growthBonus = r.state.growthBonus - s.growthBonus + r.state.requestBonus - s.requestBonus;
      expect(deltas.reduce((a, d) => a + d.delta, 0) + growthBonus).toBe(r.state.score - before);
      expect(chain === undefined || chain.bonus > 0).toBe(true);
      s = r.state;
    }
  });
  it('ends the season on turn 15: lost when under target', () => {
    const { state, events } = playTurns({ ...newGame(2), seasonTargets: [9999, 9999, 9999, 9999] }, 15);
    expect(state.phase).toBe('lost');
    expect(events.map((e) => e.type).slice(-2)).toEqual(['seasonEnd', 'gameOver']);
    expect(events.find((e) => e.type === 'handDrawn')).toBeUndefined();
  });
  it('passing season 1 offers 4 distinct policies, then choosePolicy starts summer', () => {
    const { state, events } = playTurns({ ...newGame(2), seasonTargets: [0, 0, 0, 0] }, 15);
    expect(state.phase).toBe('choosingPolicy');
    expect(state.policyOffer).toHaveLength(4);
    expect(new Set(state.policyOffer).size).toBe(4);
    expect(events.at(-1)).toEqual({ type: 'policyOffered', ids: state.policyOffer });
    expect(() => place(state, 0, freeHexes(state)[0])).toThrow();
    const id = state.policyOffer[1];
    const notOffered = (Object.keys(POLICIES) as PolicyId[]).find((p) => !state.policyOffer.includes(p))!;
    expect(() => choosePolicy(state, notOffered)).toThrow();
    const r = choosePolicy(state, id);
    expect(r.state.phase).toBe('placing');
    expect(r.state.policies).toEqual([id]);
    expect(r.state.seasonIndex).toBe(1);
    expect(r.state.policyOffer).toEqual([]);
    expect(r.state.hand).toHaveLength(4);
    expect(r.state.rerolls).toBe(2);
    expect(turnInSeason(r.state)).toBe(1);
    expect(r.events.map((e) => e.type)).toEqual(['policyChosen', 'seasonStart']);
    expect(() => choosePolicy(r.state, id)).toThrow();
  });
  it('already-owned policies are never offered again', () => {
    let s = { ...newGame(4), seasonTargets: [0, 0, 0, 0] };
    const owned: string[] = [];
    for (let season = 0; season < 3; season++) {
      s = playTurns(s, 15).state;
      for (const id of s.policyOffer) expect(owned).not.toContain(id);
      owned.push(s.policyOffer[0]);
      s = choosePolicy(s, s.policyOffer[0]).state;
    }
    s = playTurns(s, 15).state;
    expect(s.phase).toBe('won');
  });
  it('winning the last season ends with won + gameOver', () => {
    let s = { ...newGame(4), seasonTargets: [0, 0, 0, 0] };
    for (let i = 0; i < 3; i++) s = choosePolicy(playTurns(s, 15).state, playTurns(s, 15).state.policyOffer[0]).state;
    const r = playTurns(s, 15);
    expect(r.state.phase).toBe('won');
    expect(r.events.at(-1)).toMatchObject({ type: 'gameOver', won: true });
  });
});

describe('reroll', () => {
  it('replaces the hand, uses a reroll, throws at 0', () => {
    const s = newGame(21);
    const copy = structuredClone(s);
    const r = reroll(s);
    expect(s).toEqual(copy);
    expect(r.state.rerolls).toBe(1);
    expect(r.state.hand.map((c) => c.id)).not.toContain(s.hand[0].id);
    expect(r.state.hand.length + r.state.bag.length).toBe(s.hand.length + s.bag.length);
    expect(r.events).toEqual([{ type: 'handDrawn', hand: r.state.hand }]);
    expect(() => reroll({ ...r.state, rerolls: 0 })).toThrow();
  });
  it('rerolls reset to 2 each season start', () => {
    let s = { ...newGame(5), seasonTargets: [-999, -999, -999, -999] };
    s = reroll(reroll(s).state).state;
    expect(s.rerolls).toBe(0);
    s = playTurns(s, 15).state;
    expect(choosePolicy(s, s.policyOffer[0]).state.rerolls).toBe(2);
  });
});

describe('previewPlacement', () => {
  it('returns null for illegal moves and matches place() exactly', () => {
    let s = newGame(13);
    expect(previewPlacement(s, 0, { q: 99, r: 0 })).toBeNull();
    expect(previewPlacement(s, 7, freeHexes(s)[0])).toBeNull();
    for (let t = 0; t < 9; t++) {
      for (let i = 0; i < s.hand.length; i++) {
        for (const h of freeHexes(s).slice(0, 12)) {
          const p = previewPlacement(s, i, h)!;
          const r = place(s, i, h);
          expect(p.delta).toBe(r.state.score - s.score);
          expect(p.grows.length).toBe(r.events.filter((e) => e.type === 'grew').length);
          expect(p.perCell.length).toBe(r.events.filter((e) => e.type === 'scoreDelta').length);
        }
      }
      s = place(s, 0, freeHexes(s)[(t * 3) % freeHexes(s).length]).state;
    }
  });
  it('does not change the state', () => {
    const s = newGame(13);
    const copy = structuredClone(s);
    previewPlacement(s, 0, freeHexes(s)[0]);
    expect(s).toEqual(copy);
  });
});
