import { findBridgeBetween } from './archipelago';
import { buildingName } from './data';
import { districtSpots } from './districts';
import {
  canExtinguish, canPlace, evaluateCondition, gameMode, isIslandConnected, isRiddle, islandIds, neededKinds, newGame,
  nuclearTools, objectiveProgress, place, shipRoutes,
} from './game';
import { growthNeeds } from './growth';
import { distance, key, neighbors } from './hex';
import { getLevel } from './levels';
import { POWER, powerNets, wasteShort } from './power';
import { SMOKE_RADIUS, maglevsAt } from './scoring';
import { canBuildBridge, maglevCost, maglevError, wayCost, wayError } from './transit';
import type { BuildingKind, GameEvent, GameState, Hex, Way } from './types';

/** A good next step, for the Hint button and for the bot that proves every level can be won. */
export type Advice =
  | { type: 'place'; handIndex: number; at: Hex; why: string }
  | { type: 'bridge'; from: Hex; to: Hex; why: string }
  | { type: 'maglev'; from: Hex; to: Hex; why: string }
  | { type: 'way'; at: Hex; way: Way; why: string }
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
    if (c.kind === 'habspire') {
      goal.set('exchange', Math.max(1, goal.get('exchange') ?? 0));
      goal.set('market', Math.max(1, goal.get('market') ?? 0));
      if (c.minLevel! >= 3) goal.set('maglevhub', Math.max(1, goal.get('maglevhub') ?? 0));
    }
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

function maglevAdvice(state: GameState): Advice | null {
  if (!nuclearTools(state)) return null;
  const obj = getLevel(state.levelId!)?.objective ?? [];
  const cells = Object.values(state.cells);
  const built = cells.filter((c) => c.building);
  if (built.length < 2) return null;

  // 1. Connect an unconnected island that already has a building.
  const apart = islandIds(state).filter((id) => !isIslandConnected(state, id));
  const wantLink = apart.length > 0 && (
    obj.some((c) => c.type === 'connectAll' || c.type === 'connectN' || c.type === 'maglevs') ||
    !cells.some((c) => isIslandConnected(state, c.islandId ?? 0) && canPlace(state, c))
  );
  if (wantLink) {
    let best: { from: Hex; to: Hex; cost: number; score: number } | null = null;
    for (const a of built.filter((c) => isIslandConnected(state, c.islandId ?? 0))) {
      for (const b of built.filter((c) => !isIslandConnected(state, c.islandId ?? 0))) {
        if (maglevError(state, a, b) !== null) continue;
        const cost = maglevCost(state, a, b);
        const hubBonus = (a.building!.kind === 'maglevhub' ? 10 : 0) + (b.building!.kind === 'maglevhub' ? 10 : 0);
        const score = hubBonus - cost;
        if (!best || score > best.score) best = { from: { q: a.q, r: a.r }, to: { q: b.q, r: b.r }, cost, score };
      }
    }
    if (best) return { type: 'maglev', from: best.from, to: best.to, why: 'Run a maglev to link this island.' };
  }

  // 2. Grow a Hab Tower into a Hab Spire when the level asks for one.
  const spireCond = obj.find((c) => c.type === 'buildCount' && c.kind === 'habspire' && (c.minLevel ?? 1) >= 3);
  if (spireCond && !evaluateCondition(state, spireCond).done) {
    const tower = built.find((c) => c.building!.kind === 'habspire' && c.building!.level === 2 && maglevsAt(state, c) === 0);
    if (tower) {
      let best: { to: Hex; cost: number } | null = null;
      for (const other of built) {
        if (other === tower || maglevError(state, tower, other) !== null) continue;
        const cost = maglevCost(state, tower, other);
        if (!best || cost < best.cost) best = { to: { q: other.q, r: other.r }, cost };
      }
      if (best) return { type: 'maglev', from: { q: tower.q, r: tower.r }, to: best.to, why: 'Run a maglev to the Hab Tower to grow a Hab Spire.' };
    }
  }

  // 3. Satisfy a maglevs objective once islands are already linked (or on a single island).
  const magCond = obj.find((c) => c.type === 'maglevs');
  if (magCond && !evaluateCondition(state, magCond).done) {
    // Wait until a far island exists or we'd prefer connecting an unconnected island first.
    const canWaitForIsland = apart.length > 0 && built.every((c) => isIslandConnected(state, c.islandId ?? 0)) && state.turn < state.turnsPerSeason * 2 - 4;
    if (!canWaitForIsland) {
      let best: { from: Hex; to: Hex; cost: number } | null = null;
      for (let i = 0; i < built.length; i++) {
        for (let j = i + 1; j < built.length; j++) {
          const a = built[i];
          const b = built[j];
          if (maglevError(state, a, b) !== null) continue;
          const cost = maglevCost(state, a, b);
          if (!best || cost < best.cost) best = { from: { q: a.q, r: a.r }, to: { q: b.q, r: b.r }, cost };
        }
      }
      if (best) return { type: 'maglev', from: best.from, to: best.to, why: 'Run a maglev between these buildings.' };
    }
  }
  return null;
}

