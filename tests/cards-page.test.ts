import { describe, expect, it } from 'vitest';
import { BUILDINGS } from '../src/core';
import { cardsByAge, worksWith } from '../src/ui/cards-data';

describe('cards page data', () => {
  it('lists every card once, grouped in age order', () => {
    const groups = cardsByAge([]);
    expect(groups.flatMap((g) => g.cards).length).toBe(Object.keys(BUILDINGS).length);
    expect(groups.map((g) => g.age.id)).toEqual([...new Set(groups.map((g) => g.age.id))]);
  });

  it('marks starter, locked and unlocked cards', () => {
    const all = (u: string[]) => Object.fromEntries(cardsByAge(u).flatMap((g) => g.cards).map((c) => [c.info.kind, c]));
    expect(all([]).cottage.status).toBe('starter');
    expect(all([]).castle.status).toBe('locked');
    expect(all([]).castle.achievement?.name).toBeTruthy();
    expect(all(['castle']).castle.status).toBe('unlocked');
  });

  it('every non-starter card names the achievement that unlocks it', () => {
    for (const c of cardsByAge([]).flatMap((g) => g.cards)) {
      if (c.status !== 'starter') expect(c.achievement, c.info.kind).toBeDefined();
    }
  });

  it('derives what a card works with from its rules', () => {
    expect(worksWith('cottage')).toEqual(expect.arrayContaining(['Garden', 'Workshop', 'Market']));
    expect(worksWith('harbor')).toContain('Water');
    expect(worksWith('cottage')).not.toContain('Cottage');
  });
});
