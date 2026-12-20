import type { AchievementInfo, GameState } from './types';

export const ACHIEVEMENTS: AchievementInfo[] = [
  { id: 'first-win', name: 'Town Founded', text: 'Win a run.', unlocks: 'teahouse' },
  { id: 'score-250', name: 'Thriving', text: 'Score 250 in one run.', unlocks: 'school' },
  { id: 'five-requests', name: 'Good Neighbour', text: 'Make 5 residents happy in one run.', unlocks: 'lighthouse' },
  { id: 'chain-4', name: 'Chain Reaction', text: 'Set off a chain of 4.' },
  { id: 'three-townhouses', name: 'Uptown', text: 'Have 3 Townhouses at the end of a run.', unlocks: 'castle' },
  { id: 'no-workshop', name: 'Quiet Town', text: 'Win without a single workshop standing.', unlocks: 'potter' },
  { id: 'land-6', name: 'Land Baron', text: 'Buy 6 pieces of land in one run.' },
  { id: 'daily-win', name: 'Daily Winner', text: 'Win the daily island.' },
  { id: 'sand-5', name: 'Beachcomber', text: 'Place 5 buildings on sand in one run.', unlocks: 'fishinghut' },
  { id: 'extinguish-2', name: 'Fire Watch', text: 'Put out 2 fires in one run.', unlocks: 'well' },
  { id: 'score-150', name: 'Getting Going', text: 'Score 150 in one run.', unlocks: 'shrine' },
  { id: 'orchards-3', name: 'Orchardist', text: 'Grow 3 Orchards in one run.', unlocks: 'granary' },
  { id: 'farms-8', name: 'Farmhand', text: 'Place 8 farms in one run.', unlocks: 'pasture' },
  { id: 'mills-3', name: 'Millwright', text: 'Build 3 Mills in one run.', unlocks: 'quarry' },
  { id: 'chain-3', name: 'Warming Up', text: 'Set off a chain of 3.', unlocks: 'smithy' },
  { id: 'summer-safe', name: 'Fireproof Summer', text: 'Get through a Summer with no fire damage.', unlocks: 'watchtower' },
  { id: 'bazaars-2', name: 'Bazaar Town', text: 'Build 2 Bazaars in one run.', unlocks: 'inn' },
  { id: 'neighbourly', name: 'Neighbourhood Watch', text: 'Make 5 residents happy with a Lighthouse standing.', unlocks: 'chapel' },
  { id: 'score-300', name: 'Flourishing', text: 'Score 300 in one run.', unlocks: 'windmill' },
  { id: 'score-400', name: 'Boomtown', text: 'Score 400 in one run.', unlocks: 'factory' },
  { id: 'huts-3', name: 'Fisherfolk', text: 'Have 3 Fishing Huts at the end of a run.', unlocks: 'harbor' },
  { id: 'cottages-12', name: 'Full Houses', text: 'Have 12 cottages at the end of a run.', unlocks: 'tenement' },
  { id: 'kinds-10', name: 'Variety Show', text: 'Have 10 different kinds of building on the island at the end of a run.', unlocks: 'railstation' },
  { id: 'win-factory', name: 'Industrial Revolution', text: 'Win a run with a Factory standing.', unlocks: 'park' },
  { id: 'flood-fire', name: 'Trial by Elements', text: 'Live through a flood and a fire in one run.', unlocks: 'hospital' },
  { id: 'score-500', name: 'Golden Age', text: 'Score 500 in one run.', unlocks: 'solar' },
];

/** Ids earned by a finished run (phase won or lost). Empty while the run is still going. */
export function earnedAchievements(state: GameState): string[] {
  if (state.phase !== 'won' && state.phase !== 'lost') return [];
  const won = state.phase === 'won';
  const buildings = Object.values(state.cells).flatMap((c) => (c.building ? [c.building] : []));
  const standing = (kind: string): boolean => buildings.some((b) => b.kind === kind);
  const reached = (key: string): number => state.stats.reached?.[key] ?? 0;
  const checks: Record<string, boolean> = {
    'first-win': won,
    'score-250': state.score >= 250,
    'five-requests': state.stats.requestsDone >= 5,
    'chain-4': state.stats.longestChain >= 4,
    'three-townhouses': buildings.filter((b) => b.kind === 'cottage' && b.level === 3).length >= 3,
    'no-workshop': won && !standing('workshop'),
    'land-6': state.landBought >= 6,
    'daily-win': won && state.daily,
    'sand-5': (state.stats.sandPlaced ?? 0) >= 5,
    'extinguish-2': (state.stats.extinguished ?? 0) >= 2,
    'score-150': state.score >= 150,
    'orchards-3': reached('farm2') >= 3,
    'farms-8': reached('farm1') >= 8,
    'mills-3': reached('workshop2') >= 3,
    'chain-3': state.stats.longestChain >= 3,
    // Summer is season 1: it counts once the run has reached Monsoon.
    'summer-safe': state.seasonIndex >= 2 && (state.stats.summerBurned ?? 0) === 0,
    'bazaars-2': reached('market2') >= 2,
    neighbourly: state.stats.requestsDone >= 5 && standing('lighthouse'),
    'score-300': state.score >= 300,
    'score-400': state.score >= 400,
    'huts-3': buildings.filter((b) => b.kind === 'fishinghut').length >= 3,
    'cottages-12': buildings.filter((b) => b.kind === 'cottage').length >= 12,
    'kinds-10': new Set(buildings.map((b) => b.kind)).size >= 10,
    'win-factory': won && standing('factory'),
    'flood-fire': (state.stats.floods ?? 0) >= 1 && (state.stats.fires ?? 0) >= 1,
    'score-500': state.score >= 500,
  };
  return ACHIEVEMENTS.filter((a) => checks[a.id]).map((a) => a.id);
}
