import { describe, expect, it } from 'vitest';
import {
  CHEST_COINS, DISTRICTS, DISTRICT_COINS, LEVELS, MARVELS, OVERTIME_TURNS, RELICS, RELIC_ORDER, STORM_BONUS, STORM_EVERY, STORM_MISS,
  arcadeStars, blessingStep, bridgeCost, canPlace, districtSpots, getLevel, isSheltered, neededKinds, newGame, place, previewPlacement, scoreCell,
  suggestMove, totalScore, turnsLeft,
} from '../src/core';
import type { BuildingKind, GameState, MarvelId } from '../src/core';
import { blankState, put, terrain } from './helpers';

const hold = (s: GameState, ...kinds: BuildingKind[]): GameState => ({ ...s, hand: kinds.map((kind, i) => ({ id: 900 + i, kind })) });
const marvel = (s: GameState, q: number, r: number, id: MarvelId): GameState => ({ ...s, cells: { ...s.cells, [`${q},${r}`]: { ...s.cells[`${q},${r}`], marvel: id } } });
const anyMove = (s: GameState) => {
  for (let i = 0; i < s.hand.length; i++) {
    const c = Object.values(s.cells).find((x) => canPlace(s, x, s.hand[i].kind));
    if (c) return place(s, i, c);
  }
  throw new Error('no move');
};

describe('districts', () => {
  it('pays once when three matching buildings all touch', () => {
    let s = put(put(blankState(), 0, 0, 'farm'), 1, 0, 'farm');
    s = hold({ ...s, coins: 0 }, 'farm', 'farm', 'farm', 'farm');
    expect(districtSpots(s)).toContainEqual({ id: 'breadbasket', kind: 'farm', at: { q: 0, r: 1 } });
    expect(previewPlacement(s, 0, { q: 0, r: 1 })!.districts).toEqual(['breadbasket']);
    const r = place(s, 0, { q: 0, r: 1 });
    expect(r.events).toContainEqual(expect.objectContaining({ type: 'district', id: 'breadbasket', bonus: 5 }));
    expect(r.state.extraBonus).toBe(5);
    expect(r.state.coins).toBe(DISTRICT_COINS);
    expect(r.state.score).toBe(totalScore(r.state));
    // A second Breadbasket is not a new find.
    const again = place(hold(r.state, 'farm', 'farm', 'farm', 'farm'), 0, { q: 1, r: -1 });
    expect(again.events.some((e) => e.type === 'district')).toBe(false);
  });

  it('does not count three in a row', () => {
    const s = hold(put(put(blankState(), -1, 0, 'farm'), 0, 0, 'farm'), 'farm', 'farm', 'farm', 'farm');
    expect(place(s, 0, { q: 1, r: 0 }).events.some((e) => e.type === 'district')).toBe(false);
  });

  it('has unique ids, names and recipes', () => {
    for (const f of [(d: (typeof DISTRICTS)[number]) => d.id, (d: (typeof DISTRICTS)[number]) => d.name, (d: (typeof DISTRICTS)[number]) => [...d.kinds].sort().join()]) {
      expect(new Set(DISTRICTS.map(f)).size).toBe(DISTRICTS.length);
    }
  });
});

describe('special hexes', () => {
  it('a hot spring doubles the score and stays', () => {
    const s = put(blankState(), 0, 0, 'garden');
    const plain = scoreCell(s, { q: 0, r: 0 }).total;
    const hot = marvel(s, 0, 0, 'spring');
    expect(scoreCell(hot, { q: 0, r: 0 }).total).toBe(plain * 2);
    const r = place(hold(marvel(blankState(), 0, 0, 'spring'), 'garden', 'farm', 'farm', 'farm'), 0, { q: 0, r: 0 });
    expect(r.state.cells['0,0'].marvel).toBe('spring');
  });

  it('treasure, ruins and moonstone are used up by the first building', () => {
    const on = (id: MarvelId, kind: BuildingKind = 'cottage') =>
      place(hold({ ...marvel(blankState(), 0, 0, id), coins: 0 }, kind, 'farm', 'farm', 'farm'), 0, { q: 0, r: 0 }).state;
    expect(on('chest').coins).toBe(CHEST_COINS);
    expect(on('ruins').blessings! + on('ruins').powerOffer.length).toBeGreaterThan(0);
    expect(on('moonstone').cells['0,0'].building!.level).toBe(2);
    for (const id of ['chest', 'ruins', 'moonstone'] as const) expect(on(id).cells['0,0'].marvel).toBeUndefined();
  });

  it('are scattered on open hexes from the seed', () => {
    for (const lvl of LEVELS) {
      const a = newGame(5, { mode: 'arcade', levelId: lvl.id });
      const found = Object.values(a.cells).filter((c) => c.marvel);
      expect(found.map((c) => c.marvel).sort()).toEqual([...(lvl.marvels ?? [])].sort());
      for (const c of found) {
        expect(c.locked).toBe(false);
        expect(MARVELS[c.marvel!]).toBeDefined();
        expect(['grass', 'sand']).toContain(c.terrain);
      }
      expect(newGame(5, { mode: 'arcade', levelId: lvl.id }).cells).toEqual(a.cells);
    }
  });
});

