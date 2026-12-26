import { findBridgeBetween } from './archipelago';
import { buildingName } from './data';
import { districtSpots } from './districts';
import {
  canBuildBridge, canExtinguish, canPlace, evaluateCondition, gameMode, isIslandConnected, isRiddle, islandIds, neededKinds, newGame,
  objectiveProgress, place, shipRoutes,
} from './game';
import { growthNeeds } from './growth';
import { key } from './hex';
import { getLevel } from './levels';
import { SMOKE_RADIUS } from './scoring';
import type { BuildingKind, GameEvent, GameState, Hex } from './types';

/** A good next step, for the Hint button and for the bot that proves every level can be won. */
export type Advice =
  | { type: 'place'; handIndex: number; at: Hex; why: string }
  | { type: 'bridge'; from: Hex; to: Hex; why: string }
  | { type: 'extinguish'; at: Hex; why: string }
  | { type: 'reroll'; why: string }
  /** Riddles only: the last move left the stored answer. */
  | { type: 'undo'; why: string };

/** How close the standing buildings are to growing, so the advice builds toward something instead of only for now. */
export function promise(state: GameState, goal: Map<BuildingKind, number> = new Map()): number {
  let sum = 0;
  for (const c of Object.values(state.cells)) {
    if (!c.building) continue;
    const needs = growthNeeds(state, c);
    if (!needs) continue;
    const met = needs.reduce((s, n) => s + Math.min(1, n.have / n.need), 0) / needs.length;
    sum += met * ((goal.get(c.building.kind) ?? 0) > c.building.level ? 14 : 1.5);
  }
  // Districts one building short, more so when the level asks for districts.
  const cond = getLevel(state.levelId ?? 0)?.objective.find((c) => c.type === 'districts');
  const spots = new Set(districtSpots(state).map((d) => d.id)).size;
  return sum + spots * (cond && !evaluateCondition(state, cond).done ? 10 : 1);
}

/** Levels an unfinished objective still asks for, by kind. */
function goalLevels(state: GameState): Map<BuildingKind, number> {
  const goal = new Map<BuildingKind, number>();
  const lvl = state.levelId !== undefined ? getLevel(state.levelId) : undefined;
  for (const c of lvl?.objective ?? []) {
    if (c.type !== 'buildCount' || (c.minLevel ?? 1) < 2 || evaluateCondition(state, c).done) continue;
    goal.set(c.kind, c.minLevel!);
    // A Mill needs a Bazaar, a Guildhouse needs a Bazaar, a Cathedral needs Houses.
    if (c.kind === 'workshop' || c.kind === 'inn') goal.set('market', Math.max(2, goal.get('market') ?? 0));
    if (c.kind === 'chapel' || c.kind === 'market' || c.kind === 'garden') goal.set('cottage', Math.max(2, goal.get('cottage') ?? 0));
  }
  return goal;
}

const objectiveValue = (state: GameState): number =>
  objectiveProgress(state).reduce((s, c) => s + (c.done ? 1000 : (Math.min(c.current, c.needed) / Math.max(1, c.needed)) * 500), 0);

/** Says in a few words why a move is good, from what it would do. */
function reason(before: GameState, after: GameState, events: GameEvent[], kind: BuildingKind): string {
  const was = objectiveProgress(before);
  const step = objectiveProgress(after).find((c, i) => c.current > was[i].current && !was[i].done);
  const grew = events.filter((e) => e.type === 'grew').length;
  if (events.some((e) => e.type === 'district')) return 'This completes a district.';
  if (events.some((e) => e.type === 'stormCalmed')) return 'This calms the storm.';
  if (step) return `This moves your goal forward: ${step.label}.`;
  if (grew > 1) return `This sets off ${grew} growths.`;
  if (grew === 1) return 'This makes a building grow.';
  if (events.some((e) => e.type === 'requestDone')) return "This grants a resident's wish.";
  if (events.some((e) => e.type === 'marvel')) return 'This uses the special hex.';
  const gain = after.score - before.score;
  return gain > 0 ? `A ${buildingName(kind, 1)} scores ${gain} here.` : `A good spot to build toward the next growth.`;
}

function bridgeAdvice(state: GameState): Advice | null {
  const ids = islandIds(state);
  if (ids.length < 2) return null;
  let best: { from: Hex; to: Hex; len: number } | null = null;
  for (const a of ids.filter((id) => isIslandConnected(state, id))) {
    for (const b of ids.filter((id) => !isIslandConnected(state, id))) {
      const br = findBridgeBetween(state.cells, a, b);
      if (br && canBuildBridge(state, br.from, br.to) && (!best || br.sea.length < best.len)) best = { from: br.from, to: br.to, len: br.sea.length };
    }
  }
  if (!best) return null;
  const obj = getLevel(state.levelId!)?.objective ?? [];
  const wanted = obj.some((c) => c.type === 'connectAll' || c.type === 'connectN' || c.type === 'minBridges' || c.type === 'kindOnEachIsland');
  const full = !Object.values(state.cells).some((c) => isIslandConnected(state, c.islandId ?? 0) && canPlace(state, c));
  return wanted || full ? { type: 'bridge', from: best.from, to: best.to, why: 'You can afford a bridge to the next island.' } : null;
}

