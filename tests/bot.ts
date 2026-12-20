import {
  BLESSING_COST, arcadeStars, buildBridge, buyBlessing, buyLand, canBuildBridge, canBuy, canBuyBlessing, canExtinguish, canPlace, choosePolicy,
  choosePower, distance, extinguish, findBridgeBetween, getLevel, islandIds, isIslandConnected, newGame, objectiveProgress,
  place, powerKinds, powerError, previewPlacement, reroll, shipRoutes, usePower,
} from '../src/core';
import type { BuildingKind, GameState, PolicyId, PowerArgs, PowerId, UnlockableKind } from '../src/core';

export interface BotResult {
  state: GameState;
  seasonsCleared: number;
  /** Score at the end of each season played. */
  seasonScores: number[];
}

/** Policies that add score; the bot takes the first of these on offer (the 12 later ones mostly guard against hazards). */
const SCORING_POLICIES: PolicyId[] = ['green-charter', 'row-houses', 'guild-hall', 'harvest-fair', 'coastal-trade', 'timber-rights', 'market-day', 'green-thumb'];

const buyable = (s: GameState) =>
  Object.values(s.cells)
    .filter((c) => canBuy(s, c))
    .sort((a, b) => distance({ q: 0, r: 0 }, a) - distance({ q: 0, r: 0 }, b))[0];

/** Blessing picks in order of preference; the last three are rarely worth a slot for a bot. */
const POWER_ORDER: PowerId[] = ['wild-plot', 'blasting', 'axe', 'drain', 'rain-charm', 'remodel', 'move'];

/** The best-scoring way to use a held wild-plot/axe/blasting/drain (all cost no turn), or a rain charm when fire or flood is near. */
function bestPower(state: GameState): { id: PowerId; args: PowerArgs } | null {
  let best: { id: PowerId; args: PowerArgs; delta: number } | null = null;
  const consider = (id: PowerId, args: PowerArgs): void => {
    if (powerError(state, id, args)) return;
    const delta = usePower(state, id, args).state.score - state.score;
    if (delta > 0 && (!best || delta > best.delta)) best = { id, args, delta };
  };
  for (const id of state.powers) {
    if (id === 'rain-charm') {
      if (state.seasonIndex === 2 || Object.values(state.cells).some((c) => c.burning !== undefined)) return { id, args: {} };
      continue;
    }
    if (id !== 'wild-plot' && id !== 'axe' && id !== 'blasting' && id !== 'drain') continue;
    for (const c of Object.values(state.cells)) {
      const at = { q: c.q, r: c.r };
      if (id === 'wild-plot') for (const kind of powerKinds(state)) consider(id, { at, kind });
      else consider(id, { at });
    }
  }
  return best;
}

/** Buys a Blessing when coins allow, takes the preferred power and uses any that scores. */
function useBlessings(state: GameState): GameState {
  for (;;) {
    if (state.powerOffer.length > 0) state = choosePower(state, POWER_ORDER.find((id) => state.powerOffer.includes(id)) ?? state.powerOffer[0]).state;
    else if (canBuyBlessing(state) && state.coins >= BLESSING_COST + 3) state = buyBlessing(state).state;
    else {
      const move = bestPower(state);
      if (!move) return state;
      state = usePower(state, move.id, move.args).state;
    }
  }
}

/**
 * Greedy bot: every turn plays the card and hex with the best preview delta. Never rerolls or undoes,
 * takes the first scoring policy offered. It buys land only when the open island is full (otherwise it could not
 * finish 60 turns), or, with `buyAtWill`, whenever it can afford it. Unless `powers: false`, it also takes Blessings (see useBlessings).
 */
