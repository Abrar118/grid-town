// Arcade rewards and gates, worked out from saved progress. Pure: no DOM, no storage.
import { CHAPTERS, LEVELS, RELIC_ORDER, RIDDLES } from '../core';
import type { LevelDef } from '../core/levels';
import type { RelicId } from '../core/types';
import type { ArcadeProgress } from '../storage';

export const MAX_EQUIPPED = 2;
/** Losses in a row before Helping Hand is offered, and before Captain Wren offers to sail past. */
export const HELP_AFTER = 2;
export const SAIL_AFTER = 3;

export interface Chest {
  id: number;
  chapter: number;
  /** Stars needed inside the chapter (levels and riddles). */
  cost: number;
  relic: RelicId;
}

/** Two chests per chapter. */
export const CHESTS: Chest[] = CHAPTERS.flatMap((ch) =>
  [5, 11].map((cost, k) => ({ id: (ch.id - 1) * 2 + k, chapter: ch.id, cost, relic: RELIC_ORDER[(ch.id - 1) * 2 + k] })),
);

export const MAX_STARS = (LEVELS.length + RIDDLES.length) * 3;
export const totalStars = (p: ArcadeProgress): number => Object.values(p.bestStars).reduce((a, b) => a + b, 0);

/** Main levels then riddles of a chapter. */
export const chapterAll = (chapter: number): LevelDef[] => [...LEVELS, ...RIDDLES].filter((l) => l.chapter === chapter);
export const chapterStars = (p: ArcadeProgress, chapter: number): number => chapterAll(chapter).reduce((a, l) => a + (p.bestStars[l.id] ?? 0), 0);
export const chapterMax = (chapter: number): number => chapterAll(chapter).length * 3;

/** Main levels open in order (and beating the one before opens the next, so players who finished 30 see 31 open). */
export const levelOpen = (p: ArcadeProgress, l: LevelDef): boolean =>
  l.riddle
    ? p.highestUnlocked > (l.after ?? 0) || (p.bestStars[l.after ?? 0] ?? 0) > 0
    : l.id <= p.highestUnlocked || (p.bestStars[l.id - 1] ?? 0) > 0;

export const chestState = (p: ArcadeProgress, c: Chest): 'locked' | 'ready' | 'open' =>
  p.chests.includes(c.id) ? 'open' : chapterStars(p, c.chapter) >= c.cost ? 'ready' : 'locked';

export const ownedRelics = (p: ArcadeProgress): RelicId[] => p.chests.map((id) => CHESTS[id].relic);

/** The next chest of a chapter that is still closed, for the progress bar on the win screen. */
export const nextChest = (p: ArcadeProgress, chapter: number): Chest | null => CHESTS.find((c) => c.chapter === chapter && !p.chests.includes(c.id)) ?? null;

/** The island a level is played on now. Losing keeps it; asking for a new one (or winning) moves to the next. */
export const islandSeed = (p: ArcadeProgress, l: LevelDef): number => {
  const seeds = l.seeds ?? [l.id];
  return seeds[(p.islands[l.id] ?? 0) % seeds.length];
};
