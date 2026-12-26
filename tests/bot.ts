import {
  BLESSING_COST, arcadeStars, buildBridge, buildMaglev, buyBlessing, buyLand, canBuy, canBuyBlessing, canExtinguish, canPlace, choosePolicy,
  choosePower, distance, extinguish, layWay, newGame, objectiveProgress, place, powerKinds, powerError, previewPlacement, reroll, suggestMove, usePower,
} from '../src/core';
import type { GameState, PolicyId, PowerArgs, PowerId, UnlockableKind } from '../src/core';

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
  /** Score at the end of the first season. */
  firstSeason: number;
}

/** Plays an Arcade level by following the game's own hints (core/advisor.ts), plus Blessings and wild power cards. */
export function playArcadeBot(levelId: number, seed: number, opts: { ignoreTargets?: boolean } = {}): ArcadeBotResult {
  let state = newGame(seed, { mode: 'arcade', levelId });
  if (opts.ignoreTargets) state = { ...state, seasonTargets: state.seasonTargets.map(() => 0) };
  let firstSeason = 0;
  while (state.phase === 'placing' || state.phase === 'choosingPolicy') {
    if (state.phase === 'choosingPolicy') {
      firstSeason = state.score;
      state = choosePolicy(state, state.policyOffer.find((id) => SCORING_POLICIES.includes(id)) ?? state.policyOffer[0]).state;
      continue;
    }
    state = useBlessings(state);
    const move = suggestMove(state);
    if (!move || move.type === 'undo') throw new Error(`No advice on level ${levelId} seed ${seed}`);
    if (move.type === 'place') state = place(state, move.handIndex, move.at).state;
    else if (move.type === 'bridge') state = buildBridge(state, move.from, move.to).state;
    else if (move.type === 'maglev') state = buildMaglev(state, move.from, move.to).state;
    else if (move.type === 'way') state = layWay(state, move.at, move.way).state;
    else if (move.type === 'extinguish') state = extinguish(state, move.at).state;
    else state = reroll(state).state;
  }
  return {
    state,
    won: state.phase === 'won',
    stars: arcadeStars(state),
    score: state.score,
    objectivesDone: objectiveProgress(state).every((c) => c.done),
    firstSeason,
  };
}
