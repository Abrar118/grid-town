import { LEVEL_TUNING } from './level-tuning';
import { RIDDLES } from './riddles';
import type { AgeId, BuildingKind, Level, MarvelId, StormId, Way } from './types';

export type IslandFlavour = 'balanced' | 'coast' | 'mountain' | 'pond';
/** Outline of a single-island map. */
export type IslandShape = 'round' | 'crescent' | 'atoll' | 'hourglass' | 'star' | 'ridge';

export interface IslandSpec {
  /** Number of islands (1..4). */
  count: 1 | 2 | 3 | 4;
  /** Radius of each island (index 0 = home island). */
  radii: number[];
  /** Sea hex gaps between islands (informational & validated). */
  gaps: number[];
  /** 'bridge' = all islands reachable by 1-3 sea hex bridges; 'ship' = ship-only gaps (4+); 'mixed' = both. */
  connection: 'none' | 'bridge' | 'ship' | 'mixed';
  /** Optional terrain flavour bias. */
  flavour?: IslandFlavour;
  /** Only for maps with one island (default round). */
  shape?: IslandShape;
  /** Extra generator requirements for objective achievability. */
  needHarbor?: boolean;
  needMountain?: boolean;
  needSand?: number;
  needPond?: boolean;
  needForest?: boolean;
}

export type ObjectiveCondition =
  | { type: 'score'; amount: number }
  | { type: 'buildCount'; kind: BuildingKind; count: number; minLevel?: Level }
  | { type: 'connectAll' }
  | { type: 'connectN'; count: number }
  | { type: 'minBridges'; count: number }
  | { type: 'shipRoutes'; count: number }
  | { type: 'kindOnEachIsland'; kind: BuildingKind; connectedOnly?: boolean }
  | { type: 'surviveHazard'; hazard: 'fire' | 'flood' | 'both' }
  | { type: 'distinctKinds'; count: number }
  | { type: 'coins'; amount: number }
  | { type: 'noCottageDrop' }
  | { type: 'noSmokeOnCottages' }
  | { type: 'noKind'; kind: BuildingKind }
  | { type: 'allAges' }
  | { type: 'grow'; count: number }
  | { type: 'chain'; length: number }
  | { type: 'districts'; count: number }
  | { type: 'wishes'; count: number }
  | { type: 'calmStorm' }
  | { type: 'maglevs'; count: number }
  | { type: 'poweredAtEnd' }
  | { type: 'noLeak' }
  | { type: 'ways'; way: Way; count: number };

/** A riddle: the whole hand is known from the start, nothing is random and one good answer is stored. */
export interface RiddleDef {
  seed: number;
  hand: BuildingKind[];
  /** The stored answer: hand kinds and hexes in order. Reaches 3 stars (checked in tests). */
  answer: [BuildingKind, number, number][];
}

export type SpeakerId = 'archivist' | 'architect' | 'pip' | 'oda' | 'wren';
export type Mood = 'neutral' | 'happy' | 'worried' | 'surprised';

export interface DialogueLine {
  speaker: SpeakerId;
  text: string;
  mood?: Mood;
}

export interface ChapterInfo {
  id: number;
  age: AgeId;
  name: string;
  opening: DialogueLine[];
  closing: DialogueLine[];
}

export interface LevelDef {
  id: number;
  name: string;
  age: AgeId;
  chapter: number;
  /** 0 = Spring, 1 = Summer, 2 = Monsoon, 3 = Winter. */
  startSeason: number;
  islands: IslandSpec;
  objective: ObjectiveCondition[];
  /** Score to reach by the end of each season (one season for a riddle). */
  seasonTargets: number[];
  /** Minimum score for 1, 2, 3 stars (index 0 = the last season target). */
  starThresholds: [number, number, number];
  /** Starting coins (small boost for bridge levels so players can bridge early if needed). */
  startCoins?: number;
  boss?: boolean;
  /** Turns per season (default 8). */
  turns?: number;
  /** Special hexes on the map, scattered from the seed. */
  marvels?: MarvelId[];
  /** The chapter boss that strikes this level, and its strength. */
  storm?: { id: StormId; hp: number };
  riddle?: RiddleDef;
  /** Riddles: the level that opens it. */
  after?: number;
  /** Islands this level is played on, each proven winnable (tests/levels-solvable-*.test.ts). */
  seeds?: number[];
  /** Short 1–2 sentence summary shown on the level briefing card. */
  summary: string;
  intro: DialogueLine[];
  outro: DialogueLine[];
}

const d = (speaker: SpeakerId, text: string, mood?: Mood): DialogueLine =>
  mood ? { speaker, text, mood } : { speaker, text };

const mk = (
  id: number,
  name: string,
  age: AgeId,
  chapter: number,
  startSeason: number,
  islands: IslandSpec,
  objective: ObjectiveCondition[],
  summary: string,
  intro: DialogueLine[],
  outro: DialogueLine[],
  extra: Pick<LevelDef, 'boss' | 'startCoins' | 'turns' | 'marvels' | 'storm'> = {},
): LevelDef => ({
  id,
  name,
  age,
  chapter,
  startSeason,
  islands,
  objective,
  seasonTargets: LEVEL_TUNING[id].targets,
  starThresholds: LEVEL_TUNING[id].stars,
  seeds: LEVEL_TUNING[id].seeds,
  ...(extra.boss ? { boss: true } : {}),
  ...(extra.startCoins ? { startCoins: extra.startCoins } : {}),
  ...(extra.turns ? { turns: extra.turns } : {}),
  ...(extra.marvels ? { marvels: extra.marvels } : {}),
  ...(extra.storm ? { storm: extra.storm } : {}),
  summary,
  intro,
  outro,
});

