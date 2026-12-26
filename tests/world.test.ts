import { describe, expect, it } from 'vitest';
import { CHAPTERS, LEVELS, RIDDLES, key } from '../src/core';
import type { ArcadeProgress } from '../src/storage';
import { CHESTS, chapterMax, chestState, islandSeed, levelOpen, nextChest, ownedRelics } from '../src/ui/journey';
import { buildWorld, nodeAt } from '../src/ui/world';

const fresh: ArcadeProgress = { bestStars: {}, highestUnlocked: 1, fails: {}, chests: [], equipped: [], islands: {} };
const full: ArcadeProgress = { ...fresh, highestUnlocked: 35, bestStars: Object.fromEntries([...LEVELS, ...RIDDLES].map((l) => [l.id, 3])) as ArcadeProgress['bestStars'], chests: CHESTS.map((c) => c.id) };
const dist = (a: { q: number; r: number }, b: { q: number; r: number }) => Math.max(Math.abs(a.q - b.q), Math.abs(a.r - b.r), Math.abs(a.q + a.r - b.q - b.r));

describe('arcade world map', () => {
  for (const portrait of [false, true]) {
    for (const ch of CHAPTERS) {
      it(`chapter ${ch.id}${portrait ? ' (portrait)' : ''}: separate islets, same ground whatever the progress`, () => {
        const a = buildWorld(ch.id, fresh, portrait);
        const b = buildWorld(ch.id, full, portrait);
        const expectedNodes = ch.id === 7 ? 7 : 9;
        expect(a.nodes).toHaveLength(expectedNodes);
        const cells = Object.values(a.state.cells);
        for (const n of a.nodes) {
          expect(nodeAt(a, n.at)).toBe(n);
          expect(cells.filter((c) => c.islandId === a.nodes.indexOf(n) + 1).length).toBeGreaterThanOrEqual(3);
        }
        for (const c of cells) for (const d of cells) if (c.islandId !== d.islandId) expect(dist(c, d)).toBeGreaterThan(1);
        // Same terrain, or the renderer would rebuild the island instead of lifting the fog.
        expect(Object.entries(b.state.cells).map(([k, c]) => k + c.terrain)).toEqual(Object.entries(a.state.cells).map(([k, c]) => k + c.terrain));
        expect(b.state.bridges).toHaveLength(expectedNodes - 1);
        for (const x of b.state.bridges!) {
          expect(x.sea.length).toBeGreaterThan(0);
          for (const s of x.sea) expect(b.state.cells[key(s)]).toBeUndefined();
        }
        expect(a.stormAt).toBeDefined();
        expect(b.stormAt).toBeUndefined();
      });
    }
  }

  it('opens levels, riddles and chests in step with progress', () => {
    const p: ArcadeProgress = { ...fresh, highestUnlocked: 3, bestStars: { 1: 3, 2: 2 } };
    expect(buildWorld(1, fresh).nodes.map((n) => n.state)).toEqual(['open', ...Array(8).fill('locked')]);
    expect(buildWorld(1, p).nodes.map((n) => n.state)).toEqual(['done', 'done', 'open', 'locked', 'locked', 'open', 'locked', 'open', 'locked']);
    expect(chestState(p, CHESTS[0])).toBe('ready');
    expect(ownedRelics({ ...p, chests: [0] })).toEqual(['purse']);
    expect(nextChest({ ...p, chests: [0] }, 1)?.id).toBe(1);
    expect(levelOpen(p, RIDDLES[0])).toBe(true);
    expect(levelOpen(p, RIDDLES[1])).toBe(false);
  });

  it('every chest can be reached inside its chapter without the riddles', () => {
    for (const c of CHESTS) {
      const levelsOnly = LEVELS.filter((l) => l.chapter === c.chapter).length * 3;
      expect(c.cost).toBeLessThanOrEqual(levelsOnly);
      expect(c.cost).toBeLessThanOrEqual(chapterMax(c.chapter));
    }
  });

  it('opens level 31 for players who finished all 30 levels on old saves', () => {
    const oldDone: ArcadeProgress = {
      ...fresh,
      highestUnlocked: 30,
      bestStars: Object.fromEntries(LEVELS.filter((l) => l.id <= 30).map((l) => [l.id, 2])) as ArcadeProgress['bestStars'],
    };
    const l31 = LEVELS.find((l) => l.id === 31)!;
    const l32 = LEVELS.find((l) => l.id === 32)!;
    expect(levelOpen(oldDone, l31)).toBe(true);
    expect(levelOpen(oldDone, l32)).toBe(false);
    expect(buildWorld(7, oldDone).nodes[0].state).toBe('open');
    expect(buildWorld(7, oldDone).nodes[1].state).toBe('locked');
  });

  it('keeps the island after a loss and moves on when asked', () => {
    const l = LEVELS[4];
    expect(islandSeed({ ...fresh, fails: { 5: 2 } }, l)).toBe(l.seeds![0]);
    expect(islandSeed({ ...fresh, islands: { 5: 1 } }, l)).toBe(l.seeds![1]);
    expect(islandSeed({ ...fresh, islands: { 5: 3 } }, l)).toBe(l.seeds![0]);
  });
});
