import { NativeScene, probeNative, savedNative, setNative } from './render/native';
import {
  ACHIEVEMENTS,
  AGES,
  BLESSING_COST,
  BUILDINGS,
  arcadeStars,
  bridgeError,
  buildBridge,
  buyBlessing,
  buyLand,
  canBuy,
  canBuyBlessing,
  canExtinguish,
  canPlace,
  choosePolicy,
  choosePower,
  currentSeason,
  dailySeed,
  earnedAchievements,
  EXTINGUISH_COST,
  extinguish,
  gameMode,
  getChapter,
  getLevel,
  islandError,
  islandFootprint,
  islandIds,
  isIslandConnected,
  key,
  landCost,
  newGame,
  place,
  placeAny,
  raiseIsland,
  POWERS,
  previewFree,
  previewPlacement,
  removeBuilding,
  upgradeBuilding,
  upgradeCost,
  reroll,
  scoreCell,
  setFreeHazards,
  spendUndo,
  useFreePower,
  usePower,
} from './core';
import type { BuildingKind, GameEvent, GameMode, GameState, Hex, StepResult, UnlockableKind } from './core/types';
import type { GraphicsSettings } from './render/graphics';
import { browserReaders, loadGround, loadModels } from './render/models';
import { IslandRenderer } from './render/renderer';
import { loadSky } from './render/sky';
import { GameUI } from './ui/ui';
import type { TitleInfo } from './ui/api';
import type { StoryScene } from './ui/arcade';
import { bridgeAvailable, bridgeCostBetween, continueLabel } from './ui/modes-logic';
import { isInstant, kindOptions, needsKind, targetError, validTargets, type PowerMode } from './ui/powers-logic';
import { Sfx } from './audio/sfx';
import {
  addAchievements,
  bestFor,
  bestOverall,
  loadAchievements,
  loadArcadeProgress,
  loadGraphics,
  loadLastMode,
  loadModeRun,
  loadMuted,
  loadSeenChapters,
  loadUnlocked,
  markChapterSeen,
  recordArcadeResult,
  recordEndlessBest,
  recordScore,
  saveGraphics,
  saveLastMode,
  saveModeRun,
  saveMuted,
} from './storage';

const sceneEl = document.getElementById('scene')!;
// Models, textures and the sky are read once, before the first frame.
const loading = document.getElementById('loading');
const readers = browserReaders();
try {
  await Promise.all([
    loadModels(readers.read, readers.texture, (done, total) => {
      if (loading) loading.textContent = `Building the town… ${Math.round((100 * done) / total)}%`;
    }),
    loadGround(),
    loadSky(),
  ]);
} catch (e) {
  if (loading) loading.textContent = 'The town could not be loaded. Please reload the page.';
  throw e;
}
loading?.remove();
const uiEl = document.getElementById('ui')!;

const sfx = new Sfx();
let muted = loadMuted();
sfx.setMuted(muted);
let graphics: GraphicsSettings = loadGraphics();

// A random island sits behind the title screen until a run starts.
let state: GameState = newGame(randomSeed());
let selected: number | null = null;
let freeKind: BuildingKind | null = null;
let hover: { hex: Hex; screen: { x: number; y: number } } | null = null;
/** Free build: aiming a new island over the sea (the Island card is selected). */
let islandAim = false;
let inRun = false;
/** The held or free power being aimed (a power card was clicked), or null. */
let power: PowerMode | null = null;
let powerHl: { state: GameState; mode: PowerMode } | null = null;
/** Active bridge aiming state, or null. */
let bridgeAim: { from: Hex | null } | null = null;
/** State before the last placement or land purchase, for undo. */
let undoPrev: GameState | null = null;
/** Free build: earlier states, newest last. Undo is not rationed there. */
let freeHistory: GameState[] = [];
const FREE_UNDOS = 50;
/** Free build: the placed building whose details are open. */
let inspect: Hex | null = null;
/** Cached hover target so moving within the same hex only repositions the tooltip. */
let hoverCache: { state: GameState; selected: number | null; freeKind: BuildingKind | null; hexKey: string } | null = null;

