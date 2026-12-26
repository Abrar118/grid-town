import type { BuildingKind } from '../core/types';
import type { BoonId, Difficulty, LeaderId, OfferKind, Res, Stance, Store } from './types';

export const RESOURCES: Res[] = ['food', 'wood', 'goods', 'coins', 'ideas'];
export const RES_NAMES: Record<Res, string> = { food: 'Food', wood: 'Wood', goods: 'Goods', coins: 'Coins', ideas: 'Ideas' };
/** What one unit is worth when trading; `wants` and `sells` shift it. */
export const RES_VALUE: Record<Res, number> = { food: 1, wood: 1.5, goods: 3, coins: 1, ideas: 4 };
/** Resources that go on ships and into gifts. */
export const CARGO: Res[] = ['food', 'wood', 'goods', 'coins'];

export const LAST_TURN = 60;
export const TURNS_PER_SEASON = 5;
export const GROW_AT = 4;
export const BEACON_AGE = 4;
export const BEACON_PARTS = 5;
export const BEACON_COST: Partial<Store> = { wood: 40, goods: 30, coins: 40, ideas: 20 };
export const START: Store = { food: 24, wood: 30, goods: 4, coins: 20, ideas: 0 };
/** Ideas needed to enter each age. */
export const AGE_COST = [0, 22, 60, 125, 210, 330, 1200];
export const SOLDIER_COST: Partial<Store> = { wood: 4, coins: 4 };
export const TRADER_COST: Partial<Store> = { wood: 12, coins: 6 };
export const WARSHIP_COST: Partial<Store> = { wood: 18, coins: 10 };
export const SOLDIERS_PER_SHIP = 4;
/** Relation needed for an alliance. */
export const ALLY_AT = 70;
/** Below this an island will not trade. */
export const TRADE_AT = -20;
export const FREEDOM_COST = 60;

export interface JobInfo {
  /** What a worker here is called; absent when nobody works here. */
  job?: string;
  /** Workers by level. */
  slots?: number[];
  /** Made by each worker each turn at an ordinary spot. */
  makes?: Partial<Store>;
  /** People who can live here, by level. */
  homes?: number[];
  /** Joy for the whole island, by level. */
  joy?: number[];
  /** Defence per worker. */
  guard?: number;
  cost: Partial<Store>;
  /** One line for the build card. */
  text: string;
}

