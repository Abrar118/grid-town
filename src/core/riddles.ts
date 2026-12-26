import type { DialogueLine, IslandSpec, LevelDef, Mood, ObjectiveCondition, SpeakerId } from './levels';
import { RIDDLE_DATA } from './riddle-data';
import type { AgeId, BuildingKind, MarvelId } from './types';

/** What a riddle is made of. scripts/make-riddles.mjs searches islands and hands from this and stores the best find. */
export interface RiddleSpec {
  id: number;
  name: string;
  age: AgeId;
  chapter: number;
  /** The level that opens it. */
  after: number;
  season: number;
  islands: IslandSpec;
  marvels: MarvelId[];
  goal: 'grow' | 'chain' | 'districts';
  /** Cards in hand, and the kinds they come from. */
  cards: number;
  pool: BuildingKind[];
  summary: string;
  intro: DialogueLine[];
  outro: DialogueLine[];
}

const d = (speaker: SpeakerId, text: string, mood: Mood = 'neutral'): DialogueLine => ({ speaker, text, mood });
const isle = (radius: number, more: Partial<IslandSpec> = {}): IslandSpec => ({ count: 1, radii: [radius], gaps: [], connection: 'none', flavour: 'balanced', ...more });

export const RIDDLE_SPECS: RiddleSpec[] = [
  {
    id: 101, name: 'The Sand Drawing', age: 'stone', chapter: 1, after: 2, season: 0, islands: isle(2), marvels: [], goal: 'grow', cards: 5,
    pool: ['cottage', 'cottage', 'garden', 'garden', 'market', 'farm'],
    summary: 'Someone drew a village in the sand. Same cards, same island, every time. Can you build it?',
    intro: [d('pip', 'Look! Somebody drew a tiny town in the sand, with little arrows.', 'surprised'), d('archivist', 'A riddle of the old builders. No luck in it at all, only order and place.')],
    outro: [d('pip', 'It fits! It all fits! Whoever drew this was very clever. And so are we.', 'happy')],
  },
  {
    id: 102, name: 'Three Corners', age: 'stone', chapter: 1, after: 4, season: 1, islands: isle(2), marvels: ['spring'], goal: 'districts', cards: 6,
    pool: ['cottage', 'cottage', 'garden', 'market', 'market', 'farm', 'farm', 'farm', 'workshop'],
    summary: 'Three corners meet, and meet again. Make as many districts as the cards allow.',
    intro: [d('archivist', 'Every district has three corners. But one building may stand in more than one.'), d('pip', 'Oh! So they can share!', 'surprised')],
    outro: [d('archivist', 'Shared walls, shared warmth. The old builders would nod.', 'happy')],
  },
  {
    id: 103, name: "Oda's Napkin", age: 'bronze', chapter: 2, after: 7, season: 0, islands: isle(2, { flavour: 'coast' }), marvels: [], goal: 'grow', cards: 6,
    pool: ['cottage', 'cottage', 'garden', 'market', 'market', 'granary', 'pasture', 'farm', 'farm'],
    summary: 'Mayor Oda sketched a dream village on a napkin. The goats ate the corner with the answer.',
    intro: [d('oda', 'I had it all worked out on this napkin. Then the goats got to it.', 'worried'), d('architect', 'The cards are all here. We only need the order.')],
    outro: [d('oda', 'That is it exactly! Better than the napkin!', 'happy')],
  },
  {
    id: 104, name: 'Falling Tiles', age: 'bronze', chapter: 2, after: 9, season: 2, islands: isle(2), marvels: ['moonstone'], goal: 'chain', cards: 6,
    pool: ['cottage', 'cottage', 'cottage', 'garden', 'garden', 'market', 'farm', 'farm', 'granary'],
    summary: 'Set them up, then knock them over. Find the one card that starts a chain.',
    intro: [d('pip', 'It is like lining up tiles and tipping the first one!', 'happy'), d('archivist', 'Then the last card you play matters most. Keep it until the rest is ready.')],
    outro: [d('pip', 'Clack, clack, clack! Again, again!', 'happy')],
  },
  {
    id: 105, name: "The Smith's Knot", age: 'iron', chapter: 3, after: 12, season: 1, islands: isle(2, { flavour: 'mountain', needMountain: true }), marvels: [], goal: 'grow', cards: 7,
    pool: ['cottage', 'cottage', 'garden', 'market', 'quarry', 'smithy', 'farm', 'farm'],
    summary: 'The old smith ties one knot for every apprentice. This one is made of houses.',
    intro: [d('oda', 'The smith says nobody has untied this one in forty years.', 'surprised'), d('architect', 'Forty-one would be a poor record. Let us see it.')],
    outro: [d('archivist', 'The smith says nothing. But both corners of that mouth moved.', 'happy')],
  },
  {
    id: 106, name: 'Watchman’s Rounds', age: 'iron', chapter: 3, after: 14, season: 3, islands: isle(3, { flavour: 'coast', shape: 'crescent' }), marvels: ['spring'], goal: 'districts', cards: 7,
    pool: ['cottage', 'garden', 'market', 'fishinghut', 'fishinghut', 'lighthouse', 'watchtower', 'quarry', 'smithy', 'workshop'],
    summary: 'One watchman, one lantern, and a path past every district in town.',
    intro: [d('archivist', 'The watchman walks past every district once a night. Build the walk worth taking.'), d('pip', 'And no dark corners, please.', 'worried')],
    outro: [d('oda', 'Shortest rounds on the coast. The watchman is home for supper.', 'happy')],
  },
  {
    id: 107, name: 'The Bell Maker', age: 'medieval', chapter: 4, after: 17, season: 0, islands: isle(2), marvels: ['moonstone'], goal: 'grow', cards: 7,
    pool: ['cottage', 'cottage', 'cottage', 'garden', 'garden', 'market', 'inn', 'chapel', 'farm'],
    summary: 'A bell only rings true when everything around it is in its place.',
    intro: [d('archivist', 'The bell maker left us a plan and one word: listen.'), d('architect', 'Then we listen for what each building is waiting for.')],
    outro: [d('pip', 'Dinnng! Did you hear that? Perfect!', 'happy')],
  },
  {
    id: 108, name: 'Royal Tiles', age: 'medieval', chapter: 4, after: 19, season: 2, islands: isle(2, { flavour: 'balanced' }), marvels: [], goal: 'chain', cards: 7,
    pool: ['cottage', 'cottage', 'cottage', 'garden', 'garden', 'market', 'market', 'inn', 'farm'],
    summary: 'The queen’s favourite game, played with real houses. One move starts them all.',
    intro: [d('oda', 'They say the old queen played this with real houses. Imagine the noise.', 'surprised'), d('archivist', 'Three growths in a row, from a single card. That was her rule.')],
    outro: [d('archivist', 'The queen would ask for a rematch.', 'happy')],
  },
  {
    id: 109, name: 'Ship in a Bottle', age: 'industrial', chapter: 5, after: 22, season: 1, islands: isle(2, { flavour: 'coast' }), marvels: ['spring'], goal: 'districts', cards: 7,
    pool: ['cottage', 'market', 'market', 'inn', 'chapel', 'harbor', 'tenement', 'factory', 'railstation', 'garden'],
    summary: 'A whole port, on an island the size of a bottle. Captain Wren swears it can be done.',
    intro: [d('wren', 'I built this in a bottle once, on a slow crossing. Took me three weeks.', 'happy'), d('pip', 'We have an afternoon!', 'worried')],
    outro: [d('wren', 'An afternoon! Well, now I feel silly.', 'surprised')],
  },
  {
    id: 110, name: 'Night Shift', age: 'industrial', chapter: 5, after: 24, season: 3, islands: isle(2, { flavour: 'mountain', needMountain: true }), marvels: ['moonstone'], goal: 'grow', cards: 7,
    pool: ['tenement', 'tenement', 'cottage', 'cottage', 'garden', 'market', 'factory', 'quarry', 'smithy'],
    summary: 'The night shift needs homes, light and a short walk to work. In that order? Perhaps not.',
    intro: [d('architect', 'Homes, market, factory. The question is what comes first.'), d('wren', 'Coffee. Coffee comes first.', 'happy')],
    outro: [d('oda', 'Lights on in every window, and nobody late.', 'happy')],
  },
  {
    id: 111, name: 'The Glass Garden', age: 'modern', chapter: 6, after: 27, season: 0, islands: isle(2, { flavour: 'balanced' }), marvels: ['spring'], goal: 'districts', cards: 7,
    pool: ['cottage', 'cottage', 'garden', 'garden', 'park', 'hospital', 'school', 'solar', 'market'],
    summary: 'Parks, schools and sunlight, folded into one small garden city.',
    intro: [d('archivist', 'The last riddles are the oldest. This one asks for a city that breathes.'), d('pip', 'I can already smell the grass.', 'happy')],
    outro: [d('archivist', 'A city that breathes. Yes. That is the answer.', 'happy')],
  },
  {
    id: 112, name: 'The Last Riddle', age: 'modern', chapter: 6, after: 29, season: 2, islands: isle(2), marvels: ['moonstone'], goal: 'chain', cards: 8,
    pool: ['cottage', 'cottage', 'cottage', 'garden', 'garden', 'market', 'market', 'farm', 'farm', 'inn'],
    summary: 'The first builders left one riddle nobody has solved. It ends with everything growing at once.',
    intro: [d('archivist', 'The chronicle ends here. The last page is blank but for eight cards.'), d('architect', 'Then we write it ourselves.', 'happy')],
    outro: [d('archivist', 'And so the last page is full. Shall we start a new book?', 'happy')],
  },
];

const goalOf = (s: RiddleSpec, n: number): ObjectiveCondition =>
  s.goal === 'grow' ? { type: 'grow', count: n } : s.goal === 'chain' ? { type: 'chain', length: n } : { type: 'districts', count: n };

/** A riddle as a level. The generator passes trial data; the game uses RIDDLE_DATA. */
export function riddleLevel(s: RiddleSpec, data = RIDDLE_DATA[s.id]): LevelDef {
  return {
    id: s.id, name: s.name, age: s.age, chapter: s.chapter, startSeason: s.season, islands: s.islands, marvels: s.marvels, after: s.after,
    objective: [goalOf(s, data.goal)],
    seasonTargets: [data.stars[0]],
    starThresholds: data.stars,
    seeds: [data.seed],
    riddle: { seed: data.seed, hand: data.hand, answer: data.answer },
    summary: s.summary, intro: s.intro, outro: s.outro,
  };
}

/** Side levels with no luck in them: a fixed island and hand, and a stored answer (checked in tests/riddles.test.ts). */
export const RIDDLES: LevelDef[] = RIDDLE_SPECS.filter((s) => RIDDLE_DATA[s.id]).map((s) => riddleLevel(s));
