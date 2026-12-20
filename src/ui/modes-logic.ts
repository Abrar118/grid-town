import type { GameMode, GameState, Hex } from '../core/types';
import {
  AGES,
  BRIDGE_COST_PER_HEX,
  BUILDINGS,
  CHAPTERS,
  LEVELS,
  SEASONS,
  buildingName,
  currentAge,
  currentSeason,
  endlessTarget,
  gameMode,
  getLevel,
  islandIds,
  straightBridgeSea,
  turnInSeason,
} from '../core';
import type { LevelDef } from '../core/levels';

export interface MapNodePos {
  x: number;
  y: number;
}

/** Coordinates inside a 720x240 parchment sea-chart viewBox for a chapter's winding level path. */
export function chapterNodePositions(count: number): MapNodePos[] {
  if (count <= 0) return [];
  if (count === 1) return [{ x: 360, y: 120 }];
  const padX = 86;
  const spanX = 720 - padX * 2;
  const ys = [148, 86, 152, 84, 134];
  return Array.from({ length: count }, (_, i) => ({
    x: Math.round(padX + (spanX * i) / (count - 1)),
    y: ys[i % ys.length],
  }));
}

/** Returns the SVG path `d` attribute connecting the given map nodes with smooth curves. */
export function windingPath(points: MapNodePos[]): string {
  if (points.length < 2) return '';
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length; i++) {
    const p0 = points[i - 1];
    const p1 = points[i];
    const cx = Math.round((p0.x + p1.x) / 2);
    d += ` C ${cx} ${p0.y}, ${cx} ${p1.y}, ${p1.x} ${p1.y}`;
  }
  return d;
}

/** Levels belonging to the given chapter (1..6). */
export function chapterLevels(chapterId: number): LevelDef[] {
  return LEVELS.filter((l) => l.chapter === chapterId);
}

/** Chapter id containing the given level id (defaults to 1). */
export function chapterOfLevel(levelId: number): number {
  return getLevel(levelId)?.chapter ?? CHAPTERS[0].id;
}

/** Formats 0..3 stars as filled/empty star characters for screen readers and labels. */
export function starText(stars: number): string {
  const n = Math.max(0, Math.min(3, Math.round(stars)));
  return '\u2605'.repeat(n) + '\u2606'.repeat(3 - n);
}

/** Two season names played by an arcade level. */
export function levelSeasons(level: LevelDef): [string, string] {
  const s1 = SEASONS[level.startSeason % SEASONS.length].name;
  const s2 = SEASONS[(level.startSeason + 1) % SEASONS.length].name;
  return [s1, s2];
}

/** Human-readable age name for a level. */
export function ageName(ageId: string): string {
  return AGES.find((a) => a.id === ageId)?.name ?? ageId;
}

/** Formatted HUD banner strings for any mode. */
export interface HudBannerInfo {
  primary: string;
  secondary: string;
  goalLabel: string;
  target: number;
  seasonIndex: number;
  totalSeasons: number;
  showPips: boolean;
}

export function formatHudBanner(state: GameState): HudBannerInfo {
  const mode = gameMode(state);
  const season = currentSeason(state);
  const age = currentAge(state);
  const t = Math.min(Math.max(turnInSeason(state), 1), state.turnsPerSeason);

  if (mode === 'arcade') {
    const lvl = state.levelId !== undefined ? getLevel(state.levelId) : undefined;
    const sIdx = Math.min(state.seasonsCompleted ?? 0, Math.max(0, state.seasonTargets.length - 1));
    const total = state.seasonTargets.length || 2;
    const target = state.seasonTargets[sIdx] ?? 0;
    const prefix = lvl ? `Lv ${lvl.id} \u00b7 ${lvl.name} \u00b7 ` : '';
    return {
      primary: `${prefix}${season.name} \u00b7 ${age.name}`,
      secondary: `S${sIdx + 1}/${total} \u00b7 Turn ${t}/${state.turnsPerSeason}`,
      goalLabel: `${season.name} goal`,
      target,
      seasonIndex: sIdx,
      totalSeasons: total,
      showPips: true,
    };
  }

  if (mode === 'endless') {
    const completed = state.seasonsCompleted ?? 0;
    const year = state.year ?? Math.floor(completed / 4) + 1;
    const target = endlessTarget(completed);
    return {
      primary: `Year ${year} \u00b7 ${season.name} \u00b7 ${age.name}`,
      secondary: `Turn ${t} / ${state.turnsPerSeason}`,
      goalLabel: `Next target`,
      target,
      seasonIndex: state.seasonIndex % 4,
      totalSeasons: 4,
      showPips: false,
    };
  }

  if (mode === 'free') {
    return {
      primary: `Free build \u00b7 ${season.name}`,
      secondary: `${state.turn} placed`,
      goalLabel: '',
      target: 0,
      seasonIndex: state.seasonIndex % 4,
      totalSeasons: 4,
      showPips: false,
    };
  }

  const target = state.seasonTargets[Math.min(state.seasonIndex, state.seasonTargets.length - 1)] ?? 0;
  return {
    primary: `${season.name} \u00b7 ${age.name}`,
    secondary: `Turn ${t} / ${state.turnsPerSeason}`,
    goalLabel: `${season.name} goal`,
    target,
    seasonIndex: state.seasonIndex,
    totalSeasons: 4,
    showPips: true,
  };
}

