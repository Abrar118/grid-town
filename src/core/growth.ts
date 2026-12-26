import { adjacentCells, hasPolicy, isFrozen, isKind, isTainted, maglevsAt, nearCells, totalScore } from './scoring';
import { buildingName } from './data';
import type { Cell, GameEvent, GameState, Level } from './types';

/** One thing a building still needs (or already has) to grow. */
export interface GrowthNeed {
  label: string;
  have: number;
  need: number;
}

/** What the building needs to reach its next level, or null when it is at its top level. */
export function growthNeeds(state: GameState, cell: Cell): GrowthNeed[] | null {
  const b = cell.building;
  if (!b) return null;
  const adj = adjacentCells(state, cell);
  const count = (kind: string, minLevel = 1): number =>
    adj.filter((c) => isKind(c?.building, kind) && c!.building!.level >= minLevel).length;
  const nearCount = (kind: string, minLevel = 1): number =>
    nearCells(state, cell).filter((c) => isKind(c.building, kind) && c.building!.level >= minLevel).length;
  const n = (label: string, have: number, need = 1): GrowthNeed => ({ label, have, need });

  switch (`${b.kind}${b.level}`) {
    case 'cottage1':
      return hasPolicy(state, 'green-thumb') ? [n('Garden or farm touching', count('garden') + count('farm'))] : [n('Garden touching', count('garden'))];
    case 'cottage2':
      return [n('Market or Orchard touching', count('market') + count('farm', 2)), n('Cottages touching', count('cottage'), count('school') >= 1 ? 1 : 2)];
    case 'market1':
      return [n('Houses within 2 steps', nearCount('cottage', 2), 3)];
    case 'market2':
      return [n('Townhouses within 2 steps', nearCount('cottage', 3), 2)];
    case 'garden1':
      return [n('Houses touching', count('cottage', 2), 2), n('No workshop touching', count('workshop') === 0 ? 1 : 0)];
    case 'garden2':
      return [n('Townhouse touching', count('cottage', 3)), n('Orchard within 2 steps', nearCount('farm', 2))];
    case 'farm1': {
      const wet = adj.some((c) => c === null || c.terrain === 'water') || hasPolicy(state, 'rich-soil');
      return [n('Water touching', wet ? 1 : 0), n('Farm touching', count('farm'))];
    }
    case 'farm2':
      return [n('House touching', count('cottage', 2)), n('Mill within 2 steps', nearCount('workshop', 2))];
    case 'workshop1':
      return [n('Forest touching', adj.filter((c) => c?.terrain === 'forest').length), n('Bazaar within 2 steps', nearCount('market', 2))];
    case 'workshop2':
      return [n('Townhouses (or a Grand Bazaar) touching', count('market', 3) >= 1 ? 2 : count('cottage', 3), 2)];
    case 'fishinghut1':
      return [n('Market touching', count('market'))];
    case 'shrine1':
      return [n('Different kinds touching', new Set(adj.flatMap((c) => (c?.building ? [c.building.kind] : []))).size, 3)];
    case 'granary1':
      return [n('Market within 2 steps', nearCount('market'))];
    case 'pasture1':
      return [n('Farms touching', count('farm'), 2)];
    case 'smithy1':
      return [n('Quarry within 2 steps', nearCount('quarry'))];
    case 'inn1':
      return [n('Bazaar touching', count('market', 2))];
    case 'chapel1':
      return [n('Houses within 2 steps', nearCount('cottage', 2), 4)];
    case 'factory1':
      return [n('Quarry touching', count('quarry'))];
    case 'tenement1':
      return [n('Market within 2 steps', nearCount('market')), n('Factory within 2 steps', nearCount('factory'))];
    case 'reactor1':
      return [n('Isotope Lab within 2 steps', nearCount('isotopelab'))];
    case 'habspire1':
      return [n('Exchange or market within 2 steps', nearCount('exchange') + nearCount('market'))];
    case 'habspire2':
      return [n('Maglev stops here', maglevsAt(state, cell))];
    case 'exchange1':
      return [n('Hab Tower within 2 steps', nearCount('habspire', 2)), n('Rail Station or Maglev Hub within 2 steps', nearCount('railstation') + nearCount('maglevhub'))];
    default:
      return null;
  }
}

/** Does this building meet its growth rule right now? */
export function canGrow(state: GameState, cell: Cell): boolean {
  if (!cell.building || cell.burning !== undefined || isFrozen(state, cell) || isTainted(state, cell)) return false;
  return growthNeeds(state, cell)?.every((x) => x.have >= x.need) ?? false;
}

/**
 * Repeated growth passes. All buildings that qualify in a pass grow together (one level each).
 * A growth in pass n is chain step n and adds n to the growth bonus.
 */
export function resolveGrowth(state: GameState): { state: GameState; events: GameEvent[] } {
  let cells = state.cells;
  let current = state;
  const events: GameEvent[] = [];
  let bonus = 0;
  let grown = 0;
  let pass = 0;
  const reached = { ...(state.stats.reached ?? {}) };

  for (;;) {
    const ready = Object.values(cells).filter((c) => canGrow(current, c));
    if (ready.length === 0) break;
    pass++;
    cells = { ...cells };
    for (const c of ready) {
      const b = c.building!;
      const level = (b.level + 1) as Level;
      cells[`${c.q},${c.r}`] = { ...c, building: { ...b, level } };
      events.push({
        type: 'grew',
        at: { q: c.q, r: c.r },
        kind: b.kind,
        level,
        name: buildingName(b.kind, level),
        chainStep: pass,
      });
      bonus += pass;
      grown++;
      reached[`${b.kind}${level}`] = (reached[`${b.kind}${level}`] ?? 0) + 1;
    }
    current = { ...current, cells };
  }

  if (pass === 0) return { state, events };
  if (pass >= 2) events.push({ type: 'chain', length: pass, bonus });
  const next: GameState = {
    ...current,
    growthBonus: state.growthBonus + bonus,
    stats: {
      ...state.stats,
      grown: state.stats.grown + grown,
      longestChain: Math.max(state.stats.longestChain, pass),
      reached,
    },
  };
  next.score = totalScore(next);
  return { state: next, events };
}
