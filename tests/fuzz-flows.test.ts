import { describe, expect, it } from 'vitest';
import {
  BUILDINGS,
  LEVELS,
  POWERS,
  bridgeError,
  buildBridge,
  buyBlessing,
  buyLand,
  canBuy,
  canBuyBlessing,
  canExtinguish,
  canPlace,
  choosePolicy,
  choosePower,
  extinguish,
    gameMode,
  newGame,
  place,
  placeAny,
  powerError,
  reroll,
  spendUndo,
  useFreePower,
  usePower,
} from '../src/core';
import type { BuildingKind, GameState, Hex, NewGameOptions, PowerId } from '../src/core';

/** Tiny seeded PRNG so a failing fuzz run is reproducible. */
function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const mode0 = (s: GameState) => gameMode(s);
const ALL = Object.keys(BUILDINGS) as BuildingKind[];

/** Plays random legal actions (cards, powers, bridges, land, blessings, undo) and returns the first error message, if any. */
function fuzz(opts: NewGameOptions, seed: number, maxSteps: number): string | null {
  const rnd = lcg(seed);
  const pick = <T,>(xs: T[]): T => xs[Math.floor(rnd() * xs.length)];
  let s = newGame(seed, opts);
  if (mode0(s) !== 'endless') s = { ...s, seasonTargets: s.seasonTargets.map(() => 0) };
  s = { ...s, coins: 40 };
  let prev: GameState | null = null;
  let last = 'start';
  try {
    for (let step = 0; step < maxSteps && s.phase !== 'won' && s.phase !== 'lost'; step++) {
      // Every state must survive a save/load round trip unchanged.
      const snapshot = JSON.stringify(s);
      const round = JSON.parse(snapshot) as GameState;
      expect(round).toEqual(s);
      const input = s;
      const cells = Object.values(s.cells);
      const mode = gameMode(s);
      const roll = rnd() < 0.5 ? 0.9 : rnd();
      let next: GameState | null = null;
      if (s.phase === 'choosingPolicy') {
        last = 'policy';
        next = choosePolicy(s, pick(s.policyOffer)).state;
      } else if ((s.powerOffer ?? []).length > 0 && roll < 0.5) {
        last = 'choosePower';
        next = choosePower(s, pick(s.powerOffer)).state;
      } else if (roll < 0.06 && prev && s.undos > 0 && prev.seasonIndex === s.seasonIndex) {
        last = 'undo';
        next = spendUndo(prev, s);
        prev = null;
        s = next;
        continue;
      } else if (roll < 0.1 && canBuyBlessing(s)) {
        last = 'buyBlessing';
        next = buyBlessing(s).state;
      } else if (roll < 0.25 && (s.powers ?? []).length > 0 && mode !== 'free') {
        const id = pick(s.powers!) as PowerId;
        const args: { at?: Hex; to?: Hex; kind?: BuildingKind }[] = [];
        for (const c of cells) {
          const at = { q: c.q, r: c.r };
          args.push({ at }, { at, kind: pick(ALL) });
          args.push({ at, to: { q: c.q + 1, r: c.r } }, { at, to: pick(cells) });
        }
        const ok = args.filter((a) => powerError(s, id, a) === null);
        last = `power ${id}`;
        if (ok.length > 0) next = usePower(s, id, pick(ok)).state;
      } else if (mode === 'free') {
        const roll2 = rnd();
        if (roll2 < 0.15) {
          const id = pick(['axe', 'blasting', 'drain', 'move', 'remodel', 'wild-plot', 'rain-charm'] as PowerId[]);
          const args: { at?: Hex; to?: Hex; kind?: BuildingKind }[] = [];
          for (const c of cells) {
            const at = { q: c.q, r: c.r };
            args.push({ at }, { at, kind: pick(ALL) }, { at, to: pick(cells) });
          }
          const forFree = { ...s, powers: [id] };
          const ok = args.filter((a) => powerError(forFree, id, a) === null);
          last = `freepower ${id}`;
          if (ok.length > 0) next = useFreePower(s, id, pick(ok)).state;
        } else {
          const kind = pick(ALL);
          const open = cells.filter((c) => canPlace(s, c, kind));
          last = `placeAny ${kind}`;
          if (open.length > 0) next = placeAny(s, kind, pick(open)).state;
        }
      } else if (roll < 0.32) {
        const buy = cells.filter((c) => canBuy(s, c));
        last = 'buyLand';
        if (buy.length > 0) next = buyLand(s, pick(buy)).state;
      } else if (roll < 0.36) {
        const fire = cells.filter((c) => canExtinguish(s, c));
        last = 'extinguish';
        if (fire.length > 0) next = extinguish(s, pick(fire)).state;
      } else if (roll < 0.42 && s.rerolls > 0) {
        last = 'reroll';
        next = reroll(s).state;
      } else if (roll < 0.5) {
        const land = cells.filter((c) => c.terrain !== 'water');
        last = 'bridge';
        const pairs: [Hex, Hex][] = [];
        for (let k = 0; k < 300 && land.length > 1; k++) pairs.push([pick(land), pick(land)]);
        const ok = pairs.filter(([a, b]) => bridgeError(s, a, b) === null);
        if (ok.length > 0) next = buildBridge(s, ...pick(ok)).state;
      } else {
        const i = Math.floor(rnd() * s.hand.length);
        const open = s.hand[i] ? cells.filter((c) => canPlace(s, c, s.hand[i].kind)) : [];
        last = `place ${s.hand[i]?.kind}`;
        if (open.length > 0) {
          const cands = Array.from({ length: 6 }, () => pick(open));
          const best = cands.reduce((b, c) => (place(s, i, c).state.score > place(s, i, b).state.score ? c : b));
          const r = place(s, i, rnd() < 0.7 ? best : pick(open));
          if (r.state.phase === 'placing') prev = s;
          next = r.state;
        } else if (s.rerolls > 0) {
          last = 'reroll (stuck)';
          next = reroll(s).state;
        } else if (cells.some((c) => canBuy(s, c))) {
          last = 'buyLand (stuck)';
          next = buyLand(s, pick(cells.filter((c) => canBuy(s, c)))).state;
        } else {
          return null; // genuinely stuck: Endless would end the run, other modes cannot reach this with open land
        }
      }
      // No rule may mutate the state it was given (undo, previews and daily replays rely on it).
      expect(JSON.stringify(input)).toBe(snapshot);
      if (next) {
        s = next;
        expect(s.hand.length === 4 || mode === 'free').toBe(true);
      }
    }
  } catch (e) {
    return `${JSON.stringify(opts)} seed ${seed} after "${last}": ${(e as Error).stack?.split('\n').slice(0, 4).join(' | ')}`;
  }
  return null;
}