export const CHAPTERS: ChapterInfo[] = [
  {
    id: 1,
    age: 'stone',
    name: 'Ashore',
    opening: [
      d('archivist', 'The Long Storm has passed at last, leaving driftwood and startled gulls upon quiet sand.', 'neutral'),
      d('pip', 'Ooh, my boots are full of seawater! Wait — is everyone else from our fleet still out there?', 'worried'),
      d('archivist', 'I fear the squall scattered our ships far beyond the horizon, young Pip.', 'worried'),
      d('architect', 'Are we truly alone on this rock?', 'neutral'),
      d('archivist', 'Not if the old legend speaks true. I kept my ink dry through the gale, and the chronicle remembers a promise.', 'neutral'),
      d('pip', 'A legend? Tell us!', 'surprised'),
      d('archivist', 'Unite these scattered shores, relight the Great Beacon, and the lost fleet will find its way home.', 'happy'),
      d('architect', 'Then we start with shelter. One lantern at a time.', 'happy'),
    ],
    closing: [
      d('pip', 'Look at the Temple smoke! It curls straight up into the dusk like a cozy scarf.', 'happy'),
      d('archivist', 'Steady and warm. Our hands still remember how to make a place feel like home.', 'happy'),
      d('pip', 'Wait—stop everything! Did something just blink across the channel?', 'surprised'),
      d('architect', 'A lantern on the far shore. Someone else rode out the storm.', 'surprised'),
      d('archivist', 'For the first time since the Long Storm, another island has answered our light.', 'happy'),
      d('pip', 'Do you think they have dry socks? And snacks?', 'happy'),
      d('archivist', 'Only one way to find out, little builder. Tomorrow we look to the water.', 'neutral'),
    ],
  },
  {
    id: 2,
    age: 'bronze',
    name: 'Across the Water',
    opening: [
      d('pip', 'Our carpenters shaped bronze adzes! Look how shiny this one is—you could toast bread on it!', 'happy'),
      d('archivist', 'Careful with that edge, Pip. Bronze is for stout planks and bridges, not breakfast.', 'neutral'),
      d('architect', 'The eastern islet is close. One short span and we can walk right across.', 'neutral'),
      d('oda', 'Ahoy there! Hold your hammers—are you the folks who lit that temple fire?', 'surprised'),
      d('pip', 'Whoa! Who is that waving from the rocks?', 'surprised'),
      d('oda', 'Name is Oda, mayor of the twin islet—well, mayor of me, two goats, and a very stubborn plum tree.', 'happy'),
      d('archivist', 'Welcome, Mayor Oda! Our people washed ashore after the Long Storm.', 'happy'),
      d('oda', 'Then build a bridge already! My soil is dark and rich, and my goats are terrible conversationalists.', 'happy'),
    ],
    closing: [
      d('oda', 'Listen to that—footsteps drumming over timber planks like a kettle drum!', 'happy'),
      d('pip', 'Three shores, one bridge song! I even painted a gull on the middle railing.', 'happy'),
      d('architect', 'Every island feels lighter when we share the tide.', 'happy'),
      d('archivist', 'Bronze lanterns shimmer along the water, marking a road where once there was only a wall.', 'neutral'),
      d('oda', 'First mug of warm cider is on me tonight. After that, the goat committee insists on honey bread.', 'happy'),
      d('pip', 'Best committee ever!', 'happy'),
    ],
  },
  {
    id: 3,
    age: 'iron',
    name: 'Fire and Stone',
    opening: [
      d('archivist', 'The higher peaks hold dark seams of iron and stubborn rock, ready for careful hands.', 'neutral'),
      d('oda', 'Good iron means stronger bolts for our bridges. Sea spray chews through plain pegs in a year.', 'neutral'),
      d('pip', 'Can I pump the bellows? I promise I will not melt the tea kettle again!', 'happy'),
      d('archivist', 'With forge and quarry comes a sharper risk, Architect: summer embers drift easily across dry timber.', 'worried'),
      d('architect', 'We will keep watchtowers close and buckets fuller.', 'neutral'),
      d('oda', 'Smart thinking. A cozy fire belongs in a hearth, never on a shingle roof.', 'neutral'),
    ],
    closing: [
      d('oda', 'Not a single beam shifted in that swell! Iron bolts bite deep into oak.', 'happy'),
      d('pip', 'Even the oldest smith smiled at us today. A whole half-smile! That is a record!', 'surprised'),
      d('archivist', 'Stone walls stand stout against the dry wind, and every bridge holds fast against the tide.', 'happy'),
      d('architect', 'We are building things meant to outlast the next storm.', 'neutral'),
      d('archivist', 'Quietly, steadily, our archipelago begins to remember what it once was.', 'happy'),
    ],
  },
  {
    id: 4,
    age: 'medieval',
    name: 'The Crown of Islands',
    opening: [
      d('archivist', 'Four islands lie within reach of our banners now, each waiting for its guild and bell tower.', 'neutral'),
      d('pip', 'Four! Does that mean we need a really big banner? Or maybe a crown?', 'surprised'),
      d('oda', 'A crown of rooftops and warm lanterns suits us better than gold, lad.', 'happy'),
      d('architect', 'A place worth keeping—for the people here now, and the ones still coming home.', 'neutral'),
      d('archivist', 'Well spoken, Architect. Turn these coves into a realm the chronicle will sing of for ages.', 'happy'),
      d('pip', 'Ooh, I will polish the bells so loud the crabs will hum along!', 'happy'),
    ],
    closing: [
      d('pip', 'Did you hear the Great Hall bells? They echoed off all four hills at once!', 'happy'),
      d('oda', 'And the children are racing between townhouses with sticky fingers full of honey cakes.', 'happy'),
      d('archivist', 'We are no longer castaways waiting for rescue. We are a kingdom with a hearth wide enough for all.', 'happy'),
      d('architect', 'Still—the Beacon is not lit yet.', 'neutral'),
      d('archivist', 'True. Beyond these inner bays lie wider channels where no timber bridge can reach.', 'neutral'),
      d('oda', 'Then next season, we learn to sail.', 'happy'),
    ],
  },
  {
    id: 5,
    age: 'industrial',
    name: 'Smoke and Sails',
    opening: [
      d('archivist', 'Beyond the inner bays stretch deep straits far too wide for stone or oak.', 'neutral'),
      d('pip', 'Then how do we cross? Giant stepping stones?', 'surprised'),
      d('architect', 'Harbors. And sails.', 'neutral'),
      d('wren', 'Ahoy the quay! Mind my jib—it has been patched with two bedsheets and pure optimism!', 'happy'),
      d('pip', 'A ship! A real ship with a real captain!', 'surprised'),
      d('wren', 'Captain Wren, scout of the lost fleet. We caught the hum of your workshops half a league out!', 'happy'),
      d('archivist', 'The fleet survived the Long Storm? By the ink and stars, welcome back!', 'surprised'),
      d('wren', 'Most of us, yes—scattered behind the outer reefs, waiting for a signal bright enough to gather by.', 'worried'),
      d('architect', 'Then we raise the Harbors and clear the path home.', 'happy'),
    ],
    closing: [
      d('wren', 'Bridges weave the near waters while tall ships trace silver ribbons to the far rocks.', 'happy'),
      d('oda', 'Never thought I would hear steam whistles and sea shanties in the same afternoon.', 'happy'),
      d('pip', 'Do you think the rest of the fleet can see our smoke from out there?', 'neutral'),
      d('wren', 'Smoke hides in twilight, kid. What they need is clean, bright light—tall enough to clear the fog.', 'neutral'),
      d('archivist', 'From these cliffs you can feel the whole archipelago breathing as one. One final chapter awaits.', 'happy'),
      d('architect', 'Time to mend the skies and light the Great Beacon.', 'happy'),
    ],
  },
  {
    id: 6,
    age: 'modern',
    name: 'The Great Beacon',
    opening: [
      d('archivist', 'Every craft of the old world has woken again. The final shore awaits clear skies and clean light.', 'neutral'),
      d('wren', 'My lookout swears the fleet is anchored just past the mist bank, watching the horizon every dusk.', 'neutral'),
      d('pip', 'Wait—if our town is hazy with chimney smoke, will they even spot the Beacon?', 'worried'),
      d('oda', 'Good eye, Pip. We cannot guide ships home through a grey soup of our own making.', 'neutral'),
      d('architect', 'Parks to clear the air. Clean sun to feed the light. Every island linked.', 'neutral'),
      d('archivist', 'Heal the weary, mend the sky, and lift a town worthy of the Great Beacon.', 'happy'),
      d('wren', 'Give me that golden flare, Architect. I will bring every last sail home.', 'happy'),
    ],
    closing: [
      d('pip', 'It is glowing! The Great Beacon is climbing higher than the clouds!', 'surprised'),
      d('archivist', 'Amber and steady, just as the oldest ink promised before any of us were born.', 'happy'),
      d('wren', 'Wait… look past the shoals! Right there by the silver line of the twilight!', 'surprised'),
      d('oda', 'Lanterns. Ten—no, a whole score of tiny white sails turning straight toward our bay!', 'happy'),
      d('pip', 'They saw it! Our friends are coming home!', 'happy'),
      d('architect', 'Every bridge, every hearth, every lantern led to this night.', 'happy'),
      d('archivist', 'Rest easy, Architect. Close the ledger gently—tomorrow the whole town greets the fleet.', 'happy'),
      d('wren', 'I will brew the big kettle. Looks like we have a harbor full of company.', 'happy'),
    ],
  },
  {
    id: 7,
    age: 'nuclear',
    name: 'Towers of Light',
    opening: [
      d('pip', 'The fleet is back! Wait—what are those bright ceramic blueprints Oda unrolled?', 'surprised'),
      d('oda', 'Taller homes for everyone who came home, with hanging gardens and clean light on every floor.', 'happy'),
      d('archivist', 'Such towers drink power faster than windmills alone. We will need steady grids to keep every window lit.', 'neutral'),
      d('wren', 'And across the deepest channels, no stone bridge can span. Maglev beams can glide right over the swells.', 'neutral'),
      d('architect', 'Reactors for strength, Cask Yards for safety, and bright lines joining every shore.', 'happy'),
      d('pip', 'A whole city glowing over the night sea! Let us build it!', 'happy'),
    ],
    closing: [
      d('pip', 'Every window is glowing teal and gold across the dark water—it looks like the stars moved down to stay!', 'surprised'),
      d('wren', 'No more fog hiding the reefs, and the maglev hums like a harp from shore to shore.', 'happy'),
      d('oda', 'Strong homes, clean air, safe casks under the rock. Even the goats stopped squinting at the streetlights.', 'happy'),
      d('architect', 'Old stone and bright ceramic, side by side on one quiet sea.', 'happy'),
      d('archivist', 'The chronicle has a gleaming new chapter now. Rest well, Architect—the grid holds steady through the night.', 'happy'),
    ],
  },
];