const renderer = new IslandRenderer(
  sceneEl,
  {
    onHover(hex, screen) {
      hover = hex ? { hex, screen } : null;
      refreshPointer();
    },
    onClick(hex) {
      if (!inRun || state.phase !== 'placing') return;
      if (islandAim) return islandClick(hex);
      if (bridgeAim) return bridgeClick(hex);
      if (power) return powerClick(hex);
      const mode = gameMode(state);
      const cell = state.cells[key(hex)];
      const hasPick = mode === 'free' ? freeKind !== null : selected !== null;
      // Clicking wild land with no card selected buys it.
      if (cell?.locked && !hasPick) {
        if (canBuy(state, hex)) return mode === 'free' ? apply(buyLand(state, hex)) : act(buyLand(state, hex));
        sfx.invalid();
        ui.toast(landCost(state) > state.coins ? `Need ${landCost(state)} coins` : 'Buy land next to your town', 'bad');
        return;
      }
      // Clicking a burning cell with no card selected puts it out (no turn used).
      if (cell?.burning !== undefined && !hasPick) {
        if (canExtinguish(state, hex)) return apply(extinguish(state, hex));
        sfx.invalid();
        ui.toast(`Need ${EXTINGUISH_COST} coins to put it out`, 'bad');
        return;
      }
      if (mode === 'free') {
        if (!freeKind) {
          const next = cell?.building ? hex : null;
          if (next) sfx.select();
          if (next || inspect) {
            inspect = next;
            redraw();
          }
          return;
        }
        if (!canPlace(state, hex, freeKind)) {
          sfx.invalid();
          ui.toast(blockedReason(hex, freeKind), 'bad');
          return;
        }
        apply(placeAny(state, freeKind, hex), true);
        return;
      }
      if (selected === null) return;
      if (!canPlace(state, hex, state.hand[selected].kind)) {
        sfx.invalid();
        ui.toast(blockedReason(hex, state.hand[selected].kind), 'bad');
        return;
      }
      act(place(state, selected, hex));
    },
    onFps(fps) {
      ui.setFps(fps);
    },
  },
  graphics,
);

