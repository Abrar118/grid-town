import type { AgeId, BuildingKind, Level } from './types';

export type IslandFlavour = 'balanced' | 'coast' | 'mountain' | 'pond';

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
  | { type: 'allAges' };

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
  seasonTargets: [number, number];
  /** Minimum score for 1, 2, 3 stars (index 0 = seasonTargets[1], index 1 = 1.25x, index 2 = 1.5x). */
  starThresholds: [number, number, number];
  /** Starting coins (small boost for bridge levels so players can bridge early if needed). */
  startCoins?: number;
  boss?: boolean;
  /** Short 1–2 sentence summary shown on the level briefing card. */
  summary: string;
  intro: DialogueLine[];
  outro: DialogueLine[];
}

const d = (speaker: SpeakerId, text: string, mood?: Mood): DialogueLine =>
  mood ? { speaker, text, mood } : { speaker, text };

const starsFor = (lastTarget: number): [number, number, number] => [
  lastTarget,
  Math.ceil(lastTarget * 1.25),
  Math.ceil(lastTarget * 1.5),
];

const mk = (
  id: number,
  name: string,
  age: AgeId,
  chapter: number,
  startSeason: number,
  islands: IslandSpec,
  objective: ObjectiveCondition[],
  targets: [number, number],
  summary: string,
  intro: DialogueLine[],
  outro: DialogueLine[],
  extra: { boss?: boolean; startCoins?: number; stars?: [number, number, number] } = {},
): LevelDef => ({
  id,
  name,
  age,
  chapter,
  startSeason,
  islands,
  objective,
  seasonTargets: targets,
  starThresholds: extra.stars ?? starsFor(targets[1]),
  ...(extra.boss ? { boss: true } : {}),
  ...(extra.startCoins ? { startCoins: extra.startCoins } : {}),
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
];

/**
 * 30 Arcade levels (5 per age, 2 seasons of 8 turns each).
 * Default startSeason follows (2*(n-1)) % 4 so every age shows all four seasons at least twice.
 * Levels 12 ("Summer fire") and 27 ("flood and fire") are placed in Summer / Monsoon→Winter respectively,
 * swapped with their neighbour (13 / 28) so each age still presents every season at least twice.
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
    [{ type: 'score', amount: 60 }],
    [35, 95],
    'We came ashore with one lantern left burning. Lay cottages and gardens on this meadow so our people have a soft place to rest.',
    [
      d('archivist', 'Wet cloaks and one lantern left burning—yet this meadow feels gentle enough to begin.', 'neutral'),
      d('pip', 'Can we plant a garden beside the cottages right away? Everything smells nicer with flowers.', 'happy'),
      d('architect', 'A few cozy homes first, then we build up from there.', 'neutral'),
    ],
    [
      d('archivist', 'The first hearths glow warm through the spring evening.', 'happy'),
      d('pip', 'Even the gulls settled down to listen!', 'happy'),
    ],
  ),
  mk(
    2,
    'Warm Roofs',
    'stone',
    1,
    2,
    { count: 1, radii: [3], gaps: [], connection: 'none', flavour: 'balanced' },
    [{ type: 'buildCount', kind: 'cottage', count: 2, minLevel: 2 }],
    [38, 100],
    'Monsoon clouds gather quickly. Place gardens beside our cottages to coax two sturdy Houses into rising.',
    [
      d('pip', 'Ooh, those clouds look plump as sheep. Will driftwood lean-tos keep the rain off?', 'worried'),
      d('archivist', 'Hardly. Pair gardens beside our cottages to coax two sturdy Houses into rising.', 'neutral'),
      d('architect', 'Two strong roofs before the downpour hits.', 'neutral'),
    ],
    [
      d('archivist', 'Two stout roofs turn the rain into a soft lullaby.', 'happy'),
      d('pip', 'Our neighbours are already trading dry kindling across the path!', 'happy'),
    ],
  ),
  mk(
    3,
    'Salt and Nets',
    'stone',
    1,
    0,
    { count: 1, radii: [3], gaps: [], connection: 'none', flavour: 'coast', needSand: 6 },
    [{ type: 'buildCount', kind: 'fishinghut', count: 3 }],
    [35, 90],
    'The bright shallows teem with silver fish. Build three Fishing Huts along the sandy beach before the season turns.',
    [
      d('pip', 'My stomach keeps making foghorn noises. Are there fish in those bright shallows?', 'worried'),
      d('archivist', 'Silver ones, shimmering right along the sand. Three Fishing Huts will keep every kettle full.', 'happy'),
    ],
    [
      d('pip', 'Nets drying in crisp rows, and dinner smells like rosemary and sea salt!', 'happy'),
      d('archivist', 'A full pot lifts the spirit faster than any speech.', 'happy'),
    ],
  ),
  mk(
    4,
    'The Quiet Pond',
    'stone',
    1,
    2,
    { count: 1, radii: [3], gaps: [], connection: 'none', flavour: 'pond', needPond: true },
    [{ type: 'buildCount', kind: 'farm', count: 1, minLevel: 2 }],
    [35, 95],
    'A freshwater pond hides in this isle. Pair two farms beside the water and watch an Orchard take root.',
    [
      d('archivist', 'In the heart of this isle hides a quiet pond, ringed with sweet clover.', 'neutral'),
      d('pip', 'If we tuck two farms beside the water, will they grow into an Orchard?', 'surprised'),
      d('architect', 'Let us plant them close and see it bloom.', 'happy'),
    ],
    [
      d('archivist', 'Sweet blossoms drift over the pond, promising cider before the frost.', 'happy'),
    ],
  ),
  mk(
    5,
    'The Old Shrine',
    'stone',
    1,
    0,
    { count: 1, radii: [3], gaps: [], connection: 'none', flavour: 'mountain', needMountain: true },
    [
      { type: 'score', amount: 75 },
      { type: 'buildCount', kind: 'shrine', count: 1, minLevel: 2 },
    ],
    [34, 75],
    'Carved stones crown the hill. Gather three different kinds of buildings around a Shrine so it blossoms into a Temple.',
    [
      d('pip', 'Whoa—someone carved little spiral waves into these hill stones long before the storm.', 'surprised'),
      d('archivist', 'An old Shrine. Gather three different kinds of buildings around it, and it blossoms into a Temple.', 'neutral'),
      d('architect', 'A steady beacon of our own on the ridge.', 'neutral'),
    ],
    [
      d('archivist', 'Lanterns shimmer on the Temple steps, warm against the twilight.', 'happy'),
      d('pip', 'Wait—I think something across the strait just glimmered back!', 'surprised'),
    ],
    { boss: true },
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
    [28, 64],
    'Only one ribbon of blue separates us from the twin islet. Earn coins with a Market and build a bridge to unite both shores.',
    [
      d('oda', 'Over here! Just one narrow ribbon of blue between my dock and yours!', 'happy'),
      d('pip', 'We can bridge that! Wait—how do we pay for the planks?', 'surprised'),
      d('archivist', 'A Market earns honest coin. Lay a bronze-pegged bridge and link both shores.', 'neutral'),
    ],
    [
      d('oda', 'Welcome to my shore, neighbours! Watch the crabs peeking up between the pilings.', 'happy'),
      d('pip', 'I walked over dry water! That never gets old!', 'happy'),
    ],
    { startCoins: 4 },
  ),
  mk(
    7,
    'Twin Stores',
    'bronze',
    2,
    0,
    { count: 2, radii: [2, 2], gaps: [1], connection: 'bridge', flavour: 'coast' },
    [{ type: 'kindOnEachIsland', kind: 'granary' }],
    [28, 62],
    'Protect both islands from sudden squalls. Cross the water and raise a Granary on each shore.',
    [
      d('oda', 'If a squall spoils the grain on one rock, the other should still bake loaves.', 'neutral'),
      d('architect', 'Fair rule. One Granary on each island.', 'neutral'),
    ],
    [
      d('oda', 'Fresh bread rolls across the bridge every sunrise now.', 'happy'),
      d('archivist', 'Neither shore sleeps hungry.', 'happy'),
    ],
    { startCoins: 4 },
  ),
  mk(
    8,
    'Amber Sparks',
    'bronze',
    2,
    2,
    { count: 1, radii: [3], gaps: [], connection: 'none', flavour: 'balanced', needForest: true },
    [{ type: 'score', amount: 70 }],
    [32, 70],
    'A dry wind carries the first threat of fire. Keep coins ready for water, watch the sparks, and help the village thrive.',
    [
      d('archivist', 'A warm dry breeze is rising off the pines—the first real spark risk since landing.', 'worried'),
      d('pip', 'Eek! What if a roof catches?', 'worried'),
      d('architect', 'Keep coins on hand to douse sparks early, and keep building steady.', 'neutral'),
    ],
    [
      d('archivist', 'You met the embers without losing heart.', 'happy'),
      d('pip', 'My ledger smells faintly of woodsmoke and relief.', 'happy'),
    ],
  ),
  mk(
    9,
    'Meadow Crossing',
    'bronze',
    2,
    0,
    { count: 2, radii: [2, 2], gaps: [2], connection: 'bridge', flavour: 'balanced' },
    [{ type: 'buildCount', kind: 'pasture', count: 3 }],
    [28, 62],
    'Two sea hexes separate us from sweet pastureland. Bridge the gap and settle three Pastures.',
    [
      d('oda', 'Two hexes wide out to the sweet grass! My goats are practically pacing the beach.', 'happy'),
      d('pip', 'Three Pastures coming right up—hope they like sea breezes.', 'happy'),
    ],
    [
      d('oda', 'Wool dries on the fences and the flock hums soft as rain.', 'happy'),
    ],
    { startCoins: 8 },
  ),
  mk(
    10,
    'Three Lanterns',
    'bronze',
    2,
    2,
    { count: 3, radii: [2, 2, 2], gaps: [1, 2], connection: 'bridge', flavour: 'balanced' },
    [{ type: 'connectAll' }, { type: 'score', amount: 70 }],
    [30, 70],
    'Three islands curve in a sheltering crescent. Link every shore by bridge into one prosperous haven.',
    [
      d('archivist', 'Three islands form a sheltering crescent against the swell.', 'neutral'),
      d('oda', 'Link all three by bridge and we will light a lantern on every pier.', 'happy'),
      d('architect', 'One haven, stitched together over the water.', 'neutral'),
    ],
    [
      d('archivist', 'From the highest ridge all three shores glow like pearls on a single thread.', 'happy'),
      d('pip', 'Wait—that legend feels a lot closer tonight.', 'happy'),
    ],
    { boss: true, startCoins: 12 },
  ),

  // ── Chapter 3: Iron — "Fire and Stone" ─────────────────────────────────────
  mk(
    11,
    'Iron Veins',
    'iron',
    3,
    0,
    { count: 1, radii: [3], gaps: [], connection: 'none', flavour: 'mountain', needMountain: true },
    [
      { type: 'buildCount', kind: 'quarry', count: 1 },
      { type: 'buildCount', kind: 'smithy', count: 1, minLevel: 2 },
    ],
    [30, 65],
    'Dark seams of iron run beneath these peaks. Carve a Quarry beside the rock and grow a Smithy into a Foundry.',
    [
      d('oda', 'See those dark streaks in the cliff? Proper iron, waiting for a Quarry.', 'neutral'),
      d('pip', 'And a Smithy right beside it grows into a roaring Foundry?', 'surprised'),
      d('architect', 'Let us ring the anvils.', 'happy'),
    ],
    [
      d('oda', 'Fresh iron nails and hinges! Now our bridges mean business.', 'happy'),
    ],
  ),
  mk(
    12,
    'Dry Watch',
    'iron',
    3,
    0,
    { count: 1, radii: [3], gaps: [], connection: 'none', flavour: 'coast', needForest: true },
    [
      { type: 'buildCount', kind: 'watchtower', count: 1 },
      { type: 'surviveHazard', hazard: 'fire' },
    ],
    [30, 68],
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
  ),
  mk(
    13,
    'Island Fair',
    'iron',
    3,
    2,
    { count: 2, radii: [2, 2], gaps: [1], connection: 'bridge', flavour: 'balanced', needMountain: true },
    [{ type: 'distinctKinds', count: 8 }],
    [24, 54],
    'A town truly lives when every craft finds a corner. Unite both islets and raise eight different kinds of buildings.',
    [
      d('oda', 'Travellers say a town only wakes up when every craft has a corner of its own.', 'neutral'),
      d('pip', 'Eight different kinds of buildings across both islands? Like a big Island Fair!', 'happy'),
    ],
    [
      d('archivist', 'Baker, smith, fisher, and potter share the same cobbled lane. My quill can barely keep pace.', 'happy'),
    ],
    { startCoins: 6 },
  ),
  mk(
    14,
    'Ridge Mills',
    'iron',
    3,
    2,
    { count: 1, radii: [3], gaps: [], connection: 'none', flavour: 'mountain', needMountain: true, needForest: true },
    [{ type: 'buildCount', kind: 'workshop', count: 3, minLevel: 2 }],
    [26, 58],
    'Tall pines cling to the granite cliffs. Pair workshops with forests and Bazaars until three Mills turn above the valley.',
    [
      d('pip', 'Look how tall the pines grow up on those cliffs! Perfect for water-bright Mills.', 'happy'),
      d('archivist', 'Pair workshops with forests and Bazaars so three proud Mills spin above the valley.', 'neutral'),
    ],
    [
      d('oda', 'Three timber saws singing together under the ridge. Music to a builder’s ears.', 'happy'),
    ],
  ),
  mk(
    15,
    'The Long Span',
    'iron',
    3,
    0,
    { count: 3, radii: [2, 2, 2], gaps: [2, 3], connection: 'bridge', flavour: 'mountain', needMountain: true },
    [{ type: 'connectAll' }, { type: 'score', amount: 65 }],
    [28, 65],
    'Two wide straits divide this iron-rich trio. Forge lasting bridges to bind all three islands into one stronghold.',
    [
      d('oda', 'Two wide channels this time—three hexes on the far side. Think our purse holds out?', 'worried'),
      d('architect', 'Plan the piers cleanly. Iron bolts will hold the rest.', 'neutral'),
      d('pip', 'One big bridge, coming up!', 'happy'),
    ],
    [
      d('oda', 'Iron bolts laugh at the spray. No wave will pry these islands apart.', 'happy'),
      d('archivist', 'A true feat of patience and timber.', 'happy'),
    ],
    { boss: true, startCoins: 24 },
  ),

  // ── Chapter 4: Medieval — "The Crown of Islands" ───────────────────────────
  mk(
    16,
    'Keep on the Hill',
    'medieval',
    4,
    2,
    { count: 1, radii: [3], gaps: [], connection: 'none', flavour: 'balanced' },
    [{ type: 'buildCount', kind: 'castle', count: 1 }],
    [26, 58],
    'Our people have grown ready for a true landmark. Raise a single Castle above the cottages to watch over the bay.',
    [
      d('archivist', 'Our chronicle deserves a proud stone home above the bay.', 'neutral'),
      d('pip', 'A Castle! With fluttering pennants and a lookout balcony?', 'surprised'),
      d('architect', 'One keep watching softly over every lane.', 'happy'),
    ],
    [
      d('pip', 'Pennants snapping in the salt breeze! Even the gulls look impressed.', 'happy'),
    ],
  ),
  mk(
    17,
    'Bell and Spire',
    'medieval',
    4,
    0,
    { count: 1, radii: [3], gaps: [], connection: 'none', flavour: 'balanced' },
    [{ type: 'buildCount', kind: 'chapel', count: 1, minLevel: 2 }],
    [26, 58],
    'A modest Chapel waits for bells loud enough to reach every lane. Gather four Houses around it to grow a Cathedral.',
    [
      d('archivist', 'A humble Chapel is quiet until neighbours gather close around it.', 'neutral'),
      d('oda', 'Set four Houses within its hush, and it blooms into a soaring Cathedral.', 'happy'),
    ],
    [
      d('archivist', 'When the brass bell swings at sundown, every window glows a shade warmer.', 'happy'),
    ],
  ),
  mk(
    18,
    'Guild Square',
    'medieval',
    4,
    2,
    { count: 1, radii: [3], gaps: [], connection: 'none', flavour: 'balanced' },
    [
      { type: 'buildCount', kind: 'market', count: 2, minLevel: 2 },
      { type: 'buildCount', kind: 'inn', count: 2, minLevel: 2 },
    ],
    [24, 52],
    'Merchants arrive faster than inns can pour cider. Grow two Bazaars and two Guildhouses for every caravan.',
    [
      d('oda', 'Merchants are piling up faster than my kitchen can pour spiced cider!', 'surprised'),
      d('architect', 'Two Bazaars and two Guildhouses—room for every caravan.', 'neutral'),
    ],
    [
      d('pip', 'Music spills out of both Guildhouses past dusk, and everyone’s chalk ledger sparkles!', 'happy'),
    ],
  ),
  mk(
    19,
    'Four Winds',
    'medieval',
    4,
    0,
    { count: 4, radii: [2, 2, 1, 1], gaps: [1, 2, 2], connection: 'bridge', flavour: 'balanced' },
    [{ type: 'connectN', count: 3 }],
    [24, 54],
    'Four scattered islets sit like stepping stones in the morning mist. Link at least three together before the season closes.',
    [
      d('pip', 'Four little islands peeking through the mist like stepping stones!', 'surprised'),
      d('archivist', 'Link at least three of them together before the season closes.', 'neutral'),
    ],
    [
      d('oda', 'Three banners fly over linked piers, and the boatsmen already bet which rock joins next!', 'happy'),
    ],
    { startCoins: 16 },
  ),
  mk(
    20,
    'Crown of Four',
    'medieval',
    4,
    2,
    { count: 4, radii: [2, 2, 1, 1], gaps: [1, 2, 2], connection: 'bridge', flavour: 'balanced' },
    [
      { type: 'connectAll' },
      { type: 'buildCount', kind: 'cottage', count: 3, minLevel: 3 },
    ],
    [24, 54],
    'Bind all four islands and nurture three grand Townhouses where the guild lamps shine.',
    [
      d('archivist', 'Let the whole archipelago wear its crown, Architect.', 'happy'),
      d('oda', 'Link all four shores and raise three grand Townhouses where the guild lamps shine.', 'neutral'),
      d('pip', 'All four! I am bringing my best chalk to draw the map!', 'happy'),
    ],
    [
      d('archivist', 'Four shores sing one chorus through the winter night.', 'happy'),
      d('oda', 'A fresh, gilded page opens in the old chronicle.', 'happy'),
    ],
    { boss: true, startCoins: 20 },
  ),

  // ── Chapter 5: Industrial — "Smoke and Sails" ──────────────────────────────
  mk(
    21,
    'Clean Steam',
    'industrial',
    5,
    0,
    { count: 1, radii: [3], gaps: [], connection: 'none', flavour: 'mountain', needMountain: true },
    [
      { type: 'buildCount', kind: 'factory', count: 1, minLevel: 2 },
      { type: 'noCottageDrop' },
    ],
    [26, 56],
    'Grow a Factory into a Plant beside a Quarry without letting any cottage lose a level.',
    [
      d('wren', 'Copper boilers can push a whole shipyard, if you tuck them well away from bedroom windows.', 'neutral'),
      d('pip', 'So we grow a Factory into a Plant beside a Quarry—without bumping down a single cottage?', 'surprised'),
      d('architect', 'Progress with gentle care.', 'neutral'),
    ],
    [
      d('wren', 'Smooth hum beyond the hill, and every flowerbox untouched. Fine work!', 'happy'),
    ],
  ),
  mk(
    22,
    'White Sails',
    'industrial',
    5,
    0,
    { count: 2, radii: [2, 2], gaps: [4], connection: 'ship', flavour: 'coast', needHarbor: true },
    [{ type: 'shipRoutes', count: 1 }],
    [24, 56],
    'Too deep for stone or timber. Raise a Harbor on each shore to open your very first sea route.',
    [
      d('wren', 'Too wide for timber, too deep for stone—that channel belongs to sails alone.', 'neutral'),
      d('architect', 'A Harbor on each shore opens our first ship route.', 'neutral'),
    ],
    [
      d('pip', 'Look! The first packet boat is gliding across the deep blue with ribbon-tied letters!', 'happy'),
      d('wren', 'Smooth sailing right between the buoys!', 'happy'),
    ],
  ),
  mk(
    23,
    'Three Ports',
    'industrial',
    5,
    2,
    { count: 3, radii: [2, 2, 2], gaps: [5, 5], connection: 'ship', flavour: 'coast', needHarbor: true },
    [{ type: 'shipRoutes', count: 2 }, { type: 'score', amount: 72 }],
    [32, 72],
    'Three distant havens ring the deep basin. Chart two ship routes between Harbors and keep trade brimming.',
    [
      d('wren', 'Three deep-water havens ring this basin like compass points.', 'neutral'),
      d('oda', 'Chart two ship routes between Harbors and keep the quays bustling!', 'happy'),
    ],
    [
      d('wren', 'White sails crisscrossing the bay like moths around a lantern. Feels smaller already!', 'happy'),
    ],
  ),
  mk(
    24,
    'New Quarters',
    'industrial',
    5,
    2,
    { count: 1, radii: [3], gaps: [], connection: 'none', flavour: 'balanced' },
    [{ type: 'buildCount', kind: 'tenement', count: 6 }],
    [22, 50],
    'Crews and families flock inward from every cove. Build six Tenements or Apartments across the town.',
    [
      d('pip', 'Word got out—crews and families are sailing in from every cove!', 'surprised'),
      d('wren', 'They will need warm brick rooms that shrug off boiler clamor. Six Tenements or Apartments should do.', 'neutral'),
    ],
    [
      d('oda', 'Laundry snaps between brick balconies and laughter bounces down every stair.', 'happy'),
    ],
  ),
  mk(
    25,
    'Iron and Tide',
    'industrial',
    5,
    0,
    { count: 4, radii: [2, 2, 2, 1], gaps: [1, 4, 2], connection: 'mixed', flavour: 'coast', needHarbor: true },
    [
      { type: 'minBridges', count: 1 },
      { type: 'shipRoutes', count: 1 },
      { type: 'connectAll' },
      { type: 'score', amount: 75 },
    ],
    [32, 75],
    'Unite all four islands using both sturdy bridges for near channels and Harbor ship routes for far water.',
    [
      d('wren', 'Near channels ask for oak and iron; far water begs for canvas sails.', 'neutral'),
      d('architect', 'Both bridge and ship route—until all four shores meet.', 'neutral'),
      d('pip', 'Nearly ready for the Beacon!', 'happy'),
    ],
    [
      d('wren', 'Carts drum across footbridges while schooners bow past the headland.', 'happy'),
      d('archivist', 'One final turn of the age before the Great Beacon.', 'happy'),
    ],
    { boss: true, startCoins: 12 },
  ),

  // ── Chapter 6: Modern — "The Great Beacon" ─────────────────────────────────
  mk(
    26,
    'Clear Skies',
    'modern',
    6,
    0,
    { count: 1, radii: [3], gaps: [], connection: 'none', flavour: 'balanced' },
    [
      { type: 'buildCount', kind: 'park', count: 1 },
      { type: 'noSmokeOnCottages' },
    ],
    [26, 56],
    'Plant a leafy Park and make sure not a single cottage stands in smoke when the season ends.',
    [
      d('pip', 'Years of busy chimneys left a soft grey haze hovering over the oldest lanes.', 'worried'),
      d('archivist', 'Plant a leafy Park to clear the air—leave not a single cottage in smoke.', 'neutral'),
    ],
    [
      d('pip', 'It smells like wet cedar again! Even the sparrows are singing twice as loud.', 'happy'),
    ],
  ),
  mk(
    27,
    'Steady Hands',
    'modern',
    6,
    2,
    { count: 1, radii: [3], gaps: [], connection: 'none', flavour: 'coast', needForest: true },
    [
      { type: 'buildCount', kind: 'hospital', count: 1 },
      { type: 'surviveHazard', hazard: 'both' },
    ],
    [24, 52],
    'Monsoon tides and winter sparks test every wall. Raise a Hospital and weather both flood and fire without losses.',
    [
      d('wren', 'Monsoon swells and winter sparks at the same time—rough weather even for sea dogs.', 'worried'),
      d('architect', 'A Hospital keeps everyone whole. We weather both without a single loss.', 'neutral'),
    ],
    [
      d('oda', 'Not one home lost to wave or spark. Everyone sleeps easier under that warm lantern.', 'happy'),
    ],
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
    [32, 74],
    'Gather clean sunlight for the Beacon. Raise three Solar Farms and leave every Factory behind.',
    [
      d('archivist', 'If the Great Beacon is to shine night after night, it needs clean sunlight from open sky.', 'neutral'),
      d('pip', 'Three Solar Farms and zero Factories? Crystal clear!', 'happy'),
    ],
    [
      d('wren', 'Three bright arrays drinking the sun in quiet harmony. Clean sky out to the reef!', 'happy'),
    ],
  ),
  mk(
    29,
    'Silver Rails',
    'modern',
    6,
    0,
    { count: 4, radii: [2, 2, 1, 1], gaps: [1, 2, 2], connection: 'bridge', flavour: 'balanced' },
    [{ type: 'kindOnEachIsland', kind: 'railstation', connectedOnly: true }],
    [24, 54],
    'Carry lenses and copper wire between every shore. Place a Rail Station on every connected island.',
    [
      d('oda', 'Glass lenses and copper coils are waiting at every jetty for the Beacon.', 'neutral'),
      d('architect', 'A Rail Station on each connected island links the whole supply line.', 'neutral'),
    ],
    [
      d('pip', 'Hear those soft whistles answering back and forth across the bay? Pure music!', 'happy'),
    ],
    { startCoins: 16 },
  ),
  mk(
    30,
    'The Great Beacon',
    'modern',
    6,
    2,
    { count: 4, radii: [2, 2, 2, 1], gaps: [1, 4, 2], connection: 'mixed', flavour: 'coast', needHarbor: true, needMountain: true },
    [
      { type: 'connectAll' },
      { type: 'allAges' },
      { type: 'score', amount: 60 },
    ],
    [24, 60],
    'Unite all four islands, honour every age from Stone to Modern, and lift a town bright enough to light the Great Beacon.',
    [
      d('archivist', 'This is the hour the legend spoke of, Architect.', 'happy'),
      d('wren', 'The fleet is just beyond the mist bank, waiting for your flare.', 'neutral'),
      d('oda', 'Every age from Stone to Modern, all four shores joined as one.', 'happy'),
      d('architect', 'Let us light the Great Beacon.', 'happy'),
    ],
    [
      d('pip', 'It is blazing amber right into the night!', 'surprised'),
      d('wren', 'And beyond the shoals—white sails answering one by one!', 'happy'),
      d('archivist', 'The lost fleet is coming home.', 'happy'),
    ],
    { boss: true, startCoins: 16 },
  ),
];

export function getLevel(id: number): LevelDef | undefined {
  return LEVELS.find((l) => l.id === id);
}

export function getChapter(id: number): ChapterInfo | undefined {
  return CHAPTERS.find((c) => c.id === id);
}