export const JOBS: Record<BuildingKind, JobInfo> = {
  cottage: { homes: [3, 5, 8], cost: { wood: 6 }, text: 'Room for 3 people. Improve it for more.' },
  tenement: { homes: [8, 12], joy: [-3, -3], cost: { wood: 20, coins: 8 }, text: 'Room for 8 people, but a bit gloomy.' },
  farm: { job: 'Farmer', slots: [2, 3, 4], makes: { food: 3 }, cost: { wood: 6 }, text: 'Farmers grow food. Best by water and other farms.' },
  fishinghut: { job: 'Fisher', slots: [2, 3], makes: { food: 3 }, cost: { wood: 5 }, text: 'Fishers bring in food. Sand by the sea.' },
  pasture: { job: 'Herder', slots: [2, 3], makes: { food: 2, coins: 1 }, cost: { wood: 8 }, text: 'Herders make food and a little money.' },
  granary: { job: 'Steward', slots: [1, 2], makes: { food: 4 }, cost: { wood: 10 }, text: 'Stewards save food that would spoil.' },
  windmill: { job: 'Miller', slots: [2], makes: { food: 5 }, cost: { wood: 16, coins: 6 }, text: 'Millers turn grain into plenty of food.' },
  workshop: { job: 'Carpenter', slots: [2, 3, 4], makes: { wood: 3 }, joy: [-1, -2, -2], cost: { wood: 6 }, text: 'Carpenters make wood. Best by a forest.' },
  quarry: { job: 'Miner', slots: [3], makes: { wood: 4 }, cost: { wood: 10 }, text: 'Miners cut stone, which counts as wood.' },
  potter: { job: 'Potter', slots: [2], makes: { goods: 2 }, cost: { wood: 10 }, text: 'Potters make goods to sell.' },
  smithy: { job: 'Smith', slots: [2, 3], makes: { goods: 2 }, joy: [-1, -2], cost: { wood: 14, coins: 4 }, text: 'Smiths make goods and stronger soldiers.' },
  factory: { job: 'Worker', slots: [4, 6], makes: { goods: 3 }, joy: [-6, -8], cost: { wood: 28, coins: 16 }, text: 'Lots of goods, and lots of smoke.' },
  market: { job: 'Merchant', slots: [1, 2, 3], makes: { coins: 4 }, cost: { wood: 8 }, text: 'Merchants earn coins. Best among homes.' },
  teahouse: { job: 'Host', slots: [1], makes: { coins: 3 }, joy: [4], cost: { wood: 10 }, text: 'Earns coins and lifts spirits.' },
  inn: { job: 'Host', slots: [2, 3], makes: { coins: 4 }, joy: [3, 4], cost: { wood: 14, coins: 4 }, text: 'Hosts earn coins from travellers.' },
  harbor: { job: 'Docker', slots: [2], makes: { coins: 5 }, cost: { wood: 18, coins: 8 }, text: 'Room for 2 more ships, and dock fees.' },
  railstation: { job: 'Driver', slots: [2], makes: { coins: 7 }, cost: { wood: 26, coins: 12 }, text: 'Drivers earn a lot of coins.' },
  shrine: { job: 'Priest', slots: [1, 2], makes: { ideas: 2 }, joy: [3, 5], cost: { wood: 8 }, text: 'Priests have ideas and calm people.' },
  chapel: { job: 'Priest', slots: [2, 3], makes: { ideas: 3 }, joy: [5, 8], cost: { wood: 18, coins: 6 }, text: 'Ideas and joy for the whole island.' },
  school: { job: 'Teacher', slots: [3], makes: { ideas: 3 }, cost: { wood: 18, coins: 8 }, text: 'Teachers have the most ideas.' },
  solar: { job: 'Engineer', slots: [2], makes: { ideas: 4, coins: 3 }, cost: { wood: 26, coins: 18 }, text: 'Engineers make ideas and money.' },
  watchtower: { job: 'Guard', slots: [1], guard: 5, cost: { wood: 10 }, text: 'A guard here helps defend the island.' },
  castle: { job: 'Captain', slots: [2], guard: 9, joy: [2], cost: { wood: 36, coins: 16 }, text: 'Strong walls. Two captains hold them.' },
  lighthouse: { job: 'Keeper', slots: [1], makes: { coins: 2 }, cost: { wood: 12 }, text: 'Your trade ships sail faster.' },
  garden: { joy: [5, 8, 12], cost: { wood: 4 }, text: 'Everyone is happier. Nobody needs to work here.' },
  well: { joy: [3], cost: { wood: 4 }, text: 'Fresh water makes people happier.' },
  park: { joy: [10], cost: { wood: 12, coins: 8 }, text: 'A big green space for everyone.' },
  hospital: { job: 'Doctor', slots: [2], joy: [6], cost: { wood: 22, coins: 14 }, text: 'Wounds heal twice as fast.' },
  coalplant: { job: 'Stoker', slots: [2], makes: { goods: 2 }, joy: [-4], cost: { wood: 24, coins: 12 }, text: 'Makes 4 power and smoky goods.' },
  hydro: { job: 'Engineer', slots: [1], makes: { coins: 3 }, cost: { wood: 28, coins: 14 }, text: 'Makes 1 power per touching water or sea.' },
  reactor: { job: 'Engineer', slots: [2, 3], makes: { ideas: 4, coins: 4 }, joy: [-3, -3], cost: { wood: 40, goods: 20, coins: 30 }, text: 'Huge power. Needs a Cask Yard or Deep Vault.' },
  caskyard: { joy: [-1], cost: { wood: 14, coins: 8 }, text: 'Holds waste for 2 reactors.' },
  vault: { cost: { wood: 30, goods: 20, coins: 20 }, text: 'By a mountain. Holds waste for 6 reactors.' },
  isotopelab: { job: 'Scientist', slots: [3], makes: { ideas: 6 }, cost: { wood: 30, goods: 10, coins: 20 }, text: 'Lots of ideas. Wounds heal twice as fast.' },
  shelter: { guard: 4, cost: { wood: 16, goods: 6 }, text: 'Adds 4 defence with no worker. Stops leaks nearby.' },
  habspire: { homes: [14, 20, 28], cost: { wood: 32, goods: 14, coins: 16 }, text: 'Room for 14 people. Uses power.' },
  exchange: { job: 'Broker', slots: [3, 5], makes: { coins: 8 }, cost: { wood: 30, goods: 12, coins: 20 }, text: 'Brokers earn lots of coins. Uses power.' },
  skyfarm: { job: 'Grower', slots: [3], makes: { food: 9 }, cost: { wood: 28, goods: 8, coins: 14 }, text: 'Growers make lots of food. Uses power.' },
  maglevhub: { job: 'Driver', slots: [2], makes: { coins: 9 }, cost: { wood: 34, goods: 16, coins: 24 }, text: 'Trade trips take 1 less turn. Uses power.' },
  megacity: { cost: {}, text: 'Not built in the campaign.' },
};

