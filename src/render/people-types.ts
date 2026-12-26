// What the renderer needs to know about people, ships, flags and battles in Campaign mode. No three.js here.
import type { Hex } from '../core/types';

export type Hat = 'none' | 'straw' | 'cap' | 'helmet' | 'hood' | 'sailor' | 'hardhat' | 'scholar';
export type Tool = 'none' | 'hoe' | 'hammer' | 'rod' | 'basket' | 'spear' | 'book';

export interface PersonLook {
  skin: number;
  hair: number;
  /** 0 short, 1 long, 2 bun, 3 bald. */
  hairStyle: 0 | 1 | 2 | 3;
  shirt: number;
  trousers: number;
  hat: Hat;
  tool: Tool;
}

/** One named resident. `work` null: they stroll near home. `home` and `work` are hexes on the same island. */
export interface PersonView {
  id: number;
  look: PersonLook;
  home: Hex;
  work: Hex | null;
  /** Soldiers stand guard at `work` (or beside home) instead of commuting. */
  guard?: boolean;
}

export interface BoatView {
  id: string;
  kind: 'trader' | 'warship';
  /** Sail and flag colour. */
  color: number;
  /** Land hexes the boat sails between. */
  from: Hex;
  to: Hex;
  /** 'loop' sails back and forth all the time; a number 0..1 is how far along the way it is (it glides to a new value). */
  at: 'loop' | number;
  /** Sailing from `to` back to `from`. */
  back?: boolean;
}

export interface FlagView {
  at: Hex;
  color: number;
  /** Second colour once conquered: the overlord's. */
  over?: number;
}

export interface BattleView {
  /** Shore hex where they land. */
  at: Hex;
  /** Where the attackers come from. */
  from: Hex;
  attackerColor: number;
  defenderColor: number;
  attackers: number;
  defenders: number;
  rounds: { attackersLost: number; defendersLost: number }[];
  won: boolean;
}