export function playBot(seed: number, opts: { buyAtWill?: boolean; targets?: number[]; unlocked?: UnlockableKind[]; powers?: boolean } = {}): BotResult {
  let state = newGame(seed, { unlocked: opts.unlocked });
  if (opts.targets) state = { ...state, seasonTargets: opts.targets };
  let cleared = 0;
  const seasonScores: number[] = [];
  while (state.phase === 'placing' || state.phase === 'choosingPolicy') {
    if (state.phase === 'choosingPolicy') {
      cleared++;
      state = choosePolicy(state, state.policyOffer.find((id) => SCORING_POLICIES.includes(id)) ?? state.policyOffer[0]).state;
      continue;
    }
    // Puts out burning buildings (closest to collapse first) while the coins last.
    for (;;) {
      const burning = Object.values(state.cells)
        .filter((c) => c.building && c.burning !== undefined && canExtinguish(state, c))
        .sort((a, b) => b.burning! - a.burning!)[0];
      if (!burning) break;
      state = extinguish(state, burning).state;
    }
    if (opts.powers !== false) state = useBlessings(state);
    for (let c = opts.buyAtWill ? buyable(state) : undefined; c; c = buyable(state)) state = buyLand(state, c).state;
    let best: { i: number; q: number; r: number; delta: number } | null = null;
    const seen = new Set<string>();
    state.hand.forEach((card, i) => {
      if (seen.has(card.kind)) return;
      seen.add(card.kind);
      for (const c of Object.values(state.cells)) {
        if (!canPlace(state, c, card.kind)) continue;
        const p = previewPlacement(state, i, c);
        if (p && (!best || p.delta > best.delta)) best = { i, q: c.q, r: c.r, delta: p.delta };
      }
    });
    const b = best as { i: number; q: number; r: number } | null;
    if (!b) {
      const c = buyable(state);
      if (!c) throw new Error('bot found no move');
      state = buyLand(state, c).state;
      continue;
    }
    state = place(state, b.i, { q: b.q, r: b.r }).state;
    if (state.turn % state.turnsPerSeason === 0) seasonScores.push(state.score);
  }
  if (state.phase === 'won') cleared++;
  return { state, seasonsCleared: cleared, seasonScores };
}

export interface ArcadeBotResult {
  state: GameState;
  won: boolean;
  stars: 0 | 1 | 2 | 3;
  score: number;
  objectivesDone: boolean;
}