describe('storms', () => {
  const boss = (over: Partial<NonNullable<GameState['storm']>> = {}): GameState => ({
    ...blankState(),
    storm: { id: 'gale', hp: 14, maxHp: 14, strikeIn: STORM_EVERY, strikes: 0, marks: [{ q: 2, r: 0 }], ...over },
  });

  it('is worn down by growth and calmed at zero, for points and coins', () => {
    const s = hold(put({ ...boss({ hp: 1 }), coins: 0 }, 0, 0, 'garden'), 'cottage', 'farm', 'farm', 'farm');
    const r = place(s, 0, { q: 1, r: 0 });
    expect(r.state.storm!.hp).toBe(0);
    expect(r.events).toContainEqual({ type: 'stormCalmed', id: 'gale', bonus: STORM_BONUS });
    expect(r.state.extraBonus).toBe(STORM_BONUS);
    expect(r.state.storm!.marks).toEqual([]);
  });

  it('strikes its marks: small buildings go, sheltered ones stay, empty hexes cost it strength', () => {
    const at = { q: 2, r: 0 };
    const strike = (s: GameState) => place(hold(s, 'farm', 'farm', 'farm', 'farm'), 0, { q: -2, r: 0 });
    const hit = strike(put(boss({ strikeIn: 1 }), 2, 0, 'cottage'));
    expect(hit.state.cells['2,0'].building).toBeNull();
    const safe = put(put(boss({ strikeIn: 1 }), 2, 0, 'cottage'), 1, 0, 'shrine');
    expect(isSheltered(safe, at)).toBe(true);
    expect(strike(safe).state.cells['2,0'].building).not.toBeNull();
    const miss = strike(boss({ strikeIn: 1 }));
    expect(miss.state.storm!.hp).toBe(14 - STORM_MISS);
    expect(miss.state.storm!.marks.length).toBe(1);
    expect(miss.state.storm!.strikeIn).toBe(STORM_EVERY);
  });

  it('frost stops scoring until it thaws, and calming it melts the ice', () => {
    const s = put(boss({ id: 'frost', strikeIn: 1 }), 2, 0, 'garden');
    const r = place(hold(s, 'farm', 'farm', 'farm', 'farm'), 0, { q: -2, r: 0 }).state;
    expect(scoreCell(r, { q: 2, r: 0 }).total).toBe(0);
    const later = { ...r, turn: r.cells['2,0'].frozenUntil! };
    expect(scoreCell(later, { q: 2, r: 0 }).total).toBeGreaterThan(0);
  });

  it('every chapter ends with one', () => {
    for (const lvl of LEVELS) expect(!!lvl.storm).toBe(!!lvl.boss);
  });
});

