import type { GameMode, GameState, Hex, StormStrike } from '../core/types';
import {
  AGES,
  BUILDINGS,
  CHAPTERS,
  LEVELS,
  SEASONS,
  STORMS,
  bridgeCost,
  bridgeSea,
  buildingName,
  currentAge,
  currentSeason,
  endlessTarget,
  gameMode,
  getLevel,
  isRiddle,
  islandIds,
  plural,
  turnInSeason,
  turnsLeft,
} from '../core';
import type { LevelDef } from '../core/levels';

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

const count = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

const STRIKE_VERB: Record<StormStrike, string> = { wither: 'withers', ignite: 'sets fire', freeze: 'freezes' };

/** When the next storm strike lands and what it does; `here` words it for a marked hex. */
export function strikeLine(strike: StormStrike, turns: number, here = false): string {
  const when = turns <= 1 ? 'after your next card' : `in ${turns}${here ? ' turns' : ''}`;
  return `${here ? 'Storm strikes here' : 'Strikes'} ${when}: ${STRIKE_VERB[strike]}`;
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
    const riddle = isRiddle(state);
    return {
      primary: riddle ? `Riddle \u00b7 ${lvl!.name}` : `${prefix}${season.name} \u00b7 ${age.name}`,
      secondary: riddle
        ? `${count(state.hand.length, 'card')} left`
        : (state.overtime ?? 0) > 0
          ? `Borrowed time \u00b7 ${count(turnsLeft(state), 'turn')} left`
          : `S${sIdx + 1}/${total} \u00b7 Turn ${t}/${state.turnsPerSeason}`,
      goalLabel: riddle ? 'Riddle goal' : `${season.name} goal`,
      target,
      seasonIndex: sIdx,
      totalSeasons: total,
      showPips: !riddle,
    };
  }

  if (mode === 'endless') {
    const completed = state.seasonsCompleted ?? 0;
    const year = state.year ?? Math.floor(completed / 4) + 1;
    const target = state.seasonTargets[completed] ?? endlessTarget(completed);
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

/** Returns the bridge coin cost between `from` and `to`, or null when they don't form a valid bridge across sea. */
export function bridgeCostBetween(state: GameState, from: Hex, to: Hex): number | null {
  const sea = bridgeSea(state, from, to);
  if (!sea) return null;
  return bridgeCost(state, sea.length);
}

/** Short label for each level objective condition inside the level card (independent of live state). */
export function describeLevelObjective(level: LevelDef): string[] {
  return level.objective.map((c) => {
    switch (c.type) {
      case 'score':
        return `Reach ${c.amount} points`;
      case 'buildCount': {
        const name = buildingName(c.kind, c.minLevel ?? 1);
        return `Have ${c.count} ${plural(name, c.count)}`;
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
      case 'grow':
        return `Grow ${c.count} buildings`;
      case 'chain':
        return `Set off a chain of ${c.length}`;
      case 'districts':
        return c.count === 1 ? 'Form a district (3 matching buildings touching)' : `Form ${c.count} districts`;
      case 'wishes':
        return `Grant ${c.count} wishes`;
      case 'calmStorm':
        return `Calm ${level.storm ? STORMS[level.storm.id].name : 'the storm'}`;
      case 'maglevs':
        return `Build ${c.count} maglev line${c.count === 1 ? '' : 's'}`;
      case 'poweredAtEnd':
        return 'No power shortage at the end';
      case 'noLeak':
        return 'No reactor leak';
      case 'ways':
        return `Lay ${c.count} ${c.way === 'road' ? 'road' : 'railway'} hex${c.count === 1 ? '' : 'es'}`;
    }
  });
}