const ui = new GameUI(
  uiEl,
  {
    onStart(mode) {
      wakeAudio();
      if (mode === 'endless' || mode === 'endless-new') {
        start((mode === 'endless' ? readSlot('endless') : null) ?? newGame(randomSeed(), { mode: 'endless', unlocked: loadUnlocked() }));
        ui.tip('endless');
      } else if (mode === 'free' || mode === 'free-new') {
        start((mode === 'free' ? savedFreeTown() : null) ?? newGame(randomSeed(), { mode: 'free' }));
        ui.tip('free');
      } else {
        const daily = mode === 'daily';
        start(newGame(daily ? dailySeed(new Date()) : randomSeed(), { mode: daily ? 'daily' : 'classic', daily, unlocked: daily ? [] : loadUnlocked() }));
      }
    },
    onOpenArcade() {
      wakeAudio();
      const saved = loadModeRun('arcade');
      const focus = gameMode(state) === 'arcade' && state.levelId ? getLevel(state.levelId)?.chapter : undefined;
      ui.openArcadeMap(loadArcadeProgress(), saved?.levelId ?? null, focus);
    },
    onPlayLevel(levelId) {
      wakeAudio();
      launchArcadeLevel(levelId);
    },
    onContinueLevel(levelId) {
      wakeAudio();
      const saved = loadModeRun('arcade');
      if (saved && saved.levelId === levelId) start(saved);
      else launchArcadeLevel(levelId);
    },
    onRetryLevel() {
      wakeAudio();
      if (state.levelId !== undefined) launchArcadeLevel(state.levelId, true);
    },
    onNextLevel() {
      wakeAudio();
      const next = (state.levelId ?? 0) + 1;
      if (getLevel(next)) launchArcadeLevel(next);
      else ui.openArcadeMap(loadArcadeProgress(), null);
    },
    onReadChapter(chapterId) {
      const ch = getChapter(chapterId);
      if (!ch) return;
      const prog = loadArcadeProgress();
      const bossId = chapterId * 5;
      const scenes: StoryScene[] = [
        { label: `Chapter ${ch.id} \u00b7 Opening`, title: ch.name, lines: ch.opening },
      ];
      if ((prog.bestStars[bossId] ?? 0) >= 1) {
        scenes.push({
          label: chapterId === 6 ? 'Finale' : `Chapter ${ch.id} \u00b7 Closing`,
          title: ch.name,
          lines: ch.closing,
        });
      }
      ui.showStory(scenes);
    },
    onContinue() {
      wakeAudio();
      const saved = loadContinueRun();
      if (saved) start(saved.state);
    },
    onSelectCard(index) {
      if (!inRun || state.phase !== 'placing' || gameMode(state) === 'free') return;
      if (index !== null) {
        setPower(null);
        setBridgeAim(null);
      }
      selected = index !== null && index < state.hand.length ? index : null;
      if (selected !== null) sfx.select();
      redraw();
    },
    onSelectFreeKind(kind) {
      if (!inRun || gameMode(state) !== 'free' || state.phase !== 'placing') return;
      if (kind !== null) {
        setPower(null);
        setBridgeAim(null);
        setIslandAim(false);
        sfx.select();
      }
      inspect = null;
      freeKind = kind;
      redraw();
    },
    onInspect(hex) {
      inspect = hex;
      redraw();
    },
    onUpgrade(hex) {
      const cost = inRun ? upgradeCost(state, hex) : null;
      if (cost === null || state.coins < cost) return;
      apply(upgradeBuilding(state, hex));
      inspect = hex;
      redraw();
    },
    onRemove(hex) {
      if (!inRun || gameMode(state) !== 'free' || !state.cells[key(hex)]?.building) return;
      sfx.collapse();
      apply(removeBuilding(state, hex));
    },
    onSelectFreeIsland(on) {
      if (!inRun || gameMode(state) !== 'free' || state.phase !== 'placing') return;
      if (on) {
        setPower(null);
        setBridgeAim(null);
        freeKind = null;
        sfx.select();
      }
      setIslandAim(on);
      redraw();
    },
    onReroll() {
      if (!inRun || state.phase !== 'placing' || state.rerolls <= 0) return;
      selected = null;
      apply(reroll(state));
    },
    onUndo() {
      if (inRun && gameMode(state) === 'free') {
        const prev = freeHistory.pop();
        if (!prev) return;
        // The disasters switch is a setting, not a move, so it keeps its current position.
        state = setFreeHazards(prev, state.freeHazards !== false);
        inspect = null;
        setPower(null);
        setBridgeAim(null);
        renderer.setState(state);
        renderer.setSeason(currentSeason(state).id);
        saveCurrentRun(state);
        redraw();
        return;
      }
      if (!inRun || !undoPrev || state.phase !== 'placing') return;
      try {
        state = spendUndo(undoPrev, state);
      } catch {
        ui.toast('Nothing to undo', 'info');
        return;
      }
      undoPrev = null;
      selected = null;
      setPower(null);
      setBridgeAim(null);
      renderer.setState(state);
      saveCurrentRun(state);
      redraw();
    },
    onBuyBlessing() {
      if (!inRun || state.phase !== 'placing' || gameMode(state) === 'free') return;
      if (!canBuyBlessing(state)) {
        sfx.invalid();
        ui.toast((state.powerOffer ?? []).length > 0 ? 'Choose a power card first' : state.coins < BLESSING_COST ? `Need ${BLESSING_COST} coins` : 'Both power slots are full', 'bad');
        return;
      }
      apply(buyBlessing(state));
    },
    onChoosePower(id) {
      if (!inRun || !(state.powerOffer ?? []).includes(id)) return;
      sfx.policy();
      apply(choosePower(state, id));
    },
    onUsePower(id) {
      if (!inRun || state.phase !== 'placing') return;
      if (id === null || (power?.id === id && !power.free)) {
        setPower(null);
        redraw();
      } else if ((state.powers ?? []).includes(id)) {
        setBridgeAim(null);
        if (isInstant(id)) return act(usePower(state, id));
        selected = null;
        setPower({ id, step: 'target' });
        sfx.select();
        redraw();
      }
    },
    onUseFreePower(id) {
      if (!inRun || gameMode(state) !== 'free' || state.phase !== 'placing') return;
      if (id === null || (power?.id === id && power.free)) {
        setPower(null);
        redraw();
      } else {
        setBridgeAim(null);
        setIslandAim(false);
        freeKind = null;
        setPower({ id, step: 'target', free: true });
        sfx.select();
        redraw();
      }
    },
    onToggleBridge() {
      if (!inRun || state.phase !== 'placing' || !bridgeAvailable(state)) return;
      if (bridgeAim) {
        setBridgeAim(null);
      } else {
        selected = null;
        freeKind = null;
        setPower(null);
        setIslandAim(false);
        setBridgeAim({ from: null });
        sfx.select();
        ui.tip('bridges');
      }
      redraw();
    },
    onToggleFreeHazards() {
      if (!inRun || gameMode(state) !== 'free') return;
      const next = state.freeHazards === false;
      state = setFreeHazards(state, next);
      renderer.setState(state);
      saveCurrentRun(state);
      ui.toast(`Disasters turned ${next ? 'on' : 'off'}`, 'info');
      redraw();
    },
    onChoosePolicy(id) {
      if (state.phase !== 'choosingPolicy') return;
      sfx.policy();
      apply(choosePolicy(state, id));
    },
    onToggleMute() {
      muted = !muted;
      sfx.setMuted(muted);
      saveMuted(muted);
      redraw();
    },
    onMenu() {
      selected = null;
      freeKind = null;
      setIslandAim(false);
      setPower(null);
      setBridgeAim(null);
      ui.setOverSuppressed(false);
      redraw();
      ui.showTitle(titleInfo());
    },
    onChangeGraphics(next) {
      const meshChanged = next.meshDetail !== graphics.meshDetail;
      graphics = next;
      saveGraphics(next);
      renderer.setGraphics(next);
      ui.setGraphics(next);
      hoverCache = null;
      if (meshChanged) ui.invalidateThumbs();
      if (!inRun) ui.showTitle(titleInfo());
      else redraw();
    },
  },
  (kind, level) => renderer.thumbnail(kind, level),
);