describe('nobody gets stuck', () => {
  it('a missed goal gives borrowed time once, and costs the third star', () => {
    let s = newGame(2, { mode: 'arcade', levelId: 5 });
    s = { ...s, turn: s.turnsPerSeason - 1, extraBonus: -500 };
    const r = anyMove(s);
    expect(r.state.phase).toBe('placing');
    expect(r.events).toContainEqual({ type: 'overtime', turns: OVERTIME_TURNS });
    expect(turnsLeft(r.state)).toBe(OVERTIME_TURNS);
    // Reaching the goal ends the season at once.
    const saved = anyMove({ ...r.state, extraBonus: 500 });
    expect(saved.state.phase).toBe('choosingPolicy');
    // Missing it again is a loss.
    let t = r.state;
    while (t.phase === 'placing') t = anyMove({ ...t, extraBonus: -500 }).state;
    expect(t.phase).toBe('lost');
    const top = getLevel(5)!.starThresholds[2];
    expect(arcadeStars({ ...saved.state, phase: 'won', score: top })).toBe(2);
    expect(arcadeStars({ ...saved.state, phase: 'won', score: top, overtimeUsed: false })).toBe(3);
  });

  it('deals a card the objective needs after a few draws without one', () => {
    for (let seed = 1; seed <= 30; seed++) {
      let s = newGame(seed, { mode: 'arcade', levelId: 16 }); // needs a Castle
      let without = 0;
      while (s.phase === 'placing' && !Object.values(s.cells).some((c) => c.building?.kind === 'castle')) {
        without = s.hand.some((c) => c.kind === 'castle') ? 0 : without + 1;
        expect(without).toBeLessThanOrEqual(5);
        if (without === 0) break;
        s = anyMove(s).state;
      }
    }
  });

  it('swaps a hand that fits nowhere for free', () => {
    let s = newGame(3, { mode: 'arcade', levelId: 11 });
    s = { ...s, rerolls: 0, hand: s.hand.map((c) => ({ ...c, kind: 'fishinghut' as const })) };
    // Only inland grass is left, where a Fishing Hut can't stand.
    const cells = Object.fromEntries(Object.entries(s.cells).map(([k, c]) => [k, c.terrain === 'sand' ? { ...c, terrain: 'grass' as const } : c]));
    const r = place({ ...s, cells, hand: [{ id: 1, kind: 'cottage' }, ...s.hand.slice(1)] }, 0, Object.values(cells).find((c) => c.terrain === 'grass')!);
    expect(r.state.hand.some((card) => Object.values(r.state.cells).some((c) => canPlace(r.state, c, card.kind)))).toBe(true);
  });

  it('a full town is judged at once instead of hanging', () => {
    let s = blankState();
    for (const c of Object.values(s.cells)) s = c.q === 0 && c.r === 0 ? s : terrain(s, c.q, c.r, 'mountain');
    const r = place(hold({ ...s, coins: 0, rerolls: 0, blessings: 0, powers: [] }, 'cottage', 'cottage', 'cottage', 'cottage'), 0, { q: 0, r: 0 });
    expect(r.state.phase).toBe('lost');
  });

  it('knows what the objective still needs', () => {
    expect([...neededKinds(newGame(1, { mode: 'arcade', levelId: 3 }))]).toEqual(['fishinghut']);
    expect(suggestMove(newGame(1, { mode: 'arcade', levelId: 3 }))).not.toBeNull();
    expect(suggestMove(newGame(1))).not.toBeNull();
  });

  it('suggests nuclear goals: maglev to unconnected island, cask yard for reactor, and power when short', () => {
    // Maglev to unconnected island on level 32
    let s32 = newGame(1, { mode: 'arcade', levelId: 32 });
    const home = Object.values(s32.cells).find((c) => c.islandId === 0 && canPlace(s32, c, 'cottage'))!;
    const far = Object.values(s32.cells).find((c) => c.islandId === 1 && canPlace(s32, c, 'maglevhub'))!;
    s32 = place({ ...s32, coins: 20, hand: [{ id: 1, kind: 'cottage' }, ...s32.hand.slice(1)] }, 0, home).state;
    s32 = place({ ...s32, coins: 20, hand: [{ id: 2, kind: 'maglevhub' }, ...s32.hand.slice(1)] }, 0, far).state;
    expect(suggestMove(s32)?.type).toBe('maglev');

    // Cask Yard when Reactor has no waste storage on level 33
    let s33 = newGame(1, { mode: 'arcade', levelId: 33 });
    const coast = Object.values(s33.cells).find((c) => canPlace(s33, c, 'reactor'))!;
    s33 = place({ ...s33, hand: [{ id: 1, kind: 'reactor' }, ...s33.hand.slice(1)] }, 0, coast).state;
    s33 = { ...s33, hand: [{ id: 2, kind: 'cottage' }, { id: 3, kind: 'caskyard' }, { id: 4, kind: 'garden' }, { id: 5, kind: 'farm' }] };
    const caskTip = suggestMove(s33);
    expect(caskTip?.type).toBe('place');
    if (caskTip?.type === 'place') expect(s33.hand[caskTip.handIndex].kind).toBe('caskyard');

    // More power when short on level 31
    let s31 = newGame(1, { mode: 'arcade', levelId: 31 });
    const spot = Object.values(s31.cells).find((c) => canPlace(s31, c, 'habspire'))!;
    s31 = place({ ...s31, hand: [{ id: 1, kind: 'habspire' }, ...s31.hand.slice(1)] }, 0, spot).state;
    s31 = { ...s31, hand: [{ id: 2, kind: 'cottage' }, { id: 3, kind: 'solar' }, { id: 4, kind: 'garden' }, { id: 5, kind: 'farm' }] };
    const powerTip = suggestMove(s31);
    expect(powerTip?.type).toBe('place');
    if (powerTip?.type === 'place') expect(s31.hand[powerTip.handIndex].kind).toBe('solar');
  });
});

describe('relics', () => {
  const with_ = (levelId: number, ...relics: (keyof typeof RELICS)[]) => newGame(1, { mode: 'arcade', levelId, relics });
  const plain = (levelId: number) => newGame(1, { mode: 'arcade', levelId });

  it('change the start of a level as they say', () => {
    expect(with_(6, 'purse').coins).toBe(plain(6).coins + 4);
    expect(with_(6, 'loaded-die').rerolls).toBe(plain(6).rerolls + 1);
    expect(with_(6, 'compass').undos).toBe(plain(6).undos + 1);
    expect(with_(6, 'rain-bell', 'ruler').powers).toEqual(['rain-charm', 'move']);
    expect(bridgeCost(with_(6, 'ferry-token'), 2)).toBe(6);
    expect(blessingStep(with_(6, 'beacon-shard'))).toBe(60);
    const helped = with_(6, 'helping-hand');
    expect(helped.seasonTargets[1]).toBeLessThan(plain(6).seasonTargets[1]);
  });

  it('are all handed out by chests, two per chapter, and never change a riddle', () => {
    expect([...RELIC_ORDER, 'helping-hand'].sort()).toEqual(Object.keys(RELICS).sort());
    expect(RELIC_ORDER).toHaveLength(14);
    expect(with_(101, 'purse', 'loaded-die')).toEqual(plain(101));
  });
});
