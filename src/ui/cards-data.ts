import { ACHIEVEMENTS, AGES, BASE_KINDS, BUILDINGS, isFuture } from '../core';
import type { AchievementInfo, AgeInfo, BuildingInfo, BuildingKind } from '../core/types';

export interface CardEntry {
  info: BuildingInfo;
  status: 'starter' | 'unlocked' | 'locked';
  /** The achievement that unlocks this card (none for starter cards). */
  achievement?: AchievementInfo;
  /** Other cards and terrain named in this card's rules, e.g. ["Garden", "Workshop", "Water"]. */
  worksWith: string[];
  /** Where it may be built, one short line each. */
  placement: string[];
}

const TERRAIN_WORDS: [RegExp, string][] = [
  [/\b(water|sea)\b/i, 'Water'],
  [/\bmountains?\b/i, 'Mountain'],
  [/\bforests?\b/i, 'Forest'],
  [/\bsand\b/i, 'Sand'],
];

const escRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Reads the rules and growth hints for the cards (by any level name) and terrain they mention. */
export function worksWith(kind: BuildingKind): string[] {
  const text = [...BUILDINGS[kind].rules, ...BUILDINGS[kind].growHints].join(' | ');
  const kinds = (Object.keys(BUILDINGS) as BuildingKind[])
    .filter((k) => k !== kind)
    .filter((k) => BUILDINGS[k].names.some((n) => new RegExp(`\\b${escRe(n)}(e?s)?\\b`, 'i').test(text)))
    .map((k) => BUILDINGS[k].names[0]);
  return [...kinds, ...TERRAIN_WORDS.filter(([re]) => re.test(text)).map(([, label]) => label)];
}

export function placementLines(info: BuildingInfo): string[] {
  const lines: string[] = [];
  if (info.terrains) lines.push(`Only on ${info.terrains.join(' or ')}`);
  if (info.limit === 'mountain') lines.push('Must touch a mountain');
  else if (info.limit === 'coast') lines.push('Must touch water or the sea');
  else if (info.limit === 'single') lines.push('Only one in the whole town');
  return lines;
}

/** All cards grouped by the age they join the deck, in age order. `unlocked` = kinds earned so far. */
export function cardsByAge(unlocked: readonly string[]): { age: AgeInfo; cards: CardEntry[] }[] {
  const have = new Set(unlocked);
  const entry = (info: BuildingInfo): CardEntry => {
    const starter = BASE_KINDS.includes(info.kind) || isFuture(info.kind);
    return {
      info,
      status: starter ? 'starter' : have.has(info.kind) ? 'unlocked' : 'locked',
      achievement: ACHIEVEMENTS.find((a) => a.unlocks === info.kind),
      worksWith: worksWith(info.kind),
      placement: placementLines(info),
    };
  };
  return AGES.map((age) => ({
    age,
    cards: Object.values(BUILDINGS).filter((b) => b.age === age.id).map(entry),
  })).filter((g) => g.cards.length > 0);
}
