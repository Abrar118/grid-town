// Small localStorage wrapper. Everything is optional: a blocked or full storage just means nothing is remembered.
import type { DistrictId, GameMode, GameState, RelicId, UnlockableKind } from './core/types';
import { LEVELS } from './core/levels';
import { ACHIEVEMENTS } from './core/achievements';
import type { Campaign } from './campaign/types';
import { DEFAULT_GRAPHICS, normalizeGraphics, type GraphicsSettings } from './render/graphics';

const PREFIX = 'grid-town:';

function read<T>(name: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(PREFIX + name);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

function write(name: string, value: unknown): void {
  try {
    if (value === null) localStorage.removeItem(PREFIX + name);
    else localStorage.setItem(PREFIX + name, JSON.stringify(value));
  } catch {
    /* storage unavailable */
  }
}

export const loadMuted = (): boolean => read('muted', false);
export const saveMuted = (muted: boolean): void => write('muted', muted);

export const loadGraphics = (): GraphicsSettings => normalizeGraphics(read('graphics', DEFAULT_GRAPHICS));
export const saveGraphics = (g: GraphicsSettings): void => write('graphics', g);

/** The run in progress, so it can be continued after closing the game (classic slot). */
export const loadRun = (): GameState | null => read<GameState | null>('run', null);
export const saveRun = (state: GameState | null): void => write('run', state);

/** Per-mode save slots. Classic shares the legacy 'run' key for backward compatibility. */
const modeRunKey = (mode: GameMode): string => (mode === 'classic' ? 'run' : `run:${mode}`);
export const loadModeRun = (mode: GameMode): GameState | null => read<GameState | null>(modeRunKey(mode), null);
export const saveModeRun = (mode: GameMode, state: GameState | null): void => write(modeRunKey(mode), state);

/** The campaign in progress. A save from an older version of the rules is dropped. */
export function loadCampaign(): Campaign | null {
  const c = read<Campaign | null>('campaign', null);
  return c?.version === 1 && c.phase === 'playing' ? c : null;
}
export const saveCampaign = (c: Campaign | null): void => write('campaign', c);

/** Last active mode, so title Continue resumes the most recent run across all modes. */
export const loadLastMode = (): GameMode | null => read<GameMode | null>('lastMode', null);
export const saveLastMode = (mode: GameMode | null): void => write('lastMode', mode);

/** Chapters whose opening story scene has already been shown. */
export const loadSeenChapters = (): number[] => read<number[]>('seenChapters', []);
export function markChapterSeen(chapterId: number): number[] {
  const seen = new Set(loadSeenChapters());
  seen.add(chapterId);
  const next = [...seen].sort((a, b) => a - b);
  write('seenChapters', next);
  return next;
}

export interface ArcadeProgress {
  /** Best stars per level or riddle id. */
  bestStars: Record<number, 1 | 2 | 3>;
  /** Highest main level that can be played. */
  highestUnlocked: number;
  /** Losses in a row per level; a win clears it. */
  fails: Record<number, number>;
  /** Opened chests; see CHESTS in ui/journey.ts. */
  chests: number[];
  /** Relics taken into levels (at most 2). */
  equipped: RelicId[];
  /** How often the player moved on to another of a level's islands. */
  islands: Record<number, number>;
}

export const loadArcadeProgress = (): ArcadeProgress => {
  const raw = read<Partial<ArcadeProgress>>('arcade', {});
  return {
    bestStars: raw.bestStars ?? {},
    highestUnlocked: Math.max(1, raw.highestUnlocked ?? 1),
    fails: raw.fails ?? {},
    chests: raw.chests ?? [],
    equipped: raw.equipped ?? [],
    islands: raw.islands ?? {},
  };
};

function saveArcade(change: Partial<ArcadeProgress>): ArcadeProgress {
  const next = { ...loadArcadeProgress(), ...change };
  write('arcade', next);
  return next;
}

const LAST_LEVEL = LEVELS[LEVELS.length - 1].id;
/** Beating a main level opens the next one; riddles (ids above the last level) open nothing. */
const unlockAfter = (p: ArcadeProgress, levelId: number): number => (levelId > LAST_LEVEL ? p.highestUnlocked : Math.max(p.highestUnlocked, Math.min(LAST_LEVEL, levelId + 1)));

/** Saves the result of a level or riddle: best stars and the next level on a win, one more loss otherwise. */
export function recordArcadeResult(levelId: number, stars: 0 | 1 | 2 | 3): ArcadeProgress {
  const p = loadArcadeProgress();
  if (stars < 1) return saveArcade({ fails: { ...p.fails, [levelId]: (p.fails[levelId] ?? 0) + 1 } });
  return saveArcade({
    bestStars: { ...p.bestStars, [levelId]: Math.max(p.bestStars[levelId] ?? 0, stars) as 1 | 2 | 3 },
    highestUnlocked: unlockAfter(p, levelId),
    fails: { ...p.fails, [levelId]: 0 },
    islands: { ...p.islands, [levelId]: (p.islands[levelId] ?? 0) + 1 },
  });
}

/** Moves a level on to its next island. */
export const nextIsland = (levelId: number): ArcadeProgress => {
  const p = loadArcadeProgress();
  return saveArcade({ islands: { ...p.islands, [levelId]: (p.islands[levelId] ?? 0) + 1 } });
};
/** Captain Wren sails past a level: the next one opens, no stars. */
export const sailPast = (levelId: number): ArcadeProgress => {
  const p = loadArcadeProgress();
  return saveArcade({ highestUnlocked: unlockAfter(p, levelId), fails: { ...p.fails, [levelId]: 0 } });
};
export const openChest = (id: number): ArcadeProgress => saveArcade({ chests: [...new Set([...loadArcadeProgress().chests, id])] });
export const saveEquipped = (equipped: RelicId[]): ArcadeProgress => saveArcade({ equipped });

/** Districts ever formed, in any mode (the District Book). */
export const loadDistricts = (): DistrictId[] => read<DistrictId[]>('districts', []);
/** Returns true the first time a district is found. */
export function foundDistrict(id: DistrictId): boolean {
  const have = loadDistricts();
  if (have.includes(id)) return false;
  write('districts', [...have, id]);
  return true;
}

export interface EndlessBest {
  score: number;
  years: number;
  seasons: number;
}

export const loadEndlessBest = (): EndlessBest => read<EndlessBest>('endlessBest', { score: 0, years: 0, seasons: 0 });

/** Updates the best Endless run (ranked by score, then seasons survived). */
export function recordEndlessBest(score: number, years: number, seasons: number): { best: EndlessBest; isNew: boolean } {
  const prev = loadEndlessBest();
  const isNew = score > prev.score || (score === prev.score && seasons > prev.seasons);
  if (!isNew) return { best: prev, isNew: false };
  const best: EndlessBest = { score, years, seasons };
  write('endlessBest', best);
  return { best, isNew: true };
}

export const loadAchievements = (): string[] => read('achievements', []);
/** Cards unlocked by earned achievements (from any mode, daily included) plus any stored before. */
export function loadUnlocked(): UnlockableKind[] {
  const earned = new Set(loadAchievements());
  const fromAchievements = ACHIEVEMENTS.flatMap((a) => (a.unlocks && earned.has(a.id) ? [a.unlocks] : []));
  return [...new Set([...read<UnlockableKind[]>('unlocked', []), ...fromAchievements])];
}

/** Stores newly earned achievements and their unlocks; returns only the ones that are new. */
export function addAchievements(ids: string[], unlocks: UnlockableKind[]): string[] {
  const have = new Set(loadAchievements());
  const fresh = ids.filter((id) => !have.has(id));
  write('achievements', [...have, ...fresh]);
  write('unlocked', [...new Set([...loadUnlocked(), ...unlocks])]);
  return fresh;
}

/** Keeps the best score per seed and overall. */
export function recordScore(seed: number, score: number): { best: number; isNew: boolean } {
  const bests = read<Record<string, number>>('bests', {});
  const prev = bests[seed] ?? 0;
  const isNew = score > prev;
  if (isNew) {
    bests[seed] = score;
    write('bests', bests);
  }
  if (score > bestOverall()) write('bestOverall', score);
  return { best: Math.max(prev, score), isNew };
}

export const bestOverall = (): number => read('bestOverall', 0);
export const bestFor = (seed: number): number => read<Record<string, number>>('bests', {})[seed] ?? 0;