/** Tabs of the build bar. */
export const BUILD_TABS: { id: string; name: string; kinds: BuildingKind[] }[] = [
  { id: 'live', name: 'Homes and joy', kinds: ['cottage', 'tenement', 'habspire', 'garden', 'well', 'park', 'hospital', 'shelter'] },
  { id: 'food', name: 'Food', kinds: ['farm', 'fishinghut', 'pasture', 'granary', 'windmill', 'skyfarm'] },
  { id: 'make', name: 'Wood and goods', kinds: ['workshop', 'quarry', 'potter', 'smithy', 'factory'] },
  { id: 'money', name: 'Money', kinds: ['market', 'teahouse', 'inn', 'lighthouse', 'harbor', 'railstation', 'exchange', 'maglevhub'] },
  { id: 'learn', name: 'Ideas', kinds: ['shrine', 'school', 'chapel', 'isotopelab'] },
  { id: 'power', name: 'Power', kinds: ['coalplant', 'hydro', 'reactor', 'caskyard', 'vault', 'solar'] },
  { id: 'guard', name: 'Defence', kinds: ['watchtower', 'castle'] },
];

export const HALL_KIND: BuildingKind = 'inn';
export const HALL_INFO = { name: 'Town Hall', homes: 5, makes: { coins: 2, ideas: 1 } as Partial<Store>, guard: 3 };

export const BOONS: Record<BoonId, { name: string; text: string }> = {
  harvest: { name: 'Harvest songs', text: 'Farmers, fishers, herders and millers each make 1 more food.' },
  timber: { name: 'Sharp saws', text: 'Carpenters and miners each make 1 more wood.' },
  guilds: { name: 'Craft guilds', text: 'Potters, smiths and factory workers each make 1 more goods.' },
  bazaar: { name: 'Bazaar days', text: 'Merchants and hosts each earn 1 more coin.' },
  academy: { name: 'Night lessons', text: 'Priests and teachers each have 1 more idea.' },
  festivals: { name: 'Festivals', text: 'Joy goes up by 12 for good.' },
  shipwrights: { name: 'Shipwrights', text: 'Ships cost half, and trade trips are a turn shorter.' },
  militia: { name: 'Town militia', text: 'Your island defends itself with 8 more strength.' },
  drill: { name: 'Morning drill', text: 'Your soldiers are a quarter stronger.' },
  charm: { name: 'Warm words', text: 'Gifts and envoys count half as much again.' },
};

export const STANCES: Record<Stance, { name: string; beats: Stance; text: string }> = {
  charge: { name: 'Charge', beats: 'archers', text: 'Beats archers, breaks on shields.' },
  shields: { name: 'Shield wall', beats: 'charge', text: 'Beats a charge, weak to archers.' },
  archers: { name: 'Archers', beats: 'shields', text: 'Beat shields, weak to a charge.' },
};

export interface LeaderInfo {
  id: LeaderId;
  name: string;
  title: string;
  island: string;
  color: number;
  css: string;
  /** What kind of ruler this is, in one line. */
  text: string;
  /** Relation to the player at the start, and what it drifts back to. */
  mood: number;
  stance: Stance;
  /** 0..1: how eager to raid, trade, learn and make friends. */
  war: number;
  /** Strength of this leader's soldiers compared with anyone else's. */
  might?: number;
  trade: number;
  learn: number;
  friend: number;
}