/**
 * 35 Arcade levels (5 per age, 2 seasons of 8 to 10 turns each).
 * Default startSeason follows (2*(n-1)) % 4 so every age shows all four seasons at least twice.
 * Levels 12, 22, 26 and 27 need another start season for their twist, so 13, 23 and 28 take the other one.
 * Every age still shows each season at least twice.
 */
export const LEVELS: LevelDef[] = [
  // ── Chapter 1: Stone — "Ashore" ────────────────────────────────────────────
  mk(
    1,
    'First Shelter',
    'stone',
    1,
    0,
    { count: 1, radii: [3], gaps: [], connection: 'none', flavour: 'balanced' },
    [{ type: 'grow', count: 2 }],
    'We came ashore with one lantern left burning. Put gardens beside cottages and watch two homes grow.',
    [
      d('archivist', 'Wet cloaks and one lantern left burning—yet this meadow feels gentle enough to begin.', 'neutral'),
      d('pip', 'Can we plant a garden beside the cottages right away? Everything smells nicer with flowers.', 'happy'),
      d('architect', 'A few cozy homes first, then we build up from there.', 'neutral'),
    ],
    [
      d('archivist', 'The first hearths glow warm through the spring evening.', 'happy'),
      d('pip', 'Even the gulls settled down to listen!', 'happy'),
    ],
    { marvels: ['chest'] },
  ),
  mk(
    2,
    'Warm Roofs',
    'stone',
    1,
    2,
    { count: 1, radii: [3], gaps: [], connection: 'none', flavour: 'balanced' },
    [{ type: 'buildCount', kind: 'cottage', count: 2, minLevel: 2 }],
    'Monsoon clouds gather quickly. Place gardens beside our cottages to coax two sturdy Houses into rising.',
    [
      d('pip', 'Ooh, those clouds look plump as sheep. And why is that puddle steaming?', 'surprised'),
      d('archivist', 'A hot spring! Whatever stands on it scores double. Choose well.', 'happy'),
      d('architect', 'Gardens beside cottages, then. Two strong Houses before the downpour.', 'neutral'),
    ],
    [
      d('archivist', 'Two stout roofs turn the rain into a soft lullaby.', 'happy'),
      d('pip', 'Our neighbours are already trading dry kindling across the path!', 'happy'),
    ],
    { marvels: ['spring'] },
  ),
  mk(
    3,
    'Salt and Nets',
    'stone',
    1,
    0,
    { count: 1, radii: [3], gaps: [], connection: 'none', flavour: 'coast', shape: 'crescent', needSand: 6 },
    [{ type: 'buildCount', kind: 'fishinghut', count: 3 }],
    'The bay curls like a crab claw. Build three Fishing Huts along it, and dig up whatever the tide left in the sand.',
    [
      d('pip', 'My stomach keeps making foghorn noises. Are there fish in those bright shallows?', 'worried'),
      d('archivist', 'Silver ones, shimmering right along the sand. Three Fishing Huts will keep every kettle full.', 'happy'),
    ],
    [
      d('pip', 'Nets drying in crisp rows, and dinner smells like rosemary and sea salt!', 'happy'),
      d('archivist', 'A full pot lifts the spirit faster than any speech.', 'happy'),
    ],
    { marvels: ['chest', 'spring'] },
  ),
  mk(
    4,
    'The Quiet Pond',
    'stone',
    1,
    2,
    { count: 1, radii: [3], gaps: [], connection: 'none', flavour: 'balanced', shape: 'atoll' },
    [{ type: 'buildCount', kind: 'farm', count: 1, minLevel: 2 }, { type: 'districts', count: 1 }],
    'An island with a lagoon for a heart. Grow an Orchard, then set three matching buildings touching to form a district.',
    [
      d('archivist', 'This isle is a ring, with a quiet lagoon in the middle.', 'neutral'),
      d('pip', 'Three farms all touching! Does that make it… a farm-farm-farm?', 'surprised'),
      d('architect', 'It makes a district. The right three buildings together are worth more than apart.', 'happy'),
    ],
    [
      d('archivist', 'Sweet blossoms drift over the pond, promising cider before the frost.', 'happy'),
    ],
    { marvels: ['moonstone'] },
  ),
  mk(
    5,
    'The Old Shrine',
    'stone',
    1,
    0,
    { count: 1, radii: [3], gaps: [], connection: 'none', flavour: 'mountain', needMountain: true },
    [{ type: 'buildCount', kind: 'shrine', count: 1, minLevel: 2 }, { type: 'calmStorm' }],
    'Old Gale guards this hill and blows on the hexes it marks. Every growth wears it down. Raise a Temple to shelter the town.',
    [
      d('pip', 'That cloud has a face. That cloud has a FACE.', 'worried'),
      d('archivist', 'Old Gale, last breath of the Long Storm. It marks a hex, then strikes it. Growing buildings wears it out.', 'neutral'),
      d('architect', 'And a Shrine keeps it off everything within two steps. Then we grow.', 'happy'),
    ],
    [
      d('archivist', 'Lanterns shimmer on the Temple steps, warm against the twilight.', 'happy'),
      d('pip', 'Wait—I think something across the strait just glimmered back!', 'surprised'),
    ],
    { boss: true, marvels: ['ruins'], storm: { id: 'gale', hp: 14 } },
  ),

  // ── Chapter 2: Bronze — "Across the Water" ─────────────────────────────────
  mk(
    6,
    'First Crossing',
    'bronze',
    2,
    2,
    { count: 2, radii: [2, 2], gaps: [1], connection: 'bridge', flavour: 'balanced' },
    [{ type: 'connectN', count: 2 }],
    'One ribbon of blue separates us from the twin islet, and old ruins wait on the other side. Earn coins and build a bridge.',
    [
      d('oda', 'Over here! Just one narrow ribbon of blue between my dock and yours!', 'happy'),
      d('pip', 'We can bridge that! Wait—how do we pay for the planks?', 'surprised'),
      d('archivist', 'A Market earns honest coin. Lay a bronze-pegged bridge and link both shores.', 'neutral'),
    ],
    [
      d('oda', 'Welcome to my shore, neighbours! Watch the crabs peeking up between the pilings.', 'happy'),
      d('pip', 'I walked over dry water! That never gets old!', 'happy'),
    ],
    { startCoins: 4, marvels: ['ruins'] },
  ),
  mk(
    7,
    'Twin Stores',
    'bronze',
    2,
    0,
    { count: 2, radii: [2, 2], gaps: [1], connection: 'bridge', flavour: 'coast' },
    [{ type: 'kindOnEachIsland', kind: 'granary' }],
    'Protect both islands from sudden squalls. Cross the water and raise a Granary on each shore.',
    [
      d('oda', 'If a squall spoils the grain on one rock, the other should still bake loaves.', 'neutral'),
      d('architect', 'Fair rule. One Granary on each island.', 'neutral'),
    ],
    [
      d('oda', 'Fresh bread rolls across the bridge every sunrise now.', 'happy'),
      d('archivist', 'Neither shore sleeps hungry.', 'happy'),
    ],
    { startCoins: 4, marvels: ['chest', 'spring'] },
  ),
  mk(
    8,
    'Amber Sparks',
    'bronze',
    2,
    2,
    { count: 1, radii: [3], gaps: [], connection: 'none', flavour: 'balanced', shape: 'star', needForest: true },
    [{ type: 'chain', length: 2 }],
    'Sparks jump from pine to pine, so let good news do the same. Set off a chain: one growth that starts another.',
    [
      d('archivist', 'A dry breeze is rising off the pines. One spark here could run the whole ridge.', 'worried'),
      d('pip', 'What if we made something nice run the whole ridge instead?', 'surprised'),
      d('architect', 'A chain. One building grows, and that lets the next one grow, and the next.', 'happy'),
    ],
    [
      d('pip', 'Pop, pop, POP! Did you see them go up one after another?', 'surprised'),
      d('archivist', 'Well laid. A town that lifts itself.', 'happy'),
    ],
    { marvels: ['spring', 'moonstone'] },
  ),
  mk(
    9,
    'Meadow Crossing',
    'bronze',
    2,
    0,
    { count: 2, radii: [2, 2], gaps: [2], connection: 'bridge', flavour: 'balanced' },
    [{ type: 'buildCount', kind: 'pasture', count: 3 }],
    'Two sea hexes separate us from sweet pastureland. Bridge the gap and settle three Pastures.',
    [
      d('oda', 'Two hexes wide out to the sweet grass! My goats are practically pacing the beach.', 'happy'),
      d('pip', 'Three Pastures coming right up—hope they like sea breezes.', 'happy'),
    ],
    [
      d('oda', 'Wool dries on the fences and the flock hums soft as rain.', 'happy'),
    ],
    { startCoins: 8, marvels: ['chest', 'moonstone'] },
  ),
  mk(
    10,
    'Three Lanterns',
    'bronze',
    2,
    2,
    { count: 3, radii: [2, 2, 2], gaps: [1, 2], connection: 'bridge', flavour: 'balanced' },
    [{ type: 'connectAll' }, { type: 'calmStorm' }],
    'The Undertow drags at the shores of all three islands. Link them by bridge and grow inland until it lets go.',
    [
      d('oda', 'Feel that pull at your ankles? The Undertow. It ate my last jetty, and the one before.', 'worried'),
      d('archivist', 'It only strikes the shore. Keep what you love inland, and link all three islands.', 'neutral'),
      d('architect', 'One haven, stitched together over the water.', 'happy'),
    ],
    [
      d('archivist', 'From the highest ridge all three shores glow like pearls on a single thread.', 'happy'),
      d('pip', 'Wait—that legend feels a lot closer tonight.', 'happy'),
    ],
    { boss: true, startCoins: 12, marvels: ['ruins', 'chest'], storm: { id: 'undertow', hp: 16 } },
  ),

  // ── Chapter 3: Iron — "Fire and Stone" ─────────────────────────────────────
  mk(
    11,
    'Iron Veins',
    'iron',
    3,
    0,
    { count: 1, radii: [3], gaps: [], connection: 'none', flavour: 'mountain', shape: 'ridge', needMountain: true },
    [
      { type: 'buildCount', kind: 'quarry', count: 1 },
      { type: 'buildCount', kind: 'smithy', count: 1, minLevel: 2 },
    ],
    'Dark seams of iron run beneath these peaks. Carve a Quarry beside the rock and grow a Smithy into a Foundry.',
    [
      d('oda', 'See those dark streaks in the cliff? Proper iron, waiting for a Quarry.', 'neutral'),
      d('pip', 'And a Smithy right beside it grows into a roaring Foundry?', 'surprised'),
      d('architect', 'Let us ring the anvils.', 'happy'),
    ],
    [
      d('oda', 'Fresh iron nails and hinges! Now our bridges mean business.', 'happy'),
    ],
    { marvels: ['moonstone'] },
  ),
  mk(
    12,
    'Dry Watch',
    'iron',
    3,
    0,
    { count: 1, radii: [3], gaps: [], connection: 'none', flavour: 'coast', shape: 'crescent', needForest: true },
    [
      { type: 'buildCount', kind: 'watchtower', count: 1 },
      { type: 'surviveHazard', hazard: 'fire' },
    ],
    'Summer heat shimmers across the pines. Raise a Watchtower and bring the village through fire without a single loss.',
    [
      d('archivist', 'Heat shimmers across the pines today; every curl of smoke bears watching.', 'worried'),
      d('pip', 'A Watchtower can spot sparks before they jump, right?', 'neutral'),
      d('architect', 'Raise the tower and bring every roof through summer untouched.', 'neutral'),
    ],
    [
      d('pip', 'Not one shingle blackened! The watchmen are blowing their horns like geese!', 'happy'),
      d('archivist', 'Steady eyes save more than strong walls.', 'happy'),
    ],
    { marvels: ['chest', 'spring'] },
  ),
  mk(
    13,
    'Island Fair',
    'iron',
    3,
    2,
    { count: 2, radii: [2, 2], gaps: [1], connection: 'bridge', flavour: 'balanced', needMountain: true },
    [{ type: 'distinctKinds', count: 8 }],
    'A town truly lives when every craft finds a corner. Unite both islets and raise eight different kinds of buildings.',
    [
      d('oda', 'Travellers say a town only wakes up when every craft has a corner of its own.', 'neutral'),
      d('pip', 'Eight different kinds of buildings across both islands? Like a big Island Fair!', 'happy'),
    ],
    [
      d('archivist', 'Baker, smith, fisher, and potter share the same cobbled lane. My quill can barely keep pace.', 'happy'),
    ],
    { startCoins: 6, marvels: ['chest', 'ruins'] },
  ),
  mk(
    14,
    'Ridge Mills',
    'iron',
    3,
    2,
    { count: 1, radii: [3], gaps: [], connection: 'none', flavour: 'mountain', shape: 'hourglass', needMountain: true, needForest: true },
    [{ type: 'buildCount', kind: 'workshop', count: 2, minLevel: 2 }, { type: 'districts', count: 1 }],
    'Two green hills with one narrow path between them. Grow two Mills and form a district before the season turns.',
    [
      d('pip', 'Two hills and one skinny path! If someone sneezes in the middle, both sides hear it.', 'happy'),
      d('archivist', 'A Mill needs a forest beside it and a Bazaar near by. Moonstones give a building a head start.', 'neutral'),
    ],
    [
      d('oda', 'Two saws singing together under the ridge. Music to a builder’s ears.', 'happy'),
    ],
    { turns: 9, marvels: ['moonstone', 'moonstone', 'spring'] },
  ),
  mk(
    15,
    'The Long Span',
    'iron',
    3,
    0,
    { count: 3, radii: [2, 2, 2], gaps: [2, 3], connection: 'bridge', flavour: 'mountain', needMountain: true },
    [{ type: 'connectAll' }, { type: 'calmStorm' }],
    'Cinder drops embers on three far islands. Bridge the wide straits, keep coins for water, and outgrow the flames.',
    [
      d('oda', 'Red sky, no sunset. That is Cinder, and it is looking for dry roofs.', 'worried'),
      d('architect', 'A Watchtower or a Shrine keeps embers off. Coins put out the rest.', 'neutral'),
      d('pip', 'And one really, really long bridge! Coming up!', 'happy'),
    ],
    [
      d('oda', 'Iron bolts laugh at the spray. No wave will pry these islands apart.', 'happy'),
      d('archivist', 'A true feat of patience and timber.', 'happy'),
    ],
    { boss: true, startCoins: 24, marvels: ['ruins', 'chest'], storm: { id: 'cinder', hp: 18 } },
  ),

  // ── Chapter 4: Medieval — "The Crown of Islands" ───────────────────────────
  mk(
    16,
    'Keep on the Hill',
    'medieval',
    4,
    2,
    { count: 1, radii: [3], gaps: [], connection: 'none', flavour: 'balanced', shape: 'hourglass' },
    [{ type: 'buildCount', kind: 'castle', count: 1 }, { type: 'wishes', count: 2 }],
    'A keep is only as proud as the people around it. Raise a Castle and grant two of their wishes.',
    [
      d('archivist', 'Our chronicle deserves a proud stone home above the bay.', 'neutral'),
      d('pip', 'A Castle! With fluttering pennants and a lookout balcony?', 'surprised'),
      d('architect', 'One keep watching softly over every lane.', 'happy'),
    ],
    [
      d('pip', 'Pennants snapping in the salt breeze! Even the gulls look impressed.', 'happy'),
    ],
    { marvels: ['spring', 'ruins'] },
  ),
  mk(
    17,
    'Bell and Spire',
    'medieval',
    4,
    0,
    { count: 1, radii: [3], gaps: [], connection: 'none', flavour: 'balanced' },
    [{ type: 'buildCount', kind: 'chapel', count: 1, minLevel: 2 }],
    'A modest Chapel waits for bells loud enough to reach every lane. Gather four Houses around it to grow a Cathedral.',
    [
      d('archivist', 'A humble Chapel is quiet until neighbours gather close around it.', 'neutral'),
      d('oda', 'Set four Houses within its hush, and it blooms into a soaring Cathedral.', 'happy'),
    ],
    [
      d('archivist', 'When the brass bell swings at sundown, every window glows a shade warmer.', 'happy'),
    ],
    { turns: 9, marvels: ['moonstone', 'moonstone'] },
  ),
  mk(
    18,
    'Guild Square',
    'medieval',
    4,
    2,
    { count: 1, radii: [3], gaps: [], connection: 'none', flavour: 'balanced', shape: 'star' },
    [{ type: 'buildCount', kind: 'market', count: 2, minLevel: 2 }, { type: 'buildCount', kind: 'inn', count: 1, minLevel: 2 }],
    'Merchants arrive faster than inns can pour cider. Grow two Bazaars and a Guildhouse where the five roads meet.',
    [
      d('oda', 'Merchants are piling up faster than my kitchen can pour spiced cider!', 'surprised'),
      d('architect', 'Two Bazaars, and a Guildhouse beside one of them. Houses first, so the markets have customers.', 'neutral'),
    ],
    [
      d('pip', 'Music spills out of the Guildhouse past dusk, and everyone’s chalk ledger sparkles!', 'happy'),
    ],
    { turns: 10, marvels: ['moonstone', 'moonstone', 'chest'] },
  ),
  mk(
    19,
    'Four Winds',
    'medieval',
    4,
    0,
    { count: 4, radii: [2, 2, 1, 1], gaps: [1, 2, 2], connection: 'bridge', flavour: 'balanced' },
    [{ type: 'connectN', count: 3 }, { type: 'districts', count: 2 }],
    'Four islets sit like stepping stones in the mist. Link three of them and give the town two districts to be proud of.',
    [
      d('pip', 'Four little islands peeking through the mist like stepping stones!', 'surprised'),
      d('archivist', 'Link at least three of them together before the season closes.', 'neutral'),
    ],
    [
      d('oda', 'Three banners fly over linked piers, and the boatsmen already bet which rock joins next!', 'happy'),
    ],
    { startCoins: 16, marvels: ['ruins', 'chest', 'spring'] },
  ),
  mk(
    20,
    'Crown of Four',
    'medieval',
    4,
    2,
    { count: 4, radii: [2, 2, 1, 1], gaps: [1, 2, 2], connection: 'bridge', flavour: 'balanced' },
    [{ type: 'connectAll' }, { type: 'calmStorm' }, { type: 'buildCount', kind: 'cottage', count: 1, minLevel: 3 }],
    'Grandfather Frost sits on the crown of four islands. Bind them together, raise a grand Townhouse and thaw him out.',
    [
      d('pip', 'My tea froze. While I was drinking it!', 'surprised'),
      d('archivist', 'Grandfather Frost. What he freezes earns nothing until it thaws, but he never breaks a roof.', 'neutral'),
      d('oda', 'Then link all four shores, raise one grand Townhouse, and we will warm the old man up.', 'happy'),
    ],
    [
      d('archivist', 'Four shores sing one chorus through the winter night.', 'happy'),
      d('oda', 'A fresh, gilded page opens in the old chronicle.', 'happy'),
    ],
    { boss: true, startCoins: 20, turns: 9, marvels: ['ruins', 'chest', 'moonstone'], storm: { id: 'frost', hp: 20 } },
  ),

  // ── Chapter 5: Industrial — "Smoke and Sails" ──────────────────────────────
  mk(
    21,
    'Clean Steam',
    'industrial',
    5,
    0,
    { count: 1, radii: [3], gaps: [], connection: 'none', flavour: 'mountain', shape: 'ridge', needMountain: true },
    [
      { type: 'buildCount', kind: 'factory', count: 1, minLevel: 2 },
      { type: 'noCottageDrop' },
    ],
    'Grow a Factory into a Plant beside a Quarry without letting any cottage lose a level.',
    [
      d('wren', 'Copper boilers can push a whole shipyard, if you tuck them well away from bedroom windows.', 'neutral'),
      d('pip', 'So we grow a Factory into a Plant beside a Quarry—without bumping down a single cottage?', 'surprised'),
      d('architect', 'Progress with gentle care.', 'neutral'),
    ],
    [
      d('wren', 'Smooth hum beyond the hill, and every flowerbox untouched. Fine work!', 'happy'),
    ],
    { marvels: ['chest', 'spring'] },
  ),
  mk(
    22,
    'White Sails',
    'industrial',
    5,
    0,
    { count: 2, radii: [2, 2], gaps: [4], connection: 'ship', flavour: 'coast', needHarbor: true },
    [{ type: 'shipRoutes', count: 1 }],
    'Too deep for stone or timber. Raise a Harbor on each shore to open your very first sea route.',
    [
      d('wren', 'Too wide for timber, too deep for stone—that channel belongs to sails alone.', 'neutral'),
      d('architect', 'A Harbor on each shore opens our first ship route.', 'neutral'),
    ],
    [
      d('pip', 'Look! The first packet boat is gliding across the deep blue with ribbon-tied letters!', 'happy'),
      d('wren', 'Smooth sailing right between the buoys!', 'happy'),
    ],
    { marvels: ['ruins', 'chest'] },
  ),
  mk(
    23,
    'Three Ports',
    'industrial',
    5,
    2,
    { count: 3, radii: [2, 2, 2], gaps: [5, 5], connection: 'ship', flavour: 'coast', needHarbor: true },
    [{ type: 'shipRoutes', count: 2 }, { type: 'grow', count: 4 }],
    'Three distant havens ring the deep basin. Chart two ship routes between Harbors and grow four buildings to fill the holds.',
    [
      d('wren', 'Three deep-water havens ring this basin like compass points.', 'neutral'),
      d('oda', 'Chart two ship routes between Harbors and keep the quays bustling!', 'happy'),
    ],
    [
      d('wren', 'White sails crisscrossing the bay like moths around a lantern. Feels smaller already!', 'happy'),
    ],
    { startCoins: 4, turns: 9, marvels: ['ruins', 'chest', 'spring'] },
  ),
  mk(
    24,
    'New Quarters',
    'industrial',
    5,
    2,
    { count: 1, radii: [3], gaps: [], connection: 'none', flavour: 'balanced', shape: 'star' },
    [{ type: 'buildCount', kind: 'tenement', count: 6 }],
    'Crews and families flock inward from every cove. Build six Tenements or Apartments across the town.',
    [
      d('pip', 'Word got out—crews and families are sailing in from every cove!', 'surprised'),
      d('wren', 'They will need warm brick rooms that shrug off boiler clamor. Six Tenements or Apartments should do.', 'neutral'),
    ],
    [
      d('oda', 'Laundry snaps between brick balconies and laughter bounces down every stair.', 'happy'),
    ],
    { marvels: ['moonstone', 'spring'] },
  ),
  mk(
    25,
    'Iron and Tide',
    'industrial',
    5,
    0,
    { count: 4, radii: [2, 2, 2, 1], gaps: [1, 4, 2], connection: 'mixed', flavour: 'coast', needHarbor: true },
    [{ type: 'minBridges', count: 1 }, { type: 'shipRoutes', count: 1 }, { type: 'connectAll' }, { type: 'calmStorm' }],
    'The Black Squall blows one time and burns the next. Unite four islands with bridges and ships, and sail out the other side.',
    [
      d('wren', 'Black Squall, dead ahead. First it blows, then it burns. I have the eyebrows to prove it.', 'worried'),
      d('architect', 'Bridges for near water, ships for far. All four shores, whatever it throws.', 'neutral'),
      d('pip', 'Nearly ready for the Beacon!', 'happy'),
    ],
    [
      d('wren', 'Carts drum across footbridges while schooners bow past the headland.', 'happy'),
      d('archivist', 'One final turn of the age before the Great Beacon.', 'happy'),
    ],
    { boss: true, startCoins: 12, turns: 9, marvels: ['ruins', 'chest', 'chest'], storm: { id: 'squall', hp: 18 } },
  ),

  // ── Chapter 6: Modern — "The Great Beacon" ─────────────────────────────────
  mk(
    26,
    'Clear Skies',
    'modern',
    6,
    0,
    { count: 1, radii: [3], gaps: [], connection: 'none', flavour: 'balanced', shape: 'atoll' },
    [{ type: 'buildCount', kind: 'park', count: 1 }, { type: 'noSmokeOnCottages' }, { type: 'districts', count: 2 }],
    'Plant a leafy Park by the lagoon, form two districts, and leave not a single cottage in smoke when the season ends.',
    [
      d('pip', 'Years of busy chimneys left a soft grey haze hovering over the oldest lanes.', 'worried'),
      d('archivist', 'Plant a leafy Park to clear the air—leave not a single cottage in smoke.', 'neutral'),
    ],
    [
      d('pip', 'It smells like wet cedar again! Even the sparrows are singing twice as loud.', 'happy'),
    ],
    { marvels: ['spring', 'ruins'] },
  ),
  mk(
    27,
    'Steady Hands',
    'modern',
    6,
    2,
    { count: 1, radii: [3], gaps: [], connection: 'none', flavour: 'coast', shape: 'crescent', needForest: true },
    [
      { type: 'buildCount', kind: 'hospital', count: 1 },
      { type: 'wishes', count: 2 },
    ],
    'Monsoon tides, then winter sparks. Raise a Hospital and grant two wishes while the weather does its worst.',
    [
      d('wren', 'Monsoon swells and winter sparks at the same time—rough weather even for sea dogs.', 'worried'),
      d('architect', 'A Hospital keeps everyone whole. And when someone asks for something small, we say yes.', 'neutral'),
    ],
    [
      d('oda', 'Two wishes granted in the worst week of the year. Everyone sleeps easier under that warm lantern.', 'happy'),
    ],
    { marvels: ['ruins', 'chest'] },
  ),
  mk(
    28,
    'Sunlit Roofs',
    'modern',
    6,
    0,
    { count: 1, radii: [3], gaps: [], connection: 'none', flavour: 'coast', needSand: 5 },
    [
      { type: 'buildCount', kind: 'solar', count: 3 },
      { type: 'noKind', kind: 'factory' },
    ],
    'Gather clean sunlight for the Beacon. Two hot springs can double what stands on them. Raise three Solar Farms and no Factory.',
    [
      d('archivist', 'If the Great Beacon is to shine night after night, it needs clean sunlight from open sky.', 'neutral'),
      d('pip', 'Three Solar Farms and zero Factories? Crystal clear!', 'happy'),
    ],
    [
      d('wren', 'Three bright arrays drinking the sun in quiet harmony. Clean sky out to the reef!', 'happy'),
    ],
    { marvels: ['spring', 'spring', 'moonstone'] },
  ),
  mk(
    29,
    'Silver Rails',
    'modern',
    6,
    0,
    { count: 4, radii: [2, 2, 1, 1], gaps: [1, 2, 2], connection: 'bridge', flavour: 'balanced' },
    [{ type: 'kindOnEachIsland', kind: 'railstation', connectedOnly: true }],
    'Carry lenses and copper wire between every shore. Place a Rail Station on every connected island.',
    [
      d('oda', 'Glass lenses and copper coils are waiting at every jetty for the Beacon.', 'neutral'),
      d('architect', 'A Rail Station on each connected island links the whole supply line.', 'neutral'),
    ],
    [
      d('pip', 'Hear those soft whistles answering back and forth across the bay? Pure music!', 'happy'),
    ],
    { startCoins: 16, marvels: ['ruins', 'chest', 'moonstone'] },
  ),
  mk(
    30,
    'The Great Beacon',
    'modern',
    6,
    2,
    { count: 4, radii: [2, 2, 2, 1], gaps: [1, 4, 2], connection: 'mixed', flavour: 'coast', needHarbor: true, needMountain: true },
    [{ type: 'connectAll' }, { type: 'allAges' }, { type: 'calmStorm' }],
    'The Long Storm is back for the Beacon. Unite all four islands, honour every age, and calm it once and for all.',
    [
      d('wren', 'The fleet is just beyond the mist bank. So is the storm that scattered it.', 'worried'),
      d('archivist', 'It blows, it freezes, it burns. But every home you grow takes a piece of its anger.', 'neutral'),
      d('oda', 'Every age from Stone to Modern, all four shores as one.', 'happy'),
      d('architect', 'Then let us light the Great Beacon.', 'happy'),
    ],
    [
      d('pip', 'The clouds are opening! Look, stars! And the Beacon is blazing!', 'surprised'),
      d('wren', 'And beyond the shoals—white sails answering one by one!', 'happy'),
      d('archivist', 'The Long Storm is over. The lost fleet is coming home.', 'happy'),
    ],
    { boss: true, startCoins: 20, turns: 10, marvels: ['ruins', 'ruins', 'chest', 'spring'], storm: { id: 'long-storm', hp: 22 } },
  ),

  // ── Chapter 7: Nuclear — "Towers of Light" ─────────────────────────────────
  mk(
    31,
    'First Current',
    'nuclear',
    7,
    0,
    { count: 1, radii: [3], gaps: [], connection: 'none', flavour: 'coast', shape: 'atoll', needPond: true },
    [
      { type: 'buildCount', kind: 'habspire', count: 2, minLevel: 2 },
      { type: 'poweredAtEnd' },
    ],
    'Big towers need steady current. Grow two Hab Towers beside Markets or Exchanges and end with no power shortage.',
    [
      d('oda', 'Our newest blocks reach the clouds—if the lights stay on!', 'surprised'),
      d('archivist', 'Each Hab Tower drinks power. Pair them with Solar, Hydro, or a plant so no window goes dark.', 'neutral'),
      d('architect', 'Two bright Hab Towers, fully powered at dusk.', 'happy'),
    ],
    [
      d('pip', 'Look at those rows of tiny golden windows shimmering across the lagoon!', 'happy'),
      d('oda', 'Not a single flickering bulb in the whole ring.', 'happy'),
    ],
    { turns: 9, marvels: ['spring', 'moonstone'] },
  ),
  mk(
    32,
    'The Long Line',
    'nuclear',
    7,
    2,
    { count: 2, radii: [2, 2], gaps: [6], connection: 'ship', flavour: 'coast' },
    [
      { type: 'maglevs', count: 1 },
      { type: 'connectAll' },
    ],
    'Six sea hexes lie between these two shores—far beyond any bridge. Place a Maglev Hub on the far island and link both with a maglev.',
    [
      d('wren', 'Six sea hexes wide! No bridge in our ledger can reach that far.', 'surprised'),
      d('architect', 'Then we fly above the waves. A Maglev Hub anchors the far shore, and one teal beam joins them.', 'neutral'),
    ],
    [
      d('pip', 'It glided right over the whitecaps without a single splash!', 'happy'),
      d('wren', 'Smooth as silk, and faster than a brisk tailwind.', 'happy'),
    ],
    { startCoins: 12, turns: 9, marvels: ['ruins', 'chest'] },
  ),
  mk(
    33,
    'Warm Core',
    'nuclear',
    7,
    0,
    { count: 1, radii: [3], gaps: [], connection: 'none', flavour: 'coast', needMountain: true },
    [
      { type: 'buildCount', kind: 'reactor', count: 1 },
      { type: 'buildCount', kind: 'caskyard', count: 1 },
      { type: 'noLeak' },
    ],
    'A Reactor powers half a skyline, yet its waste counts down five turns until it leaks. Raise a Cask Yard in time and keep the ground clean.',
    [
      d('archivist', 'Power this strong asks for patience. Without a Cask Yard or Deep Vault on the net, waste fences off the shore.', 'worried'),
      d('pip', 'So we build the Reactor by the water and seal its casks right away?', 'neutral'),
      d('architect', 'Not a single patch fenced off. Clean ground all the way through summer.', 'happy'),
    ],
    [
      d('oda', 'Quiet dome by the tide, neat rows of sealed casks, and flowers blooming right past the fence.', 'happy'),
    ],
    { turns: 9, marvels: ['chest', 'spring'] },
  ),
  mk(
    34,
    'Four Crossings',
    'nuclear',
    7,
    2,
    { count: 4, radii: [2, 2, 1, 1], gaps: [1, 4, 2], connection: 'mixed', flavour: 'coast' },
    [
      { type: 'ways', way: 'road', count: 3 },
      { type: 'minBridges', count: 1 },
      { type: 'maglevs', count: 1 },
      { type: 'connectAll' },
    ],
    'Four shores wait to move as one. Lay three road hexes, span a near channel with a bridge, and run a maglev across the deep strait.',
    [
      d('oda', 'Cars want lanes, trains want rails, and the far pair wants a maglev over the deep blue.', 'happy'),
      d('wren', 'Road bridges for the near gaps, teal beams for the wide water. Link all four!', 'neutral'),
    ],
    [
      d('pip', 'Little cars zipping over the bridge while the maglev hums past overhead!', 'happy'),
      d('archivist', 'Four islands beating like one steady city.', 'happy'),
    ],
    { startCoins: 20, turns: 10, marvels: ['ruins', 'chest', 'moonstone'] },
  ),
  mk(
    35,
    'City of Lights',
    'nuclear',
    7,
    0,
    { count: 2, radii: [2, 2], gaps: [1], connection: 'bridge', flavour: 'coast', needMountain: true },
    [
      { type: 'buildCount', kind: 'habspire', count: 1, minLevel: 3 },
      { type: 'calmStorm' },
    ],
    'Blackout freezes, withers and burns across the skyline. Raise a Hab Tower, dock a maglev to grow a Hab Spire, and calm the storm.',
    [
      d('wren', 'Static rolling in off the sea—Blackout is trying to snuff every lantern on the grid.', 'worried'),
      d('archivist', 'It freezes, withers and burns in turn. Growing the town wears it down.', 'neutral'),
      d('architect', 'Dock a maglev at a Hab Tower to raise a Hab Spire, and keep the lights burning.', 'happy'),
    ],
    [
      d('pip', 'The Blackout broke! Look how high the Hab Spire shines over the dark bay!', 'surprised'),
      d('wren', 'You can spot that golden crown ten leagues out to sea.', 'happy'),
      d('archivist', 'From driftwood to a city of lights—our chronicle is complete.', 'happy'),
    ],
    { boss: true, startCoins: 20, turns: 10, marvels: ['ruins', 'chest', 'moonstone', 'spring'], storm: { id: 'blackout', hp: 20 } },
  ),
];

export function getLevel(id: number): LevelDef | undefined {
  return LEVELS.find((l) => l.id === id) ?? RIDDLES.find((l) => l.id === id);
}

export function getChapter(id: number): ChapterInfo | undefined {
  return CHAPTERS.find((c) => c.id === id);
}
