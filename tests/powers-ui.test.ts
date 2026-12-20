import { describe, expect, it } from 'vitest';
import type { GameState, PowerId } from '../src/core';
import { isInstant, kindOptions, needsKind, targetError, validTargets } from '../src/ui/powers-logic';
import { blankState, put, terrain } from './helpers';

const holding = (s: GameState, ...powers: PowerId[]): GameState => ({ ...s, powers });
const at = (q: number, r: number) => ({ q, r });
const keys = (hs: { q: number; r: number }[]) => hs.map((h) => `${h.q},${h.r}`).sort();

describe('power targeting helpers', () => {
  it('axe only accepts forests and explains why otherwise', () => {
    const s = holding(terrain(blankState(), 1, 0, 'forest'), 'axe');
    const mode = { id: 'axe', step: 'target' } as const;
    expect(keys(validTargets(s, mode))).toEqual(['1,0']);
    expect(targetError(s, mode, at(0, 0))).toBe('Not a forest');
    expect(targetError(s, mode, at(1, 0))).toBeNull();
  });

  it('wild-plot takes any empty open cell, including a mountain, but not a built one', () => {
    const s = holding(put(terrain(blankState(), 1, 0, 'mountain'), 0, 0, 'cottage'), 'wild-plot');
    const mode = { id: 'wild-plot', step: 'target' } as const;
    expect(targetError(s, mode, at(1, 0))).toBeNull();
    expect(targetError(s, mode, at(0, 0))).toBe('Cell is not empty');
  });

  it('move picks a building, then an empty cell', () => {
    const s = holding(put(blankState(), 0, 0, 'cottage'), 'move');
    expect(keys(validTargets(s, { id: 'move', step: 'target' }))).toEqual(['0,0']);
    const dest = validTargets(s, { id: 'move', step: 'dest', at: at(0, 0) });
    expect(dest.length).toBeGreaterThan(0);
    expect(keys(dest)).not.toContain('0,0');
    expect(targetError(s, { id: 'move', step: 'dest' }, at(1, 0))).toBe('Pick a building first');
  });

  it('remodel offers other kinds only; kind pickers are for wild-plot and remodel', () => {
    const s = holding(put(blankState(), 0, 0, 'cottage'), 'remodel');
    const opts = kindOptions(s, 'remodel', at(0, 0));
    expect(opts.map((o) => o.kind)).not.toContain('cottage');
    expect(opts.some((o) => o.error === null)).toBe(true);
    expect(needsKind('remodel') && needsKind('wild-plot') && !needsKind('axe')).toBe(true);
    expect(isInstant('rain-charm')).toBe(true);
  });
});
