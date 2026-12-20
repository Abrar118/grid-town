import { newGame } from '../src/core';
import type { BuildingKind, GameState, Level, Terrain } from '../src/core';

/** A blank all-grass radius-2 board for hand-built rule tests. Sea surrounds it. */
export function blankState(opts: { policies?: GameState['policies'] } = {}): GameState {
  const s = newGame(1);
  const cells: GameState['cells'] = {};
  for (let q = -2; q <= 2; q++) {
    for (let r = Math.max(-2, -q - 2); r <= Math.min(2, -q + 2); r++) {
      cells[`${q},${r}`] = { q, r, terrain: 'grass', variety: 0, building: null, locked: false, polluted: false, floodWarning: false };
    }
  }
  return { ...s, cells, radius: 2, policies: opts.policies ?? [], score: 0, growthBonus: 0, requestBonus: 0, requests: [] };
}

export function put(s: GameState, q: number, r: number, kind: BuildingKind, level: Level = 1): GameState {
  const c = s.cells[`${q},${r}`];
  return { ...s, cells: { ...s.cells, [`${q},${r}`]: { ...c, building: { kind, level, placedTurn: 0 } } } };
}

export function terrain(s: GameState, q: number, r: number, t: Terrain): GameState {
  const c = s.cells[`${q},${r}`];
  return { ...s, cells: { ...s.cells, [`${q},${r}`]: { ...c, terrain: t } } };
}