function wayAdvice(state: GameState): Advice | null {
  if (!nuclearTools(state)) return null;
  const obj = getLevel(state.levelId!)?.objective ?? [];
  const wayCond = obj.find((c) => c.type === 'ways' && !evaluateCondition(state, c).done);
  if (!wayCond || wayCond.type !== 'ways') return null;
  // Don't spend down the last coins while an island still needs a bridge or maglev.
  const apart = islandIds(state).some((id) => !isIslandConnected(state, id));
  const needLink = apart && obj.some((c) => c.type === 'connectAll' || c.type === 'connectN' || c.type === 'maglevs' || c.type === 'minBridges');
  const reserve = needLink && state.turn < state.turnsPerSeason * 2 - 4 ? 10 : 0;
  if (state.coins < wayCost(state) + reserve) return null;

  const way = wayCond.way;
  const spots = Object.values(state.cells).filter((c) => wayError(state, c, way) === null);
  if (spots.length === 0) return null;
  const score = (h: Hex): number => {
    let v = 0;
    for (const n of neighbors(h)) {
      const nc = state.cells[key(n)];
      if (!nc) continue;
      if (nc.way === way) v += 3;
      if (way === 'road' && (nc.building?.kind === 'market' || nc.building?.kind === 'exchange')) v += 5;
      if (way === 'rail' && nc.building?.kind === 'railstation') v += 6;
    }
    return v - distance({ q: 0, r: 0 }, h) * 0.05;
  };
  const best = spots.sort((a, b) => score(b) - score(a))[0];
  return { type: 'way', at: { q: best.q, r: best.r }, way, why: `Lay a ${way === 'road' ? 'road' : 'railway'} here.` };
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
  const maglev = arcade ? maglevAdvice(state) : null;
  if (maglev) return maglev;
  const way = arcade ? wayAdvice(state) : null;
  if (way) return way;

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
  const nuclear = nuclearTools(state);
  const nets = nuclear ? powerNets(state) : [];
  const shortPower = nets.some((n) => n.short);
  const wantPower = obj.some((c) => c.type === 'poweredAtEnd');
  const wantNoLeak = obj.some((c) => c.type === 'noLeak');
  const leakRisk = nuclear && wasteShort(state);
  const urgentLeak = leakRisk && state.leakIn !== undefined && state.leakIn <= 3;
  const wantSpire3 = obj.some((c) => c.type === 'buildCount' && c.kind === 'habspire' && (c.minLevel ?? 1) >= 3 && !evaluateCondition(state, c).done);
  const wantMaglev = obj.some((c) => (c.type === 'maglevs' || c.type === 'connectAll' || c.type === 'connectN') && !evaluateCondition(state, c).done);
  const totalTurns = state.turnsPerSeason * (lvl?.seasonTargets.length ?? 2);
  const lateGame = totalTurns - state.turn <= 4;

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
      if (nuclear) {
        const island = c.islandId ?? 0;
        const connected = isIslandConnected(state, island);
        const islandHasBuilding = Object.values(state.cells).some((x) => (x.islandId ?? 0) === island && x.building);
        if (card.kind === 'maglevhub' && wantMaglev && !connected && !islandHasBuilding) value += 220;
        if (card.kind === 'maglevhub' && wantSpire3 && !Object.values(state.cells).some((x) => x.building?.kind === 'maglevhub')) value += 25;
        if ((card.kind === 'caskyard' || card.kind === 'vault') && leakRisk) value += urgentLeak ? 400 : wantNoLeak ? 240 : 120;
        if (card.kind === 'reactor' && wantNoLeak && leakRisk && !state.hand.some((h) => h.kind === 'caskyard' || h.kind === 'vault')) value -= urgentLeak ? 300 : 120;
        const p = POWER[card.kind];
        if (p?.makes && (shortPower || (wantPower && lateGame))) {
          const net = nets.find((n) => n.islands.includes(island));
          if (net?.short) value += 180 + (net.used - net.made) * 15;
          else if (wantPower && shortPower) value += 40;
        }
        if (p?.uses && wantPower && shortPower && !wanted.has(card.kind) && lateGame) value -= 60;
        if (card.kind === 'habspire' && wantSpire3) value += 35;
        if ((card.kind === 'exchange' || card.kind === 'market') && wantSpire3) {
          const nearHab1 = Object.values(state.cells).some((x) => x.building?.kind === 'habspire' && x.building.level === 1 && distance(x, c) <= 2);
          if (nearHab1) value += 60;
        }
      }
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