ui.setGraphics(graphics);
ui.attachSound(sfx.mixer);
void probeNative().then(async (probe) => {
  if (!probe?.supported) return;
  const pick = async (rt: boolean): Promise<boolean> => {
    const on = await setNative(rt);
    renderer.native = on ? new NativeScene() : null;
    return on;
  };
  const on = savedNative() && (await pick(true));
  ui.attachRenderer(on, `Hardware ray tracing on ${probe.adapter} (${probe.backend}) \u00b7 preview`, pick);
});
renderer.setState(state);
renderer.setSeason(currentSeason(state).id);
ui.showTitle(titleInfo());

// Request bubbles follow the camera, so they are repositioned every frame.
(function bubbles() {
  if (inRun) ui.placeRequestBubbles(state, (h) => renderer.project(h));
  sfx.setAmbience(renderer.ambienceLook());
  requestAnimationFrame(bubbles);
})();

function wakeAudio(): void {
  sfx.unlock();
  sfx.startAmbience();
}

function saveCurrentRun(s: GameState, clear = false): void {
  const mode = gameMode(s);
  saveModeRun(mode, clear ? null : s);
  if (clear) {
    if (loadLastMode() === mode) saveLastMode(null);
  } else {
    saveLastMode(mode);
  }
}

/** A slot's unfinished run. An old save lives in the classic slot even when it was a Daily: move it to its own slot so it can't come back after it ends. */
function readSlot(m: GameMode): GameState | null {
  const s = loadModeRun(m);
  if (!s || s.phase === 'won' || s.phase === 'lost') return null;
  const actual = gameMode(s);
  if (actual !== m) {
    saveModeRun(m, null);
    if (!loadModeRun(actual)) saveModeRun(actual, s);
    return null;
  }
  return s;
}

/** The saved free build town, or null when there is none or nothing was done in it yet. */
function savedFreeTown(): GameState | null {
  const s = readSlot('free');
  return s && (s.turn > 0 || s.landBought > 0 || islandIds(s).length > 1) ? s : null;
}

function loadContinueRun(): { mode: GameMode; state: GameState } | null {
  const last = loadLastMode();
  if (last) {
    const s = readSlot(last);
    if (s) return { mode: last, state: s };
  }
  const order: GameMode[] = ['classic', 'arcade', 'endless', 'free', 'daily'];
  for (const m of order) {
    const s = readSlot(m);
    if (s) return { mode: m, state: s };
  }
  return null;
}

function launchArcadeLevel(levelId: number, skipChapterIntro = false): void {
  const lvl = getLevel(levelId);
  if (!lvl) return;
  const ch = getChapter(lvl.chapter);
  const isFirstOfChapter = levelId === (lvl.chapter - 1) * 5 + 1;
  const seen = loadSeenChapters();
  const begin = () => {
    const s = newGame(randomSeed(), { mode: 'arcade', levelId });
    start(s);
    ui.tip('arcade');
    if (bridgeAvailable(s)) ui.tip('bridges');
  };
  const scenes: StoryScene[] = [];
  if (!skipChapterIntro && isFirstOfChapter && ch && !seen.includes(ch.id)) {
    markChapterSeen(ch.id);
    scenes.push({ label: `Chapter ${ch.id} \u00b7 Opening`, title: ch.name, lines: ch.opening });
  }
  if (!skipChapterIntro && lvl.intro.length > 0) {
    scenes.push({ label: `Level ${lvl.id} \u00b7 ${lvl.name}`, title: ch?.name ?? lvl.name, lines: lvl.intro });
  }
  if (scenes.length > 0) {
    ui.showStory(scenes, begin);
  } else {
    begin();
  }
}

function start(s: GameState): void {
  state = s;
  selected = null;
  freeKind = null;
  setIslandAim(false);
  setPower(null);
  setBridgeAim(null);
  undoPrev = null;
  freeHistory = [];
  inspect = null;
  inRun = true;
  ui.setOverSuppressed(false);
  renderer.setState(state);
  renderer.setSeason(currentSeason(state).id);
  saveCurrentRun(state);
  redraw();
  if (gameMode(state) === 'classic' || gameMode(state) === 'daily') ui.tip('start');
}

/** A move that can be undone. */
function act(result: StepResult): void {
  undoPrev = state;
  apply(result);
}

function apply(result: StepResult, keepFreeKind = false): void {
  const seasonBefore = state.seasonIndex;
  if (gameMode(state) === 'free') freeHistory = [...freeHistory.slice(1 - FREE_UNDOS), state];
  inspect = null;
  state = result.state;
  selected = null;
  if (!keepFreeKind) {
    freeKind = null;
    setIslandAim(false);
  }
  setPower(null);
  setBridgeAim(null);
  if (state.seasonIndex !== seasonBefore || state.phase !== 'placing') undoPrev = null;
  renderer.setState(state);
  renderer.playEvents(result.events);
  for (const e of result.events) react(e);
  const done = state.phase === 'won' || state.phase === 'lost';
  saveCurrentRun(state, done);
  redraw();
}