/** Objective-aware greedy bot for Arcade levels: bridges eagerly when needed, prefers cards/hexes that advance objectives. */
export function playArcadeBot(levelId: number, seed: number): ArcadeBotResult {
  const lvl = getLevel(levelId);
  if (!lvl) throw new Error(`Unknown level ${levelId}`);
  let state = newGame(seed, { mode: 'arcade', levelId });

  const needsBridge = lvl.objective.some((c) => c.type === 'connectAll' || c.type === 'connectN' || c.type === 'minBridges' || c.type === 'kindOnEachIsland');
  const needsShip = lvl.objective.some((c) => c.type === 'shipRoutes' || c.type === 'connectAll');
  const avoidKinds = new Set<BuildingKind>(lvl.objective.flatMap((c) => (c.type === 'noKind' ? [c.kind] : [])));
  const noSmoke = lvl.objective.some((c) => c.type === 'noSmokeOnCottages');
  const allAges = lvl.objective.some((c) => c.type === 'allAges');

  const objectiveScore = (s: GameState): number => {
    let val = 0;
    for (const c of objectiveProgress(s)) {
      if (c.done) val += 1000;
      else val += (Math.min(c.current, c.needed) / Math.max(1, c.needed)) * 500;
    }
    return val;
  };

  const tryBridge = (s: GameState): GameState => {
    const ids = islandIds(s);
    if (ids.length <= 1) return s;
    const connected = ids.filter((id) => isIslandConnected(s, id));
    const disconnected = ids.filter((id) => !isIslandConnected(s, id));
    if (disconnected.length === 0) return s;
    const needMore =
      needsBridge ||
      !Object.values(s.cells).some((c) => isIslandConnected(s, c.islandId ?? 0) && canPlace(s, c));
    if (!needMore) return s;
    let best: { from: { q: number; r: number }; to: { q: number; r: number }; len: number } | null = null;
    for (const a of connected) {
      for (const b of disconnected) {
        const br = findBridgeBetween(s.cells, a, b);
        if (br && canBuildBridge(s, br.from, br.to) && (!best || br.sea.length < best.len)) {
          best = { from: br.from, to: br.to, len: br.sea.length };
        }
      }
    }
    return best ? buildBridge(s, best.from, best.to).state : s;
  };

  const objKinds = (s: GameState): Set<BuildingKind> => {
    const set = new Set<BuildingKind>();
    for (const cond of lvl.objective) {
      if (cond.type === 'buildCount' || cond.type === 'kindOnEachIsland') set.add(cond.kind);
      if (cond.type === 'shipRoutes') set.add('harbor');
      if (cond.type === 'buildCount' && (cond.kind === 'smithy' || cond.kind === 'factory') && (cond.minLevel ?? 1) >= 2) set.add('quarry');
    }
    if (needsShip && lvl.islands.connection !== 'bridge') set.add('harbor');
    if (allAges) {
      const present = new Set(Object.values(s.cells).flatMap((c) => (c.building ? [c.building.kind] : [])));
      // Keep preferring new kinds if not yet built.
      for (const c of s.hand) if (!present.has(c.kind)) set.add(c.kind);
    }
    return set;
  };

  const kindOnEachIsland = lvl.objective.find((c) => c.type === 'kindOnEachIsland');

  while (state.phase === 'placing' || state.phase === 'choosingPolicy') {
    if (state.phase === 'choosingPolicy') {
      state = choosePolicy(state, state.policyOffer.find((id) => SCORING_POLICIES.includes(id)) ?? state.policyOffer[0]).state;
      continue;
    }

    // Put out any burning cell to survive fire objectives.
    for (;;) {
      const burning = Object.values(state.cells)
        .filter((c) => c.burning !== undefined && canExtinguish(state, c))
        .sort((a, b) => (b.building ? 1 : 0) - (a.building ? 1 : 0) || b.burning! - a.burning!)[0];
      if (!burning) break;
      state = extinguish(state, burning).state;
    }

    // Greedily connect islands when coins allow.
    for (;;) {
      const bridged = tryBridge(state);
      if (bridged === state) break;
      state = bridged;
    }

    state = useBlessings(state);

    const wanted = objKinds(state);
    const hasHelpfulCard = state.hand.some((c) => wanted.has(c.kind));
    const objsDone = objectiveProgress(state).every((c) => c.done);
    // Reroll once if we still need a specific objective kind and none is in hand.
    if (!objsDone && wanted.size > 0 && !hasHelpfulCard && state.rerolls > 0) {
      state = reroll(state).state;
      continue;
    }

    const baseObj = objectiveScore(state);
    const curShipCount = shipRoutes(state).length;
    const curConnected = (state.connectedIslands ?? [0]).length;

    let best: { i: number; q: number; r: number; value: number } | null = null;
    const seen = new Set<string>();
    state.hand.forEach((card, i) => {
      if (seen.has(card.kind)) return;
      seen.add(card.kind);
      for (const c of Object.values(state.cells)) {
        if (!canPlace(state, c, card.kind)) continue;
        const after = place(state, i, c).state;
        const scoreDelta = after.score - state.score;
        const objDelta = objectiveScore(after) - baseObj;
        let value = scoreDelta + objDelta * 0.5;
        if (avoidKinds.has(card.kind)) value -= 500;
        if (wanted.has(card.kind) && !objsDone) value += 20;
        if (needsBridge && card.kind === 'market' && curConnected < islandIds(state).length) value += 15;
        if (card.kind === 'harbor' && shipRoutes(after).length > curShipCount) value += 200;
        if (card.kind === 'harbor' && needsShip && lvl.islands.connection !== 'bridge' && !objsDone) {
          const iid = c.islandId ?? 0;
          const islandHasHarbor = Object.values(state.cells).some((x) => (x.islandId ?? 0) === iid && x.building?.kind === 'harbor');
          if (!islandHasHarbor) value += 120;
        }
        if (noSmoke && (card.kind === 'workshop' || card.kind === 'smithy' || card.kind === 'factory')) value -= 25;
        if (noSmoke && card.kind === 'park') value += 25;
        if (kindOnEachIsland && card.kind === kindOnEachIsland.kind) {
          const iid = c.islandId ?? 0;
          const hasAlready = Object.values(state.cells).some((x) => (x.islandId ?? 0) === iid && x.building?.kind === card.kind);
          if (!hasAlready) value += 60;
        }
        if (!best || value > best.value) best = { i, q: c.q, r: c.r, value };
      }
    });

    if (!best) {
      if (state.rerolls > 0) {
        state = reroll(state).state;
        continue;
      }
      throw new Error(`Arcade bot found no move on level ${levelId} seed ${seed}`);
    }
    state = place(state, (best as { i: number; q: number; r: number }).i, {
      q: (best as { i: number; q: number; r: number }).q,
      r: (best as { i: number; q: number; r: number }).r,
    }).state;
  }

  return {
    state,
    won: state.phase === 'won',
    stars: arcadeStars(state),
    score: state.score,
    objectivesDone: objectiveProgress(state).every((c) => c.done),
  };
}
