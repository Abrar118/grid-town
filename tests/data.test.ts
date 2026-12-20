import { describe, expect, it } from 'vitest';
import { BUILDINGS, POLICIES, SEASONS, SEASON_TARGETS, buildingName } from '../src/core';

describe('data', () => {
  it('has 28 buildings with consistent info', () => {
    expect(Object.keys(BUILDINGS)).toHaveLength(28);
    for (const [kind, b] of Object.entries(BUILDINGS)) {
      expect(b.kind).toBe(kind);
      expect(b.names).toHaveLength(b.maxLevel);
      expect(b.growHints).toHaveLength(b.maxLevel - 1);
      expect(b.rules.length).toBeGreaterThan(0);
      expect(b.weight).toBeGreaterThan(0);
    }
  });
  it('has 20 policies with matching ids', () => {
    expect(Object.keys(POLICIES)).toHaveLength(20);
    for (const [id, p] of Object.entries(POLICIES)) expect(p.id).toBe(id);
  });
  it('only the lighthouse, fishing hut and harbor are terrain-limited, to sand', () => {
    for (const b of Object.values(BUILDINGS)) expect(b.terrains).toEqual(['lighthouse', 'fishinghut', 'harbor'].includes(b.kind) ? ['sand'] : undefined);
  });
  it('has 4 seasons and increasing targets', () => {
    expect(SEASONS.map((s) => s.id)).toEqual(['spring', 'summer', 'monsoon', 'winter']);
    expect(SEASON_TARGETS).toHaveLength(4);
    for (let i = 1; i < 4; i++) expect(SEASON_TARGETS[i]).toBeGreaterThan(SEASON_TARGETS[i - 1]);
  });
  it('buildingName', () => {
    expect(buildingName('cottage', 3)).toBe('Townhouse');
    expect(buildingName('workshop', 2)).toBe('Mill');
    expect(buildingName('market', 3)).toBe('Grand Bazaar');
    expect(buildingName('teahouse', 3)).toBe('Tea House');
  });
});