/** The next step of a riddle's stored answer, or "take the last one back" once the player has left it. */
function riddleAdvice(state: GameState): Advice | null {
  const riddle = getLevel(state.levelId!)!.riddle!;
  let s = newGame(state.seed, { mode: 'arcade', levelId: state.levelId });
  const board = (x: GameState): string => JSON.stringify(Object.values(x.cells).map((c) => c.building && [c.building.kind, c.building.level]));
  for (const [kind, q, r] of riddle.answer) {
    if (s.turn === state.turn) break;
    s = place(s, s.hand.findIndex((c) => c.kind === kind), { q, r }).state;
  }
  if (board(s) !== board(state)) return { type: 'undo', why: 'Take the last building back, then ask again.' };
  const next = riddle.answer[state.turn];
  if (!next) return null;
  const handIndex = state.hand.findIndex((c) => c.kind === next[0]);
  const at = { q: next[1], r: next[2] };
  return { type: 'place', handIndex, at, why: `The old builders put a ${buildingName(next[0], 1)} here.` };
}

/** Looks one move ahead at every card and hex. Knows the Arcade objectives; without them it plays for score. */
export function suggestMove(state: GameState): Advice | null {
  if (state.phase !== 'placing') return null;
  if (isRiddle(state)) return riddleAdvice(state);
  const arcade = gameMode(state) === 'arcade';
  const lvl = arcade ? getLevel(state.levelId!) : undefined;
  const obj = lvl?.objective ?? [];

  const fire = Object.values(state.cells)
    .filter((c) => c.building && c.burning !== undefined && canExtinguish(state, c))
    .sort((a, b) => b.burning! - a.burning!)[0];
  if (fire) return { type: 'extinguish', at: { q: fire.q, r: fire.r }, why: 'Put this fire out before the building is lost.' };
  const bridge = arcade ? bridgeAdvice(state) : null;
  if (bridge) return bridge;

  const wanted = neededKinds(state);
  const allDone = objectiveProgress(state).every((c) => c.done);
  if (!allDone && wanted.size > 0 && state.rerolls > 0 && !state.hand.some((c) => wanted.has(c.kind))) {
    return { type: 'reroll', why: 'No card in hand helps your goal. Swap them.' };
  }

  const goal = goalLevels(state);
  const baseObj = objectiveValue(state);
  const basePromise = promise(state, goal);
  const routes = shipRoutes(state).length;
  const noSmoke = obj.some((c) => c.type === 'noSmokeOnCottages');
  const banned = obj.flatMap((c) => (c.type === 'noKind' ? [c.kind] : []));
  const spread = obj.find((c) => c.type === 'kindOnEachIsland');
  const bridges = obj.some((c) => c.type === 'connectAll' || c.type === 'connectN' || c.type === 'minBridges');
  const apart = islandIds(state).some((id) => !isIslandConnected(state, id));
  const marks = new Set((state.storm?.marks ?? []).map(key));

  let best: { handIndex: number; at: Hex; value: number; why: string } | null = null;
  const seen = new Set<string>();
  state.hand.forEach((card, handIndex) => {
    if (seen.has(card.kind)) return;
    seen.add(card.kind);
    for (const c of Object.values(state.cells)) {
      if (!canPlace(state, c, card.kind)) continue;
      const { state: after, events } = place(state, handIndex, c);
      const has = (kind: BuildingKind): boolean =>
        Object.values(state.cells).some((x) => (x.islandId ?? 0) === (c.islandId ?? 0) && x.building?.kind === kind);
      let value = after.score - state.score + (objectiveValue(after) - baseObj) * 0.5 + promise(after, goal) - basePromise;
      if (banned.includes(card.kind)) value -= 500;
      if (wanted.has(card.kind) && !allDone) value += 20;
      if (bridges && apart && card.kind === 'market') value += 15;
      if (card.kind === 'harbor' && shipRoutes(after).length > routes) value += 200;
      if (card.kind === 'harbor' && wanted.has('harbor') && !has('harbor')) value += 120;
      if (noSmoke) value += SMOKE_RADIUS[card.kind] !== undefined ? -25 : card.kind === 'park' ? 25 : 0;
      if (spread?.type === 'kindOnEachIsland' && card.kind === spread.kind && !has(card.kind)) value += 60;
      if (marks.has(key(c))) value -= 6;
      if (!best || value > best.value) best = { handIndex, at: { q: c.q, r: c.r }, value, why: reason(state, after, events, card.kind) };
    }
  });
  if (best) {
    const { handIndex, at, why } = best as { handIndex: number; at: Hex; why: string };
    return { type: 'place', handIndex, at, why };
  }
  return state.rerolls > 0 ? { type: 'reroll', why: 'Nothing in hand fits. Swap your cards.' } : null;
}
