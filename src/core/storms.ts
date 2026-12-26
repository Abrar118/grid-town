import type { StormId, StormInfo } from './types';

/** Placements between two strikes. */
export const STORM_EVERY = 3;
/** Strength lost when a strike finds an empty hex, and per district or granted wish. Growth takes its chain step. */
export const STORM_MISS = 1;
export const STORM_DISTRICT = 4;
export const STORM_WISH = 2;
/** Points and coins for calming it. */
export const STORM_BONUS = 10;
export const STORM_COINS = 5;
/** Turns a frozen building stays frozen. */
export const FREEZE_TURNS = 3;

export const STORMS: Record<StormId, StormInfo> = {
  gale: {
    id: 'gale', name: 'Old Gale', strikes: ['wither'], marks: 1,
    text: 'Blows on marked hexes. A building there loses a level, and a small one blows away.',
  },
  undertow: {
    id: 'undertow', name: 'The Undertow', strikes: ['wither'], marks: 2, coastOnly: true,
    text: 'Drags at marked hexes on the shore. Buildings there lose a level or wash away.',
  },
  cinder: {
    id: 'cinder', name: 'Cinder', strikes: ['ignite'], marks: 1,
    text: 'Drops embers on marked hexes and sets them on fire.',
  },
  frost: {
    id: 'frost', name: 'Grandfather Frost', strikes: ['freeze'], marks: 2,
    text: 'Freezes marked hexes. A frozen building scores nothing for 3 turns.',
  },
  squall: {
    id: 'squall', name: 'The Black Squall', strikes: ['wither', 'ignite'], marks: 2,
    text: 'Blows one time and burns the next.',
  },
  'long-storm': {
    id: 'long-storm', name: 'The Long Storm', strikes: ['wither', 'freeze', 'ignite'], marks: 2,
    text: 'The storm that scattered the fleet. It blows, freezes and burns in turn.',
  },
  blackout: {
    id: 'blackout', name: 'Blackout', strikes: ['freeze', 'wither', 'ignite'], marks: 2,
    text: 'A storm of static that dims the skyline. It freezes, withers and burns in turn.',
  },
};