describe('random play never throws and always round-trips through JSON', () => {
  const modes: [string, NewGameOptions, number][] = [
    ['classic', { mode: 'classic', unlocked: [...(['harbor', 'castle', 'hospital'] as const)] }, 900],
    ['daily', { mode: 'daily', daily: true }, 900],
    ['endless', { mode: 'endless', unlocked: ['harbor', 'castle'] }, 1500],
    ['free', { mode: 'free' }, 400],
  ];
  for (const [name, opts, steps] of modes) {
    it(name, { timeout: 30000 }, () => {
      const errs: string[] = [];
      for (let seed = 1; seed <= 12; seed++) {
        const e = fuzz(opts, seed, steps);
        if (e) errs.push(e);
      }
      expect(errs).toEqual([]);
    });
  }
  it('arcade levels', { timeout: 30000 }, () => {
    const errs: string[] = [];
    for (const lvl of LEVELS) {
      for (let seed = 1; seed <= 12; seed++) {
        const e = fuzz({ mode: 'arcade', levelId: lvl.id }, seed * 7 + lvl.id, 500);
        if (e) errs.push(e);
      }
    }
    expect(errs).toEqual([]);
  });
  it('knows every power', () => {
    expect(Object.keys(POWERS).length).toBeGreaterThan(0);
  });
});
