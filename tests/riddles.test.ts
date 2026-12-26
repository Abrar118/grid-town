import { describe, expect, it } from 'vitest';
import { RIDDLES, arcadeStars, canPlace, getLevel, newGame, place, previewPlacement, suggestMove } from '../src/core';

const start = (id: number) => newGame(getLevel(id)!.riddle!.seed, { mode: 'arcade', levelId: id });

describe('riddles', () => {
  it('has two per chapter, each opened by an earlier level of that chapter', () => {
    expect(RIDDLES).toHaveLength(12);
    for (const r of RIDDLES) {
      expect(getLevel(r.after!)!.chapter).toBe(r.chapter);
      expect(r.intro.length).toBeGreaterThanOrEqual(2);
      expect(r.outro.length).toBeGreaterThanOrEqual(1);
    }
  });

  it.each(RIDDLES.map((r) => [r.id, r.name]))('%i %s: following the hints reaches 3 stars', (id) => {
    let s = start(id as number);
    expect(s.hand.map((c) => c.kind)).toEqual(getLevel(id as number)!.riddle!.hand);
    while (s.phase === 'placing') {
      const a = suggestMove(s);
      expect(a?.type).toBe('place');
      if (a?.type !== 'place') return;
      s = place(s, a.handIndex, a.at).state;
    }
    expect(s.phase).toBe('won');
    expect(arcadeStars(s)).toBe(3);
  });

  it('draws nothing and has no hazards or wishes: only the cards you were dealt', () => {
    let s = start(107);
    const n = s.hand.length;
    for (let i = 0; i < n - 1; i++) {
      s = place(s, 0, Object.values(s.cells).find((c) => canPlace(s, c, s.hand[0].kind))!).state;
      expect(s.hand).toHaveLength(n - 1 - i);
      expect(s.requests).toHaveLength(0);
    }
    expect(s.phase).toBe('placing');
  });

  it('tells a player who left the answer to step back', () => {
    const s = start(101);
    const a = suggestMove(s);
    if (a?.type !== 'place') throw new Error('expected a move');
    const other = Object.values(s.cells).find((c) => canPlace(s, c, s.hand[a.handIndex].kind) && (c.q !== a.at.q || c.r !== a.at.r))!;
    expect(previewPlacement(s, a.handIndex, other)).not.toBeNull();
    expect(suggestMove(place(s, a.handIndex, other).state)?.type).toBe('undo');
  });
});