function react(e: GameEvent): void {
  switch (e.type) {
    case 'placed':
      sfx.place();
      ui.nextTip();
      // Free build has no targets, rerolls or land prices, so those tips would mislead there.
      if (gameMode(state) !== 'free') {
        ui.tip('score');
        if (state.turn >= 2) ui.tip('tools');
      }
      if (Object.values(state.cells).some((c) => c.polluted)) ui.tip('pollution');
      break;
    case 'grew':
      ui.tip('grow');
      // The renderer staggers growth by chain step; keep the sound in step with it.
      setTimeout(() => sfx.grow(e.chainStep), e.chainStep * 350);
      break;
    case 'chain':
      ui.tip('chain');
      setTimeout(() => {
        sfx.chain(e.length);
        ui.toast(`Chain ×${e.length}!  +${e.bonus}`, 'good');
      }, e.length * 350);
      break;
    case 'landBought':
      sfx.landBought();
      break;
    case 'requestNew':
      ui.tip('request');
      break;
    case 'requestDone':
      sfx.requestDone();
      ui.toast(`Wish granted!  +${e.bonus}`, 'good');
      break;
    case 'requestFailed':
      sfx.requestFailed();
      ui.toast(`A resident moved out  −${e.penalty}`, 'bad');
      break;
    case 'floodWarning':
      ui.tip('flood');
      break;
    case 'flood':
      if (e.hits.length) {
        sfx.flood();
        ui.toast('The monsoon flooded the coast', 'bad');
      }
      break;
    case 'fireWarning':
      ui.tip('fireWarning');
      break;
    case 'fireStart':
      sfx.crackle();
      ui.toast('A dry spell sparked a fire!', 'bad');
      ui.tip('fire');
      break;
    case 'fireSpread':
      sfx.crackle();
      break;
    case 'burnedDown':
      sfx.collapse();
      if (e.kind) ui.toast(`Fire destroyed a ${BUILDINGS[e.kind].names[0].toLowerCase()}`, 'bad');
      break;
    case 'extinguished':
      sfx.hiss();
      ui.toast(`Fire put out  \u2212${e.cost} coins`, 'good');
      break;
    case 'coins':
      sfx.coin();
      if (gameMode(state) === 'free') break;
      ui.tip('coins');
      if (state.coins >= landCost(state)) ui.tip('land');
      break;
    case 'seasonEnd':
      if (e.passed) sfx.seasonPassed();
      else sfx.seasonFailed();
      break;
    case 'policyOffered':
      ui.tip('policy');
      break;
    case 'blessing':
      sfx.requestDone();
      ui.toast((state.powerOffer ?? []).length > 0 ? 'A Blessing! Choose a power card' : 'A Blessing is waiting: use a power card to free a slot', 'good');
      ui.tip('blessing');
      break;
    case 'powerUsed':
      if (e.id === 'axe' || e.id === 'blasting') sfx.collapse();
      else if (e.id === 'drain') sfx.hiss();
      else if (e.id === 'move') sfx.place();
      break;
    case 'seasonStart':
      renderer.setSeason(e.season);
      break;
    case 'ageStart': {
      const age = AGES.find((a) => a.id === e.age)!;
      const joined = state.unlocked.filter((k) => BUILDINGS[k].age === e.age).map((k) => BUILDINGS[k].names[0]);
      ui.toast(`The ${age.name} begins${joined.length ? `  \u00b7  New cards: ${joined.join(', ')}` : ''}`, 'info', 4200);
      break;
    }
    case 'bridgeBuilt':
      sfx.place();
      ui.toast(e.cost > 0 ? `Bridge built  \u2212${e.cost} coins` : 'Bridge built!', 'good');
      break;
    case 'islandRaised':
      sfx.place();
      ui.toast('A new island rises from the sea!', 'good');
      break;
    case 'islandConnected':
      sfx.requestDone();
      ui.toast(e.via === 'ship' ? 'Ship route connected an island!' : 'Island connected!', 'good', 2600);
      break;
    case 'gameOver':
      finishRun(e.won);
      break;
  }
}

