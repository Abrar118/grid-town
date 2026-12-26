import { nextRandom } from '../core/rng';
import { LEADERS } from './data';
import { rivalTurn } from './rivals';
import { endTurn } from './turn';
import type { Campaign } from './types';
import { newCampaign } from './world';

/** A lively set of islands for behind the title screen: the computer plays everyone for some turns. */
export function grownWorld(seed: number, turns: number): Campaign {
  let c = newCampaign(seed, 'calm');
  let rng = seed;
  const rand = (): number => {
    const [v, next] = nextRandom(rng);
    rng = next;
    return v;
  };
  while (c.turn < turns && c.phase === 'playing') {
    const d = structuredClone(c);
    d.offers = [];
    rivalTurn(d, 0, [], rand, { ...LEADERS.suri, trade: 1, learn: 0.8 }, true);
    c = endTurn(d).c;
  }
  return c;
}
