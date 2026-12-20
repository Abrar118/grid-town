import { adjacentCells, hasPolicy, isKind, nearCells, totalScore } from './scoring';
import { buildingName } from './data';
import type { Cell, GameEvent, GameState, Level } from './types';

/** Does this building meet its growth rule right now? */
export function canGrow(state: GameState, cell: Cell): boolean {
  const b = cell.building;
  if (!b || cell.burning !== undefined) return false;
  const adj = adjacentCells(state, cell);
  const count = (kind: string, minLevel = 1): number =>
    adj.filter((c) => isKind(c?.building, kind) && c!.building!.level >= minLevel).length;

  const nearCount = (kind: string, minLevel = 1): number =>
    nearCells(state, cell).filter((c) => isKind(c.building, kind) && c.building!.level >= minLevel).length;

  switch (b.kind) {
    case 'cottage':
      if (b.level === 1) return count('garden') >= 1 || (hasPolicy(state, 'green-thumb') && count('farm') >= 1);
      if (b.level === 2) {
        const friends = count('school') >= 1 ? 1 : 2;
        return (count('market') >= 1 || count('farm', 2) >= 1) && count('cottage') >= friends;
      }
      return false;
    case 'market':
      if (b.level === 1) return nearCount('cottage', 2) >= 3;
      if (b.level === 2) return nearCount('cottage', 3) >= 2;
      return false;
    case 'garden':
      if (b.level === 1) return count('cottage', 2) >= 2 && count('workshop') === 0;
      if (b.level === 2) return count('cottage', 3) >= 1 && nearCount('farm', 2) >= 1;
      return false;
    case 'farm':
      if (b.level === 1) {
        const wet = adj.some((c) => c === null || c.terrain === 'water') || hasPolicy(state, 'rich-soil');
        return wet && count('farm') >= 1;
      }
      return b.level === 2 && count('cottage', 2) >= 1 && nearCount('workshop', 2) >= 1;
    case 'workshop':
      if (b.level === 1) return adj.some((c) => c?.terrain === 'forest') && nearCount('market', 2) >= 1;
      if (b.level === 2) return count('market', 3) >= 1 || count('cottage', 3) >= 2;
      return false;
    case 'fishinghut':
      return b.level === 1 && count('market') >= 1;
    case 'shrine':
      return b.level === 1 && new Set(adj.flatMap((c) => (c?.building ? [c.building.kind] : []))).size >= 3;
    case 'granary':
      return b.level === 1 && nearCount('market') >= 1;
    case 'pasture':
      return b.level === 1 && count('farm') >= 2;
    case 'smithy':
      return b.level === 1 && nearCount('quarry') >= 1;
    case 'inn':
      return b.level === 1 && count('market', 2) >= 1;
    case 'chapel':
      return b.level === 1 && nearCount('cottage', 2) >= 4;
    case 'factory':
      return b.level === 1 && count('quarry') >= 1;
    case 'tenement':
      return b.level === 1 && nearCount('market') >= 1 && nearCount('factory') >= 1;
    default:
      return false;
  }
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