function finishRun(won: boolean): void {
  if (won) sfx.win();
  const mode = gameMode(state);
  if (mode === 'arcade' && state.levelId !== undefined) {
    const stars = arcadeStars(state);
    const prog = recordArcadeResult(state.levelId, stars);
    const bestStars = (prog.bestStars[state.levelId] ?? 0) as 0 | 1 | 2 | 3;
    const lvl = getLevel(state.levelId);
    const ch = lvl ? getChapter(lvl.chapter) : undefined;
    const scenes: StoryScene[] = [];
    if (won && lvl) {
      scenes.push({ label: `Level ${lvl.id} \u00b7 Complete`, title: lvl.name, lines: lvl.outro });
      if (lvl.boss && ch) {
        scenes.push({
          label: lvl.id === 30 ? 'Finale' : `Chapter ${ch.id} \u00b7 Closing`,
          title: ch.name,
          lines: ch.closing,
        });
      }
    }
    if (scenes.length > 0) {
      ui.setOverSuppressed(true);
      setTimeout(() => {
        const snap = renderer.snapshot();
        ui.showRunSummary([], snap, false, { arcade: { stars, bestStars, levelId: state.levelId! } });
        ui.showStory(scenes, () => ui.setOverSuppressed(false));
      }, 900);
    } else {
      setTimeout(() => {
        ui.showRunSummary([], renderer.snapshot(), false, { arcade: { stars, bestStars, levelId: state.levelId! } });
      }, 900);
    }
    return;
  }
  if (mode === 'endless') {
    const seasons = state.seasonsCompleted ?? 0;
    const years = state.year ?? Math.floor(seasons / 4) + 1;
    const { best, isNew } = recordEndlessBest(state.score, years, seasons);
    setTimeout(() => {
      ui.showRunSummary([], renderer.snapshot(), isNew, { endless: { best, seasons, years } });
    }, 900);
    return;
  }
  const { isNew } = recordScore(state.seed, state.score);
  const earnedIds = earnedAchievements(state);
  const infos = ACHIEVEMENTS.filter((a) => earnedIds.includes(a.id));
  const unlocks = infos.flatMap((a) => (a.unlocks ? [a.unlocks] : []));
  const fresh = new Set(addAchievements(earnedIds, unlocks as UnlockableKind[]));
  const shown = infos
    .filter((a) => fresh.has(a.id))
    .map((a) => ({ name: a.name, text: a.text, unlocks: a.unlocks ? BUILDINGS[a.unlocks].names[0] : undefined }));
  // Let the last animations settle before taking the postcard picture.
  setTimeout(() => ui.showRunSummary(shown, renderer.snapshot(), isNew), 900);
}

function titleInfo(): TitleInfo {
  const earned = new Set(loadAchievements());
  const cont = loadContinueRun();
  return {
    canContinue: cont !== null,
    hasFreeTown: savedFreeTown() !== null,
    hasEndlessRun: (readSlot('endless')?.turn ?? 0) > 0,
    continueLabel: cont ? continueLabel(cont.mode, cont.state) : 'Continue',
    bestOverall: bestOverall(),
    bestToday: bestFor(dailySeed(new Date())),
    unlocked: loadUnlocked(),
    graphics,
    achievements: ACHIEVEMENTS.map((a) => ({
      id: a.id,
      name: a.name,
      text: a.text,
      earned: earned.has(a.id),
      unlocks: a.unlocks ? BUILDINGS[a.unlocks].names[0] : undefined,
    })),
  };
}

/** Starts or stops aiming a power; the old highlights go with it. */
function setPower(next: PowerMode | null): void {
  if (power === next) return;
  power = next;
  powerHl = null;
  hoverCache = null;
  if (next) selected = null;
  else renderer.setHighlights([]);
  ui.setPowerMode(next);
}

/** Starts or stops aiming a new island; the sea becomes pickable while aiming. */
function setIslandAim(on: boolean): void {
  if (islandAim === on) return;
  islandAim = on;
  hoverCache = null;
  renderer.setSeaPicking(on);
  if (!on) renderer.setIslandPreview(null, false);
}

function islandClick(hex: Hex): void {
  const err = islandError(state, hex);
  if (err) {
    sfx.invalid();
    ui.toast(err.charAt(0).toUpperCase() + err.slice(1), 'bad');
    return;
  }
  apply(raiseIsland(state, hex), true);
}

/** Starts or stops aiming a bridge. */
function setBridgeAim(next: { from: Hex | null } | null): void {
  bridgeAim = next;
  hoverCache = null;
  if (!next) {
    renderer.setBridgePreview(null, null, false);
    ui.setBridgeMode(false, null);
    return;
  }
  const text = next.from
    ? 'Bridge: click a land hex on another island'
    : 'Bridge: click a land hex on a connected island';
  ui.setBridgeMode(true, text, () => {
    setBridgeAim(null);
    redraw();
  });
}

