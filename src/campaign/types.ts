// Campaign mode: five islands, each with its own town, people, ships and leader. Pure rules, no DOM and no three.js.
import type { BuildingKind, Cell, CellKey, Hex } from '../core/types';

/** `wood` also stands for stone: everything needed to build. */
export type Res = 'food' | 'wood' | 'goods' | 'coins' | 'ideas';
export type Store = Record<Res, number>;

/** Index into Campaign.factions; 0 is the player. Also the islandId of the faction's land. */
export type FactionId = number;
export type LeaderId = 'you' | 'maren' | 'brakk' | 'suri' | 'olin';
export type Difficulty = 'calm' | 'normal' | 'fierce';

/** Charge beats archers, archers beat shields, shields beat charge. */
export type Stance = 'charge' | 'shields' | 'archers';
export type Aim = 'raid' | 'conquer';

/** What a person does. `away` soldiers are on a raid. */
export type Duty =
  | { type: 'idle' }
  | { type: 'work'; at: CellKey }
  | { type: 'soldier' }
  | { type: 'sailor'; route: number }
  | { type: 'envoy'; to: FactionId }
  | { type: 'away'; raid: number };

export interface Person {
  id: number;
  name: string;
  /** Seed for looks (skin, hair, clothes). */
  look: number;
  duty: Duty;
  /** The trade they have practised, and turns spent in it. A new trade starts from zero. */
  trade?: BuildingKind | 'soldier' | 'envoy' | 'sailor';
  xp: number;
  /** Turns until a wound heals; they rest meanwhile. */
  hurt?: number;
}

export type BoonId =
  | 'harvest' | 'timber' | 'guilds' | 'bazaar' | 'academy' | 'festivals' | 'shipwrights' | 'militia' | 'drill' | 'charm';

export interface Faction {
  id: FactionId;
  leader: LeaderId;
  store: Store;
  /** 0 (stone) to 6 (nuclear), index into AGES. */
  age: number;
  boons: BoonId[];
  /** Hex of the Town Hall. */
  hall: CellKey;
  people: Person[];
  /** 0..100. */
  joy: number;
  /** Fills up while there is room and food; at GROW_AT a new person arrives. */
  growth: number;
  traders: number;
  warships: number;
  /** How the home guard fights. */
  stance: Stance;
  /** -100..100 toward each other faction, by id. */
  relations: number[];
  war: FactionId[];
  allies: FactionId[];
  /** Set once conquered: pays tribute to this faction. */
  overlord?: FactionId;
  /** This season this island pays more for `wants` and sells `sells` cheaply. */
  wants: Res;
  sells: Res;
  /** Finished parts of the Great Beacon, 0..BEACON_PARTS. */
  beacon: number;
  /** Turn the last Beacon part was finished (one part per turn). */
  beaconTurn?: number;
  /** Extra joy from a festival or a victory; fades by 2 each turn. */
  cheer: number;
  landBought: number;
  /** One gift or talk per island and turn: the ids already spoken to this turn. */
  talked: FactionId[];
  /** Gifts sent to each island this season: more of them count for less. */
  gifts: number[];
}

/** A trader sailing back and forth until it is called home. */
export interface Route {
  id: number;
  owner: FactionId;
  to: FactionId;
  give: Res;
  get: Res;
  /** Turns until the cargo is swapped again. */
  due: number;
  trips: number;
}

/** Soldiers at sea. They fight on arrival and sail home with what they took. */
export interface Raid {
  id: number;
  owner: FactionId;
  to: FactionId;
  aim: Aim;
  stance: Stance;
  soldiers: number[];
  ships: number;
  /** Turns left on this leg, of `turns`. */
  left: number;
  turns: number;
  returning?: boolean;
  loot?: Partial<Store>;
}

export interface BattleRound {
  attackersLost: number;
  defendersLost: number;
}