export const LEADERS: Record<LeaderId, LeaderInfo> = {
  you: { id: 'you', name: 'You', title: 'Mayor', island: 'Haven', color: 0x2c9a94, css: '#2c9a94', text: 'Your own town.', mood: 0, stance: 'shields', war: 0, trade: 0, learn: 0, friend: 0 },
  maren: { id: 'maren', name: 'Queen Maren', title: 'Queen of Saltmere', island: 'Saltmere', color: 0xe0a52e, css: '#c48a1c', text: 'Loves trade. A good deal wins her over.', mood: 10, stance: 'archers', war: 0.25, trade: 1, learn: 0.5, friend: 0.6 },
  brakk: { id: 'brakk', name: 'Warlord Brakk', title: 'Warlord of Ironhold', island: 'Ironhold', color: 0xb8402f, css: '#b8402f', text: 'Raids the weak and respects the strong. His soldiers hit a third harder.', mood: -30, stance: 'charge', war: 1, might: 1.35, trade: 0.3, learn: 0.2, friend: 0.1 },
  suri: { id: 'suri', name: 'Elder Suri', title: 'Elder of Fernhollow', island: 'Fernhollow', color: 0x5b9a3c, css: '#4c8a2e', text: 'Patient and kind. Remembers every gift.', mood: 20, stance: 'shields', war: 0.1, trade: 0.6, learn: 0.4, friend: 1 },
  olin: { id: 'olin', name: 'Master Olin', title: 'Master of Highspire', island: 'Highspire', color: 0x7a5bb5, css: '#7a5bb5', text: 'Races for new ideas, and for the Great Beacon.', mood: 0, stance: 'archers', war: 0.3, trade: 0.5, learn: 1, friend: 0.4 },
};
/** How two leaders feel about each other when nothing happens. Nobody likes a raider. */
export function baseMood(a: LeaderId, b: LeaderId): number {
  const [x, y] = [LEADERS[a], LEADERS[b]];
  if (a === 'you' || b === 'you') return x.mood + y.mood;
  return x.war > 0.6 || y.war > 0.6 ? -30 : Math.round((x.mood + y.mood) / 2);
}
/** Factions in order: the player, then the rivals clockwise from the top left. */
export const FACTION_LEADERS: LeaderId[] = ['you', 'maren', 'brakk', 'suri', 'olin'];

export const DIFFICULTIES: Record<Difficulty, { name: string; text: string; rivalYield: number; warFrom: number; playerStart: number; beaconPace: number; beaconFrom: number; daring: number }> = {
  calm: { name: 'Calm', text: 'Rivals are slow and seldom attack.', rivalYield: 0.8, warFrom: 16, playerStart: 1.4, beaconPace: 4, beaconFrom: 46, daring: 0.5 },
  normal: { name: 'Normal', text: 'A fair race. Expect raids.', rivalYield: 1, warFrom: 11, playerStart: 1.25, beaconPace: 4, beaconFrom: 44, daring: 0.28 },
  fierce: { name: 'Fierce', text: 'Rivals grow fast and fight often.', rivalYield: 1.25, warFrom: 8, playerStart: 1, beaconPace: 3, beaconFrom: 36, daring: 0.22 },
};

export const OFFER_TITLES: Record<OfferKind, string> = {
  tribute: 'A demand', trade: 'A trade offer', alliance: 'An offer of friendship', peace: 'A white flag', gift: 'A gift', help: 'A call for help', settlers: 'Boat people', festival: 'A festival',
};

export const NAMES = [
  'Ada', 'Bram', 'Cleo', 'Dov', 'Elin', 'Finn', 'Gita', 'Hugo', 'Iris', 'Jun', 'Kaya', 'Lars', 'Mina', 'Nils', 'Opal', 'Pax', 'Quin', 'Rosa', 'Sami', 'Tova',
  'Uma', 'Vito', 'Wila', 'Xavi', 'Yara', 'Zeno', 'Anya', 'Bodhi', 'Cato', 'Dalia', 'Emre', 'Freya', 'Goran', 'Hana', 'Igor', 'Jaya', 'Kofi', 'Lena', 'Milo', 'Nadia',
  'Otto', 'Priya', 'Remy', 'Sana', 'Teo', 'Ulla', 'Vera', 'Wes', 'Yusuf', 'Zara', 'Aldo', 'Bibi', 'Cyra', 'Dario', 'Esme', 'Farid', 'Greta', 'Hedy', 'Ivo', 'Jade',
];