function bridgeClick(hex: Hex): void {
  const cell = state.cells[key(hex)];
  if (!cell || cell.terrain === 'water') {
    sfx.invalid();
    ui.toast('Click a land hex for the bridge', 'bad');
    return;
  }
  if (!bridgeAim?.from) {
    if (!isIslandConnected(state, cell.islandId ?? 0)) {
      sfx.invalid();
      ui.toast('Start on a connected island', 'bad');
      return;
    }
    sfx.select();
    setBridgeAim({ from: hex });
    refreshPointer();
    return;
  }
  if (bridgeAim.from.q === hex.q && bridgeAim.from.r === hex.r) {
    setBridgeAim({ from: null });
    refreshPointer();
    return;
  }
  const err = bridgeError(state, bridgeAim.from, hex);
  if (err) {
    sfx.invalid();
    ui.toast(err.charAt(0).toUpperCase() + err.slice(1), 'bad');
    return;
  }
  act(buildBridge(state, bridgeAim.from, hex));
}

function powerClick(hex: Hex): void {
  const mode = power!;
  const err = targetError(state, mode, hex);
  if (err) {
    sfx.invalid();
    ui.toast(err, 'bad');
    return;
  }
  const { id, free } = mode;
  const runPower = (args: { at?: Hex; to?: Hex; kind?: BuildingKind }) =>
    free ? apply(useFreePower(state, id, args)) : act(usePower(state, id, args));
  if (id === 'move') {
    if (mode.step === 'dest') return runPower({ at: mode.at, to: hex });
    sfx.select();
    setPower({ id, step: 'dest', at: hex, free });
    redraw();
  } else if (needsKind(id)) {
    ui.pickPowerKind({ title: `${POWERS[id].name}: choose a card`, options: kindOptions(state, id, hex, free) }, (kind) => {
      if (power?.id === id && state.phase === 'placing') runPower({ at: hex, kind });
    });
  } else {
    runPower({ at: hex });
  }
}

function redraw(): void {
  hoverCache = null;
  powerHl = null;
  ui.render(state, selected, muted, freeKind, islandAim, { undos: freeHistory.length, inspect });
  refreshPointer();
}

/** Ghost, highlights and tooltip all follow the hovered hex and the selected card. */
function refreshPointer(): void {
  if (inRun && islandAim) {
    renderer.setGhost(null, null, false);
    renderer.setHighlights([]);
    ui.showTooltip(null);
    if (hover) {
      const err = islandError(state, hover.hex);
      renderer.setIslandPreview(islandFootprint(hover.hex), err === null);
      ui.showPowerTip(err === null ? 'Raise an island here' : err.charAt(0).toUpperCase() + err.slice(1), hover.screen, err === null ? 'good' : 'bad');
    } else {
      renderer.setIslandPreview(null, false);
      ui.showPowerTip(null);
    }
    return;
  }
  if (inRun && bridgeAim) {
    renderer.setGhost(null, null, false);
    renderer.setHighlights([]);
    ui.showTooltip(null);
    if (bridgeAim.from && hover && state.cells[key(hover.hex)]) {
      const same = bridgeAim.from.q === hover.hex.q && bridgeAim.from.r === hover.hex.r;
      if (same) {
        renderer.setBridgePreview(null, null, false);
        ui.showPowerTip('Bridge start (click to reset)', hover.screen, 'good');
      } else {
        const err = bridgeError(state, bridgeAim.from, hover.hex);
        const cost = bridgeCostBetween(state, bridgeAim.from, hover.hex);
        renderer.setBridgePreview(bridgeAim.from, hover.hex, err === null);
        if (err === null) {
          const msg = cost === 0 ? 'Build bridge (free)' : `Build bridge (${cost ?? 0} coins)`;
          ui.showPowerTip(msg, hover.screen, 'good');
        } else {
          const label = err.charAt(0).toUpperCase() + err.slice(1);
          const extra = cost !== null && cost > 0 && !/coin/i.test(err) ? ` (${cost} coins)` : '';
          ui.showPowerTip(`${label}${extra}`, hover.screen, 'bad');
        }
      }
    } else {
      renderer.setBridgePreview(null, null, false);
      ui.showPowerTip(null);
    }
    return;
  }
  if (inRun && power) {
    if (!powerHl || powerHl.state !== state || powerHl.mode !== power) {
      powerHl = { state, mode: power };
      renderer.setHighlights(validTargets(state, power).map((at) => ({ at, delta: 1 })));
    }
    renderer.setGhost(null, null, false);
    ui.showTooltip(null);
    ui.showPowerTip(hover && state.cells[key(hover.hex)] ? targetError(state, power, hover.hex) : null, hover?.screen);
    return;
  }
  if (!inRun || !hover || !state.cells[key(hover.hex)]) {
    hoverCache = null;
    renderer.setGhost(null, null, false);
    renderer.setHighlights([]);
    ui.showTooltip(null);
    return;
  }
  const { hex, screen } = hover;
  const hk = key(hex);
  if (hoverCache && hoverCache.state === state && hoverCache.selected === selected && hoverCache.freeKind === freeKind && hoverCache.hexKey === hk) {
    ui.moveTooltip(screen);
    return;
  }
  hoverCache = { state, selected, freeKind, hexKey: hk };
  const cell = state.cells[hk];
  const mode = gameMode(state);
  const isFree = mode === 'free';
  const placingKind = state.phase === 'placing' ? (isFree ? freeKind : selected !== null ? state.hand[selected].kind : null) : null;
  const preview = !placingKind ? null : isFree ? previewFree(state, placingKind, hex) : previewPlacement(state, selected!, hex);
  const req = state.requests.find((r) => r.at.q === hex.q && r.at.r === hex.r);

  renderer.setGhost(placingKind, placingKind ? hex : null, preview !== null);
  renderer.setHighlights(preview ? preview.perCell : []);
  ui.showTooltip({
    cell,
    breakdown: scoreCell(state, hex),
    preview,
    blocked: placingKind && !preview && !cell.building ? blockedReason(hex, placingKind) : null,
    screen,
    hex,
    land: cell.locked && canBuyShape(hex) ? { cost: landCost(state), affordable: canBuy(state, hex) } : null,
    request: req ? { text: req.text, turnsLeft: Math.max(0, req.dueTurn - state.turn) } : null,
  });
}

