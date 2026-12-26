import { describe, expect, it } from 'vitest';
import { findBridgeBetween, generateArchipelago } from '../src/core/archipelago';
import { newGame, shipRoutes } from '../src/core/game';
import { generateIsland } from '../src/core/island';
import type { GameState, Hex } from '../src/core/types';
import { SeaLinks, hexLineBetween, seaPath } from '../src/render/bridges';
import { keyOf } from '../src/render/hex';
import { makeMats } from '../src/render/materials';
import { buildTerrain } from '../src/render/terrain';
import { buildLandField } from '../src/render/water';

function fourIslands(): GameState {
  const arch = generateArchipelago(7, { count: 4, radii: [2, 2, 2, 2], gaps: [1, 2, 3], connection: 'bridge', flavour: 'balanced' });
  const state = { ...newGame(7, { mode: 'free' }), cells: arch.cells, radius: arch.radius };
  const bridges: GameState['bridges'] = [];
  for (const [a, b] of [[0, 1], [1, 2], [2, 3]]) {
    const br = findBridgeBetween(state.cells, a, b);
    if (br) bridges.push({ from: br.from, to: br.to, sea: br.sea });
  }
  // a harbor on the first land cell of islands 0 and 3
  const cells = { ...state.cells };
  for (const id of [0, 3]) {
    const c = Object.values(cells).find((x) => (x.islandId ?? 0) === id && x.terrain === 'grass')!;
    cells[keyOf(c.q, c.r)] = { ...c, building: { kind: 'harbor', level: 1, placedTurn: 0 } };
  }
  return { ...state, cells, bridges, connectedIslands: [0, 1, 2, 3] };
}

describe('multi-island rendering', () => {
  it('builds terrain, bridges and a ship route for a 4-island map', () => {
    const state = fourIslands();
    expect(state.bridges!.length).toBeGreaterThan(0);
    const mats = makeMats();
    const t = buildTerrain(state, mats);
    expect(t.list.length).toBeGreaterThan(20);
    for (const c of t.list) if (c.terrain === 'grass') expect(t.land.sample(c.x, c.z)).toBe(0);
    const links = new SeaLinks(mats);
    const topY = (k: string): number | undefined => t.byKey.get(k)?.topY;
    links.setBridges(state.bridges!, topY, () => 'timber', false, 0);
    expect(links.animating).toBe(true);
    for (let i = 0; i < 100; i++) links.update(0.05, i * 0.05);
    expect(links.animating).toBe(false);
    const sea = state.bridges![0].sea[0];
    expect(links.deckAt(keyOf(sea.q, sea.r))).toBeDefined();
    const routes = shipRoutes(state);
    expect(routes.length).toBe(1);
    links.setShips(routes, state.cells);
    expect(links.group.children[1].children.length).toBe(1);
    links.update(0.016, 3);
    links.setPreview(state.bridges![0].from, state.bridges![0].to, true, topY);
    links.setPreview(null, null, false, topY);
    links.setBridges([], topY, () => 'stone', true, 0);
    links.reset();
    links.dispose();
    t.dispose();
    mats.dispose();
  });

  it('keeps the classic distance field size and widens it for radius 7', () => {
    const mats = makeMats();
    const classic = buildTerrain({ ...newGame(3), cells: generateIsland(3, 5) }, mats);
    expect(classic.land.extent).toBe(28);
    classic.dispose();
    const wide = buildLandField([{ x: 12.1, z: 0 }, { x: -12.1, z: 0 }]);
    expect(wide.extent).toBeGreaterThan(28);
    expect(wide.sample(12.1, 0)).toBe(0);
    expect(wide.sample(12.1 + 5, 0)).toBeGreaterThan(3);
    wide.dispose();
    mats.dispose();
  });

  it('lines and sea paths', () => {
    expect(hexLineBetween({ q: 0, r: 0 }, { q: 3, r: 0 })).toEqual([{ q: 1, r: 0 }, { q: 2, r: 0 }]);
    const cells = {};
    const p = seaPath(cells, { q: 0, r: 0 } as Hex, { q: 4, r: 0 } as Hex);
    expect(p && p.length).toBeGreaterThan(1);
  });
});
