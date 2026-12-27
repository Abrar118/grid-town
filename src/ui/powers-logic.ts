import type { BuildingKind, GameState, Hex, PowerId } from '../core/types';
import { POWER_SLOTS, gameMode, key, powerError, powerKinds } from '../core';

/** A power being aimed: `target` picks the cell it acts on, `dest` (move only) picks where the building goes. */
export interface PowerMode {
  id: PowerId;
  step: 'target' | 'dest';
  /** Move: the building picked up in the target step. */
  at?: Hex;
  /** True when aiming a free-build power (not required to be held in state.powers). */
  free?: boolean;
}

/** Powers available freely in Free build mode. */
export const FREE_POWER_IDS: readonly PowerId[] = ['axe', 'blasting', 'drain', 'move', 'remodel'];

/** Keys for the power slots (WASD, Q and E move the camera). C also removes links, but only in Free build, which has no power cards. */
export const POWER_KEYS = ['z', 'c'].slice(0, POWER_SLOTS);

/** Powers that need a kind picker once the cell is chosen. */
export const needsKind = (id: PowerId): boolean => id === 'wild-plot' || id === 'remodel';

/** Powers that apply with no target at all. */
export const isInstant = (id: PowerId): boolean => id === 'rain-charm';

export function powerPrompt(mode: PowerMode): string {
  switch (mode.id) {
    case 'wild-plot': return 'Wild Plot: click an open empty hex';
    case 'axe': return 'Axe: click a forest to fell it';
    case 'blasting': return 'Blasting: click a mountain to level it';
    case 'drain': return 'Drain: click a pond to drain it';
    case 'remodel': return 'Remodel: click a building to change';
    case 'move': return mode.step === 'target' ? 'Move: click the building to pick up' : 'Move: click an empty hex to set it down';
    case 'rain-charm': return 'Rain Charm';
  }
}

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
const isKindError = (e: string | null): boolean => !!e && /cannot go here$|^kind not available$/.test(e);

/** Checks powerError, treating the power as held when aiming a free-build power. */
function checkErr(s: GameState, id: PowerId, a: { at?: Hex; kind?: BuildingKind; to?: Hex }, free?: boolean): string | null {
  const effective = free || gameMode(s) === 'free' ? { ...s, powers: [id] } : s;
  return powerError(effective, id, a);
}

/** Why `hex` is not a valid pick for this mode right now, or null when it is. Messages are ready to show. */
export function targetError(s: GameState, mode: PowerMode, hex: Hex): string | null {
  const { id, free } = mode;
  if (id === 'wild-plot' || id === 'remodel') {
    const cur = s.cells[key(hex)]?.building?.kind;
    const errs = powerKinds(s).filter((k) => k !== cur || id === 'wild-plot').map((k) => checkErr(s, id, { at: hex, kind: k }, free));
    if (errs.includes(null)) return null;
    return cap(errs.find((e) => !isKindError(e)) ?? 'no card you can draw fits here');
  }
  if (id === 'move') {
    if (mode.step === 'dest') return mode.at ? msg(checkErr(s, id, { at: mode.at, to: hex }, free)) : 'Pick a building first';
    const cells = Object.values(s.cells);
    const first = checkErr(s, id, { at: hex, to: cells[0] }, free);
    if (first === 'no building to move' || first === 'no open cell there') return cap(first);
    return cells.some((c) => checkErr(s, id, { at: hex, to: c }, free) === null) ? null : 'Nowhere it can move to';
  }
  return msg(checkErr(s, id, { at: hex }, free));
}

function msg(e: string | null): string | null {
  return e === null ? null : cap(e);
}

/** Every hex that is a valid pick right now (for highlighting). */
export function validTargets(s: GameState, mode: PowerMode): Hex[] {
  return Object.values(s.cells)
    .filter((c) => !c.locked && targetError(s, mode, c) === null)
    .map((c) => ({ q: c.q, r: c.r }));
}

/** Kinds the picker offers for wild-plot / remodel on `at`; `error` set when that kind cannot go there. */
export function kindOptions(s: GameState, id: PowerId, at: Hex, free?: boolean): { kind: BuildingKind; error: string | null }[] {
  const cur = s.cells[key(at)]?.building?.kind;
  return powerKinds(s)
    .filter((k) => id !== 'remodel' || k !== cur)
    .map((kind) => ({ kind, error: checkErr(s, id, { at, kind }, free) }));
}