/** A locked cell that touches open land: buyable apart from coins. */
function canBuyShape(hex: Hex): boolean {
  return canBuy({ ...state, coins: Number.MAX_SAFE_INTEGER }, hex);
}

function blockedReason(hex: Hex, kind?: BuildingKind): string {
  const cell = state.cells[key(hex)];
  if (!cell) return 'That is the sea';
  if (cell.locked && gameMode(state) === 'free') return 'Open this land first (deselect your card, then click it)';
  if (cell.locked) return 'Buy this land first (deselect your card, then click it)';
  if (cell.burning !== undefined) return 'It is on fire (deselect your card, then click to put it out)';
  if (cell.building) return 'Something is already built there';
  if (!isIslandConnected(state, cell.islandId ?? 0)) {
    return 'Connect this island first';
  }
  if (cell.terrain === 'mountain') return "Can't build on a mountain";
  if (cell.terrain === 'forest') return "Can't build in the forest";
  if (cell.terrain === 'water') return "Can't build on water";
  if (kind === 'lighthouse') return 'Lighthouses go on sand';
  if (kind === 'fishinghut') return 'Fishing Huts go on sand';
  if (kind === 'harbor') return 'Harbors go on coastal sand';
  if (kind === 'quarry') return 'Quarries must touch a mountain';
  if (kind === 'castle') return 'Only one Castle in the whole town';
  return "Can't build there";
}

// Right-click (without dragging the camera) cancels an aimed power or bridge.
let rightDown: { x: number; y: number } | null = null;
sceneEl.addEventListener('pointerdown', (e) => {
  rightDown = e.button === 2 ? { x: e.clientX, y: e.clientY } : null;
});
sceneEl.addEventListener('pointerup', (e) => {
  const d = rightDown;
  rightDown = null;
  if (e.button === 2 && d && (power || bridgeAim || islandAim) && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) {
    setIslandAim(false);
    setPower(null);
    setBridgeAim(null);
    redraw();
  }
});

function randomSeed(): number {
  return Math.floor(Math.random() * 2 ** 31);
}

// Dev-only handle for poking the game from the browser console.
if (import.meta.env.DEV) {
  Object.assign(window, {
    gridTown: {
      renderer,
      getState: () => state,
      getGraphics: () => graphics,
      setGraphics: (next: GraphicsSettings) => {
        const meshChanged = next.meshDetail !== graphics.meshDetail;
        graphics = next;
        saveGraphics(next);
        renderer.setGraphics(next);
        ui.setGraphics(next);
        hoverCache = null;
        if (meshChanged) ui.invalidateThumbs();
        if (!inRun) ui.showTitle(titleInfo());
        else redraw();
      },
      openSettings: (on = true) => ui.openSettings(on),
      place: (i: number, h: Hex) => act(place(state, i, h)),
      buy: (h: Hex) => act(buyLand(state, h)),
      previewPlacement,
      canPlace,
      canBuy,
      /** Sets a cell on fire right away (a building or forest), e.g. ignite({ q: 0, r: 0 }). Dev only. */
      ignite: (h: Hex) => {
        const k = key(h);
        state = { ...state, cells: { ...state.cells, [k]: { ...state.cells[k], burning: 0 } } };
        renderer.setState(state);
        redraw();
      },
      /** Replaces the state, e.g. to stage a scene for the tutorial screenshots. Dev only. */
      patch: (fn: (s: GameState) => GameState) => {
        state = fn(state);
        renderer.setState(state);
        redraw();
      },
      /** Gives coins, for testing extinguishing. */
      addCoins: (n: number) => {
        state = { ...state, coins: state.coins + n };
        redraw();
      },
    },
  });
}