export interface BattleReport {
  attacker: FactionId;
  defender: FactionId;
  aim: Aim;
  /** Shore hex where they land. */
  at: Hex;
  attackers: number;
  defenders: number;
  /** Strength of towers and walls. */
  guard: number;
  attackerStance: Stance;
  defenderStance: Stance;
  rounds: BattleRound[];
  won: boolean;
  /** Taken by the attacker. */
  loot: Partial<Store>;
  /** Building set on fire. */
  burned?: Hex;
  conquered?: boolean;
}

export type OfferKind = 'tribute' | 'trade' | 'alliance' | 'peace' | 'gift' | 'help' | 'settlers' | 'festival';

/** A leader (or an event) asks the player something. Answer with { type: 'answer' }. */
export interface Offer {
  id: number;
  from: FactionId;
  kind: OfferKind;
  text: string;
  options: { label: string; hint: string }[];
  /** Kind-specific numbers (amounts, a third faction). */
  amount: number;
  about?: FactionId;
}

export interface LogEntry {
  turn: number;
  text: string;
  tone: 'good' | 'bad' | 'info';
  /** Faction the news is about, for its colour. */
  about?: FactionId;
}

export type Outcome = 'united' | 'beacon' | 'points' | 'lost-beacon' | 'lost-points';

export interface Campaign {
  version: 1;
  seed: number;
  rng: number;
  difficulty: Difficulty;
  /** 1-based. */
  turn: number;
  /** All islands; islandId = faction id. */
  cells: Record<CellKey, Cell>;
  /** Buildings that burned: no work until repaired. */
  damaged: CellKey[];
  factions: Faction[];
  routes: Route[];
  raids: Raid[];
  offers: Offer[];
  /** Newest last, at most 60. */
  log: LogEntry[];
  phase: 'playing' | 'won' | 'lost';
  outcome?: Outcome;
  /** Turn of the last raid on the player, so attacks never come back to back. */
  lastRaid: number;
  nextId: number;
}

/** Everything a leader can do. The player and the rivals use the same actions and pay the same prices. */
export type Action =
  | { type: 'build'; kind: BuildingKind; at: Hex }
  | { type: 'improve'; at: Hex }
  | { type: 'repair'; at: Hex }
  | { type: 'remove'; at: Hex }
  | { type: 'claim'; at: Hex }
  | { type: 'assign'; person: number; duty: { type: 'idle' } | { type: 'work'; at: CellKey } | { type: 'soldier' } | { type: 'envoy'; to: FactionId } }
  /** Sends every idle person to the most useful free job. */
  | { type: 'autoAssign' }
  | { type: 'ship'; kind: 'trader' | 'warship' }
  | { type: 'route'; to: FactionId; give: Res; get: Res }
  | { type: 'endRoute'; id: number }
  | { type: 'gift'; to: FactionId; res: Res }
  | { type: 'ally'; to: FactionId }
  | { type: 'demand'; to: FactionId }
  | { type: 'war'; to: FactionId }
  | { type: 'peace'; to: FactionId }
  | { type: 'raid'; to: FactionId; aim: Aim; stance: Stance; soldiers: number[] }
  | { type: 'stance'; stance: Stance }
  | { type: 'free' }
  | { type: 'age'; boon: BoonId }
  | { type: 'beacon' }
  | { type: 'answer'; offer: number; option: number };

export type CampaignEvent =
  | { type: 'built'; at: Hex; kind: BuildingKind; faction: FactionId }
  | { type: 'improved'; at: Hex; kind: BuildingKind; faction: FactionId }
  | { type: 'claimed'; at: Hex; faction: FactionId }
  | { type: 'income'; gains: Store }
  | { type: 'arrived'; person: number; name: string }
  | { type: 'left'; name: string }
  | { type: 'ageUp'; faction: FactionId; age: number }
  | { type: 'cargo'; route: number; gave: number; got: number; give: Res; get: Res }
  | { type: 'sails'; raid: number }
  | { type: 'battle'; report: BattleReport }
  | { type: 'beaconPart'; faction: FactionId; parts: number }
  | { type: 'news'; entry: LogEntry }
  | { type: 'over'; outcome: Outcome };

export interface ActResult {
  c: Campaign;
  events: CampaignEvent[];
}
