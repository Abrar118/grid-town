import type { GameState, RelicId, RelicInfo } from './types';

export const RELICS: Record<RelicId, RelicInfo> = {
  purse: { id: 'purse', name: "Traveller's Purse", text: 'Start each level with 4 more coins.' },
  'loaded-die': { id: 'loaded-die', name: 'Loaded Die', text: '+1 reroll every season.' },
  compass: { id: 'compass', name: 'Old Compass', text: '+1 undo every season.' },
  trowel: { id: 'trowel', name: "Mason's Trowel", text: 'Every district pays 3 more points.' },
  horseshoe: { id: 'horseshoe', name: 'Lucky Horseshoe', text: 'Every chain pays 3 more points.' },
  'rain-bell': { id: 'rain-bell', name: 'Rain Bell', text: 'Start each level holding a Rain Charm.' },
  quill: { id: 'quill', name: 'Golden Quill', text: 'The Town Council offers 2 more policies.' },
  ruler: { id: 'ruler', name: "Architect's Ruler", text: 'Start each level holding a Move card.' },
  'tide-clock': { id: 'tide-clock', name: 'Tide Clock', text: 'Borrowed time lasts 5 turns, not 3.' },
  'beacon-shard': { id: 'beacon-shard', name: 'Beacon Shard', text: 'Blessings come every 60 points, not 80.' },
  'ferry-token': { id: 'ferry-token', name: "Ferryman's Token", text: 'Bridges cost 1 coin less per hex.' },
  'storm-glass': { id: 'storm-glass', name: 'Storm Glass', text: 'Storms lose 1 more strength with every hit.' },
  'copper-coil': { id: 'copper-coil', name: 'Copper Coil', text: 'Maglev lines cost 2 fewer coins.' },
  'lead-seal': { id: 'lead-seal', name: 'Lead Seal', text: 'Unserved reactors wait 2 more turns before a leak.' },
  'helping-hand': { id: 'helping-hand', name: 'Helping Hand', text: 'Lower goals, 4 more coins and +1 reroll every season.' },
};

/** The order chests give them out: two per chapter. */
export const RELIC_ORDER: RelicId[] = [
  'purse', 'loaded-die', 'ferry-token', 'trowel', 'compass', 'horseshoe', 'quill', 'rain-bell', 'beacon-shard', 'ruler', 'storm-glass', 'tide-clock',
  'copper-coil', 'lead-seal',
];

export const hasRelic = (state: GameState, id: RelicId): boolean => (state.relics ?? []).includes(id);