/** Label for the title Continue button based on the resumed run's mode. */
export function continueLabel(mode: GameMode, state?: GameState | null): string {
  switch (mode) {
    case 'arcade': {
      const id = state?.levelId;
      return id ? `Continue (Level ${id})` : 'Continue (Arcade)';
    }
    case 'endless':
      return 'Continue (Endless)';
    case 'free':
      return 'Continue (Free build)';
    case 'daily':
      return 'Continue (Daily)';
    default:
      return 'Continue';
  }
}

/** True when the Bridge button should appear in the HUD (Arcade Bronze+ or Free build on multi-island maps). */
export function bridgeAvailable(state: GameState): boolean {
  const mode = gameMode(state);
  if (mode !== 'arcade' && mode !== 'free') return false;
  if (islandIds(state).length < 2) return false;
  if (mode === 'free') return true;
  const ageIdx = AGES.findIndex((a) => a.id === currentAge(state).id);
  return ageIdx >= 1;
}

/** Returns the bridge coin cost between `from` and `to`, or null when they don't form a straight 1-3 sea hex line. */
export function bridgeCostBetween(state: GameState, from: Hex, to: Hex): number | null {
  const sea = straightBridgeSea(state.cells, from, to);
  if (!sea) return null;
  return gameMode(state) === 'free' ? 0 : sea.length * BRIDGE_COST_PER_HEX;
}

function pluralizeName(name: string, count: number): string {
  if (count === 1) return name;
  if (name.endsWith('y') && !/[aeiou]y$/i.test(name)) return `${name.slice(0, -1)}ies`;
  if (name.endsWith('s')) return name;
  return `${name}s`;
}

/** Short label for each level objective condition inside the level card (independent of live state). */
export function describeLevelObjective(level: LevelDef): string[] {
  return level.objective.map((c) => {
    switch (c.type) {
      case 'score':
        return `Reach ${c.amount} points`;
      case 'buildCount': {
        const name = buildingName(c.kind, c.minLevel ?? 1);
        return `Have ${c.count} ${pluralizeName(name, c.count)}`;
      }
      case 'connectAll':
        return 'Connect all islands';
      case 'connectN':
        return `Connect ${c.count} islands`;
      case 'minBridges':
        return `Build ${c.count} bridge${c.count === 1 ? '' : 's'}`;
      case 'shipRoutes':
        return `Open ${c.count} ship route${c.count === 1 ? '' : 's'}`;
      case 'kindOnEachIsland': {
        const name = BUILDINGS[c.kind].names[0];
        return c.connectedOnly
          ? `Place a ${name} on each connected island`
          : `Place a ${name} on each island`;
      }
      case 'surviveHazard':
        return c.hazard === 'both'
          ? 'Survive flood & fire with no losses'
          : `Survive ${c.hazard} with no losses`;
      case 'distinctKinds':
        return `Have ${c.count} different building kinds`;
      case 'coins':
        return `Finish with ${c.amount} coins`;
      case 'noCottageDrop':
        return 'No cottage loses a level';
      case 'noSmokeOnCottages':
        return 'No cottage in smoke at the end';
      case 'noKind':
        return `No ${BUILDINGS[c.kind].names[0]} standing at the end`;
      case 'allAges':
        return 'Build from every age (Stone to Modern)';
    }
  });
}
