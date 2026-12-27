import { installCardDrag } from './ui/card-drag';
import { installHoldTips } from './ui/hold-tip';
import { NativeScene, probeNative, savedNative, setNative } from './render/native';
import {
  CHAPTERS,
  LEVELS,
  ACHIEVEMENTS,
  AGES,
  BLESSING_COST,
  BUILDINGS,
  arcadeStars,
  bridgeError,
  bridgeLook,
  buildBridge,
  buildMaglev,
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
  isFuture,
  islandError,
  islandFootprint,
  islandIds,
  districtSpots,
  growthNeeds,
  hexLineBetween,
  isRiddle,
  layWay,
  linkAt,
  maglevCost,
  maglevError,
  maglevPath,
  nuclearTools,
  parseKey,
  stormStrike,
  suggestMove,
  STORMS,
  districtById,
  isIslandConnected,
  key,
  landCost,
  newGame,
  place,
  placeAny,
  raiseIsland,
  POWER,
  POWERS,
  previewFree,
  previewPlacement,
  removeBuilding,
  removeLink,
  upgradeBuilding,
  upgradeCost,
  reroll,
  scoreCell,
  setFreeHazards,
  spendUndo,
  useFreePower,
  usePower,
  wayCost,
  wayError,
} from './core';
import type { BridgeType, BuildingKind, GameEvent, GameMode, GameState, Hex, IslandPlan, RelicId, StepResult, UnlockableKind, Way } from './core/types';
import type { GraphicsSettings } from './render/graphics';
import { browserReaders, loadGround, loadModels } from './render/models';
import { IslandRenderer } from './render/renderer';
import { loadSky } from './render/sky';
import { GameUI } from './ui/ui';
// After ui.ts: the campaign's styles build on the shared ones.
import { CampaignMode, campaignLabel, campaignSeason, sceneOf } from './campaign-mode';
import { grownWorld, type Campaign } from './campaign';
import type { TitleInfo } from './ui/api';
import type { StoryScene } from './ui/arcade';
import { CHESTS, MAX_EQUIPPED, chapterStars, islandSeed } from './ui/journey';
import { buildWorld, nodeAt, type World } from './ui/world';
import { bridgeAvailable, bridgeCostBetween, continueLabel } from './ui/modes-logic';
import { ISLAND_STEP_EVENT, bridgeTypeInfo, islandPlanInfo, islandSizes, stepIslandSize, type LinkTool } from './ui/nuclear-ui';
import { isInstant, kindOptions, needsKind, targetError, validTargets, type PowerMode } from './ui/powers-logic';
import { Sfx } from './audio/sfx';
import { desktopApp, initShell } from './shell';
import {
  addAchievements,
  bestFor,
  bestOverall,
  loadAchievements,
  foundDistrict,
  loadArcadeProgress,
  loadCampaign,
  loadDistricts,
  nextIsland,
  openChest,
  sailPast,
  saveEquipped,
  type ArcadeProgress,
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

initShell();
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
/** The made-up campaign behind the title screen: any seed works, this one looks good. */
const TITLE_SEED = 12;
sfx.setMuted(muted);
let graphics: GraphicsSettings = loadGraphics();

let state: GameState = newGame(randomSeed());
let selected: number | null = null;
let freeKind: BuildingKind | null = null;
let hover: { hex: Hex; screen: { x: number; y: number } } | null = null;
/** Free build: aiming a new island over the sea (the Island card is selected). */
let islandAim = false;
let islandPlan: IslandPlan = 'natural';
let inRun = false;
/** The held or free power being aimed (a power card was clicked), or null. */
let power: PowerMode | null = null;
let powerHl: { state: GameState; mode: PowerMode } | null = null;
/** Active bridge aiming state, or null. */
let bridgeAim: { from: Hex | null; type: BridgeType } | null = null;
let bridgeType: BridgeType = 'timber';
let bridgeTypePicked = false;
/** Active way (road / railway), maglev, and remove-link aiming modes. */
let wayAim: Way | null = null;
let maglevAim: { from: Hex | null } | null = null;
let removeLinkAim = false;
let wayDragging = false;
let wayDragKey: string | null = null;
let wayDragUndo: GameState | null = null;
let wayDragMoved = false;
let lastMaglevCost = 0;
/** State before the last placement or land purchase, for undo. */
let undoPrev: GameState | null = null;
/** Free build: earlier states, newest last. Undo is not rationed there. */
let freeHistory: GameState[] = [];
const FREE_UNDOS = 50;
/** The title screen's own world is on screen (see showTitleWorld). */
let onTitle = false;
let showcase: Campaign | null = null;
/** Riddles: every earlier state, so any number of cards can be taken back. */
let riddleHistory: GameState[] = [];
/** The Arcade map, while it is open (the renderer then shows its state instead of the run's). */
let world: World | null = null;
/** Progress the map last showed: opening it after a win replays the change. */
let mapProgress: ArcadeProgress | null = null;
/** The move Hint is pointing at, until the state or the picked card changes. */
let hint: { state: GameState; at: Hex[] } | null = null;
/** Free build: the placed building whose details are open. */
let inspect: Hex | null = null;
/** Cached hover target so moving within the same hex only repositions the tooltip. */
let hoverCache: { state: GameState; selected: number | null; freeKind: BuildingKind | null; hexKey: string } | null = null;

/** A tap or click on a hex, or a card dropped there. */
function mapClick(hex: Hex): void {
  if (campaign.active) return campaign.onClick(hex);
  if (world) {
    const node = nodeAt(world, hex);
    if (node) ui.pickMapNode(node);
    return;
  }
  if (!inRun || state.phase !== 'placing') return;
  if (islandAim) return islandClick(hex);
  if (bridgeAim) return bridgeClick(hex);
  if (wayAim) return void wayClick(hex);
  if (maglevAim) return maglevClick(hex);
  if (removeLinkAim) return removeLinkClick(hex);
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
  if (selected === null) {
    // Touch has no hover: a tap with no card picked shows what the hex scores.
    if (window.matchMedia('(hover: none)').matches) {
      const at = renderer.project(hex);
      const rect = sceneEl.getBoundingClientRect();
      renderer.aimAt({ x: at.x + rect.left, y: at.y + rect.top });
    }
    return;
  }
  if (!canPlace(state, hex, state.hand[selected].kind)) {
    sfx.invalid();
    ui.toast(blockedReason(hex, state.hand[selected].kind), 'bad');
    return;
  }
  act(place(state, selected, hex));
}

const renderer = new IslandRenderer(
  sceneEl,
  {
    onHover(hex, screen) {
      if (campaign.active) return campaign.onHover(hex, screen);
      hover = hex ? { hex, screen } : null;
      refreshPointer();
    },
    onPerson(id, at) {
      campaign.onPerson(id, at);
    },
    onPersonHover(id, screen) {
      campaign.onPersonHover(id, screen);
    },
    onBattleHit(kind) {
      if (kind === 'cheer') sfx.requestDone();
      else if (kind === 'land') sfx.place();
      else sfx.crackle();
    },
    onClick: mapClick,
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
    onOpenCampaign() {
      wakeAudio();
      inRun = false;
      ui.leaveTitle();
      campaign.open();
    },
    onOpenArcade() {
      wakeAudio();
      openMap();
    },
    onShowChapter(chapterId) {
      sfx.select();
      openMap(chapterId);
    },
    onCloseMap() {
      closeMap();
      showMenu();
    },
    onOpenChest(chestId) {
      const chest = CHESTS[chestId];
      sfx.requestDone();
      ui.showRelic(chest.relic, (equip) => {
        const p = openChest(chestId);
        if (equip) saveEquipped([...p.equipped.filter((r) => r !== chest.relic), chest.relic].slice(-MAX_EQUIPPED));
        openMap(chest.chapter);
      });
    },
    onEquip(relics) {
      sfx.select();
      mapProgress = saveEquipped(relics.slice(-MAX_EQUIPPED));
      if (world) ui.openArcadeMap(world, mapProgress, readSlot('arcade')?.levelId ?? null);
    },
    onPlayLevel(levelId, helped) {
      wakeAudio();
      launchArcadeLevel(levelId, { helped });
    },
    onContinueLevel(levelId) {
      wakeAudio();
      const saved = loadModeRun('arcade');
      if (saved && saved.levelId === levelId) start(saved);
      else launchArcadeLevel(levelId);
    },
    onRetryLevel() {
      wakeAudio();
      if (state.levelId !== undefined) launchArcadeLevel(state.levelId, { again: true, helped: state.relics?.includes('helping-hand') });
    },
    onNewIsland() {
      wakeAudio();
      if (state.levelId === undefined) return;
      nextIsland(state.levelId);
      launchArcadeLevel(state.levelId, { again: true, helped: state.relics?.includes('helping-hand') });
    },
    onSailPast() {
      if (state.levelId === undefined) return;
      sailPast(state.levelId);
      openMap();
      ui.toast('Captain Wren sails you past. You can come back for the stars', 'info', 4200);
    },
    onStepBack() {
      stepBack();
    },
    onHint() {
      showHint();
    },
    onNextLevel() {
      wakeAudio();
      const next = (state.levelId ?? 0) + 1;
      if (getLevel(next)) launchArcadeLevel(next);
      else openMap();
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
          label: chapterId === CHAPTERS.length ? 'Finale' : `Chapter ${ch.id} \u00b7 Closing`,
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
        clearLinkAims();
      }
      selected = index !== null && index < state.hand.length ? index : null;
      if (selected !== null) sfx.select();
      redraw();
    },
    onSelectFreeKind(kind) {
      if (!inRun || gameMode(state) !== 'free' || state.phase !== 'placing') return;
      if (kind !== null) {
        setPower(null);
        clearLinkAims();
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
      try {
        const res = removeBuilding(state, hex);
        sfx.collapse();
        apply(res);
      } catch (e) {
        sfx.invalid();
        ui.toast((e as Error).message.replace(/^Cannot remove at [^:]+:\s*/, ''), 'bad');
      }
    },
    onSelectFreeIsland(on) {
      if (!inRun || gameMode(state) !== 'free' || state.phase !== 'placing') return;
      if (on) {
        setPower(null);
        clearLinkAims();
        freeKind = null;
        inspect = null;
        sfx.select();
        ui.tip('islands-special');
      }
      setIslandAim(on);
      redraw();
    },
    onSelectIslandPlan(plan) {
      if (!inRun || gameMode(state) !== 'free' || state.phase !== 'placing') return;
      islandPlan = plan;
      if (!islandAim) {
        setPower(null);
        clearLinkAims();
        freeKind = null;
        inspect = null;
        setIslandAim(true);
      }
      sfx.select();
      redraw();
    },
    onSelectLinkTool(tool) {
      if (!inRun || state.phase !== 'placing') return;
      selectLinkTool(tool);
    },
    onSelectBridgeType(type) {
      if (!inRun || state.phase !== 'placing') return;
      bridgeType = type;
      bridgeTypePicked = true;
      if (bridgeAim) setBridgeAim({ from: bridgeAim.from, type });
      else if (bridgeAvailable(state)) {
        selected = null;
        freeKind = null;
        inspect = null;
        setPower(null);
        setIslandAim(false);
        clearLinkAims();
        setBridgeAim({ from: null, type });
      }
      sfx.select();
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
        clearLinkAims();
        renderer.setState(state);
        renderer.setSeason(currentSeason(state).id);
        saveCurrentRun(state);
        redraw();
        return;
      }
      if (inRun && isRiddle(state)) return stepBack();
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
      clearLinkAims();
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
        clearLinkAims();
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
        clearLinkAims();
        setIslandAim(false);
        freeKind = null;
        setPower({ id, step: 'target', free: true });
        sfx.select();
        redraw();
      }
    },
    onToggleBridge() {
      if (!inRun || state.phase !== 'placing' || !bridgeAvailable(state)) return;
      selectLinkTool(bridgeAim ? null : 'bridge');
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
      showMenu();
    },
    onChangeGraphics(next) {
      const meshChanged = next.meshDetail !== graphics.meshDetail;
      graphics = next;
      saveGraphics(next);
      renderer.setGraphics(next);
      ui.setGraphics(next);
      hoverCache = null;
      if (meshChanged) ui.invalidateThumbs();
      if (world || campaign.active) return;
      if (onTitle) ui.showTitle(titleInfo());
      else redraw();
    },
  },
  (kind, level) => renderer.thumbnail(kind, level),
);

const campaign = new CampaignMode({ root: uiEl, renderer, sfx, ui, onMenu: showMenu });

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
  ui.attachRenderer(on, `Hardware ray tracing on ${probe.adapter} (${probe.backend}) \u00b7 preview`, pick, probe.upscaler);
});
showTitleWorld();
ui.showTitle(titleInfo());

// Request bubbles follow the camera, so they are repositioned every frame.
(function bubbles() {
  if (campaign.active) campaign.placePins();
  else if (world) ui.placeMapPins((h) => renderer.project(h));
  else if (inRun) ui.placeRequestBubbles(state, (h) => renderer.project(h));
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

function showMenu(): void {
  selected = null;
  freeKind = null;
  setIslandAim(false);
  setPower(null);
  clearLinkAims();
  ui.setOverSuppressed(false);
  campaign.close();
  redraw();
  showTitleWorld();
  ui.showTitle(titleInfo());
}

/** Behind the title: the player's own campaign, or a made-up one with towns, ships and people. */
function showTitleWorld(): void {
  const c = loadCampaign() ?? (showcase ??= grownWorld(TITLE_SEED, 30));
  onTitle = true;
  hover = null;
  renderer.setGhost(null, null, false);
  renderer.setHighlights([]);
  renderer.setCampaign(sceneOf(c));
  renderer.setSeason(campaignSeason(c));
  frameTitle();
}

/** Home island in the space the menu leaves free: right of it, or above it on a phone. */
function frameTitle(): void {
  if (isPortrait()) renderer.recenter([7.5, 7.5], 0.17);
  else renderer.recenter([13, 8.4], 0.02);
  renderer.setShowcase(true, isPortrait() ? 0 : 0.17);
}

function leaveTitleWorld(): void {
  if (!onTitle) return;
  onTitle = false;
  renderer.setShowcase(false);
  renderer.setCampaign(null);
}

/** Draws a chapter of the Arcade map. After a win it first shows the map as it was, so the fog lifts in front of the player. */
function openMap(chapterId?: number): void {
  const progress = loadArcadeProgress();
  const before = mapProgress ?? progress;
  const played = state.levelId !== undefined && inRun ? getLevel(state.levelId) : undefined;
  const chapter = chapterId ?? played?.chapter ?? getLevel(progress.highestUnlocked)?.chapter ?? 1;
  const portrait = isPortrait();
  const saved = readSlot('arcade')?.levelId ?? null;
  const opening = !world;
  leaveTitleWorld();
  const next = buildWorld(chapter, progress, portrait);
  mapProgress = progress;
  if (opening) {
    selected = null;
    setPower(null);
    clearLinkAims();
    setIslandAim(false);
    renderer.setGhost(null, null, false);
    renderer.setHighlights([]);
  }
  const old = buildWorld(chapter, before, portrait);
  const changed = old.nodes.map((n, i) => (n.state !== next.nodes[i].state || n.stars !== next.nodes[i].stars ? next.nodes[i] : null)).filter((n) => n !== null);
  const flip = world?.chapter !== chapter || world.portrait !== portrait;
  world = changed.length ? old : next;
  renderer.setState(world.state, world.stormAt);
  renderer.setSeason(world.season);
  if (flip) frameMap();
  ui.openArcadeMap(world, before, saved);
  if (!changed.length) return;
  setTimeout(() => {
    if (world !== old) return;
    world = next;
    renderer.setState(next.state, next.stormAt);
    renderer.playEvents(
      changed.flatMap((n): GameEvent[] => {
        const b = next.state.cells[key(n.at)]?.building;
        return b && n.state === 'done' ? [{ type: 'placed', at: n.at, kind: b.kind }] : [];
      }),
    );
    for (const n of changed) renderer.beacon(n.at);
    if (changed.some((n) => n.type !== 'chest' && n.stars > 0)) renderer.fireworks(changed.some((n) => n.boss) ? 9 : 4);
    sfx.requestDone();
    ui.openArcadeMap(next, progress, saved);
    // The boss is beaten: once the player has seen it, sail on to the next chapter.
    if (changed.some((n) => n.boss && n.state === 'done') && before.highestUnlocked < progress.highestUnlocked) {
      setTimeout(() => world === next && openMap(chapter + 1), 3600);
    }
  }, opening ? 900 : 350);
}

function isPortrait(): boolean {
  return window.innerWidth < window.innerHeight;
}
/** Fits the chapter between the header and the strip, which take a bigger share of a small screen. */
function frameMap(): void {
  if (isPortrait()) renderer.recenter([12.4, 18.5], -0.02);
  else if (window.innerHeight <= 500) renderer.recenter([19.6, 14], -0.04);
  else renderer.recenter([19.6, 11.2], 0.045);
}
window.addEventListener('resize', () => {
  if (onTitle && !campaign.active) requestAnimationFrame(() => onTitle && !campaign.active && frameTitle());
  if (!world) return;
  if (world.portrait !== isPortrait()) openMap(world.chapter);
  // The renderer resizes from its own observer, one frame later.
  else requestAnimationFrame(() => world && frameMap());
});

function closeMap(): void {
  world = null;
  ui.closeArcadeMap();
}

/** Riddles: takes back the last card, even after the last one was played. */
function stepBack(): void {
  const prev = riddleHistory.pop();
  if (!prev) return;
  state = prev;
  selected = null;
  ui.setOverSuppressed(false);
  renderer.setState(state);
  saveCurrentRun(state);
  redraw();
}

/** Points at a good move and picks its card. Costs one of the level's hints, except in riddles. */
function showHint(): void {
  if (!inRun || gameMode(state) !== 'arcade' || state.phase !== 'placing') return;
  const free = isRiddle(state);
  if (!free && (state.hints ?? 0) <= 0) return ui.toast('No hints left on this level', 'info');
  const tip = suggestMove(state);
  if (!tip) return ui.toast('No good move left. Try a new hand or undo', 'info');
  if (!free) state = { ...state, hints: (state.hints ?? 0) - 1 };
  setPower(null);
  clearLinkAims();
  selected = tip.type === 'place' ? tip.handIndex : null;
  const at = tip.type === 'bridge' || tip.type === 'maglev' ? [tip.from, tip.to] : 'at' in tip ? [tip.at] : [];
  hint = { state, at };
  sfx.select();
  for (const h of at) renderer.beacon(h);
  ui.toast(tip.why, 'info', 5200);
  saveCurrentRun(state);
  redraw();
}

function launchArcadeLevel(levelId: number, opts: { helped?: boolean; again?: boolean } = {}): void {
  const lvl = getLevel(levelId);
  if (!lvl) return;
  const skipChapterIntro = !!opts.again;
  const ch = getChapter(lvl.chapter);
  const isFirstOfChapter = levelId === (lvl.chapter - 1) * 5 + 1;
  const seen = loadSeenChapters();
  const begin = () => {
    const progress = loadArcadeProgress();
    const relics: RelicId[] = [...progress.equipped, ...(opts.helped ? (['helping-hand'] as const) : [])];
    const s = newGame(islandSeed(progress, lvl), { mode: 'arcade', levelId, relics });
    start(s);
    ui.tip('arcade');
    if (lvl.riddle) ui.tip('riddle');
    if (relics.length && !lvl.riddle) ui.tip('relics');
    if (lvl.storm) ui.tip('storm');
    if (bridgeAvailable(s)) ui.tip('bridges');
    if (nuclearTools(s)) {
      ui.tip('power');
      ui.tip('transit');
    }
    if (lvl.marvels?.length) ui.tip('marvels');
  };
  const scenes: StoryScene[] = [];
  if (!skipChapterIntro && isFirstOfChapter && ch && !seen.includes(ch.id)) {
    markChapterSeen(ch.id);
    scenes.push({ label: `Chapter ${ch.id} \u00b7 Opening`, title: ch.name, lines: ch.opening });
  }
  if (!skipChapterIntro && lvl.intro.length > 0) {
    scenes.push({ label: `${lvl.riddle ? 'Riddle' : `Level ${lvl.id}`} \u00b7 ${lvl.name}`, title: ch?.name ?? lvl.name, lines: lvl.intro });
  }
  if (scenes.length > 0) {
    ui.showStory(scenes, begin);
  } else {
    begin();
  }
}

/** Shows all the land in the part of the screen the panels and cards leave free. */
function frameGame(): void {
  const [w, h] = [window.innerWidth, window.innerHeight];
  if (h <= 480) renderer.frameLand({ top: 40, right: 85, bottom: 80, left: 12 });
  else if (w <= 760) renderer.frameLand({ top: 175, right: 6, bottom: 125, left: 6 });
  // The score panel sits right of the land, or above it on an upright tablet.
  else if (w <= 1100 && h > w) renderer.frameLand({ top: 395, right: 20, bottom: 260, left: 20 });
  else renderer.frameLand({ top: 84, right: 335, bottom: 250, left: 20 });
}

function start(s: GameState): void {
  if (world) closeMap();
  leaveTitleWorld();
  state = s;
  hint = null;
  riddleHistory = [];
  selected = null;
  freeKind = null;
  setIslandAim(false);
  setPower(null);
  clearLinkAims();
  bridgeTypePicked = false;
  undoPrev = null;
  freeHistory = [];
  inspect = null;
  inRun = true;
  ui.setOverSuppressed(false);
  renderer.setState(state);
  renderer.setSeason(currentSeason(state).id);
  frameGame();
  saveCurrentRun(state);
  redraw();
  if (gameMode(state) === 'classic' || gameMode(state) === 'daily') ui.tip('start');
}

/** A move that can be undone. */
function act(result: StepResult): void {
  undoPrev = state;
  if (isRiddle(state)) riddleHistory.push(state);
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
    clearLinkAims();
  }
  setPower(null);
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
        if (state.turn >= 3 && gameMode(state) === 'arcade') ui.tip('hint');
        if (state.turn >= 2) ui.tip('tools');
      }
      if (isFuture(e.kind) || POWER[e.kind]) ui.tip('power');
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
    case 'islandRaised': {
      sfx.place();
      const megacity = e.cells.length === 7;
      ui.toast(megacity ? 'A Megacity rises from the sea!' : 'A new island rises from the sea!', 'good');
      break;
    }
    case 'islandConnected':
      sfx.requestDone();
      ui.toast(
        e.via === 'ship' ? 'Ship route connected an island!' : e.via === 'maglev' ? 'Maglev connected an island!' : 'Island connected!',
        'good',
        2600,
      );
      break;
    case 'wayBuilt':
      sfx.place();
      break;
    case 'maglevBuilt':
      sfx.place();
      ui.toast(lastMaglevCost > 0 ? `Maglev built  \u2212${lastMaglevCost} coins` : 'Maglev built!', 'good');
      lastMaglevCost = 0;
      break;
    case 'linkRemoved': {
      sfx.collapse();
      const label = e.what === 'way' ? 'Way' : e.what === 'bridge' ? 'Bridge' : 'Maglev';
      ui.toast(`${label} removed`, 'info');
      break;
    }
    case 'leakWarning':
      sfx.seasonFailed();
      ui.toast(`Reactor waste! Leak in ${e.turns} turn${e.turns === 1 ? '' : 's'}`, 'bad', 3600);
      ui.tip('power');
      break;
    case 'leak':
      sfx.collapse();
      ui.toast('Reactor leak! Nearby ground is fenced off', 'bad', 4200);
      break;
    case 'district': {
      const first = foundDistrict(e.id);
      ui.tip('districts');
      setTimeout(() => {
        sfx.requestDone();
        ui.toast(`${first ? 'New district: ' : ''}${districtById(e.id).name}!  +${e.bonus}`, 'good', first ? 3200 : undefined);
      }, 550);
      break;
    }
    case 'marvel':
      sfx.requestDone();
      break;
    case 'overtime':
      ui.toast(`Borrowed time! ${e.turns} more turns to reach your goals`, 'info', 4200);
      sfx.seasonPassed();
      ui.tip('overtime');
      break;
    case 'stormStrike':
      sfx.crackle();
      if (e.hits.some((h) => h.result === 'gone' || h.result === 'shrank')) sfx.collapse();
      if (e.hits.length && e.hits.every((h) => h.result === 'missed' || h.result === 'sheltered')) ui.toast('The storm hit nothing!', 'good');
      break;
    case 'stormCalmed':
      sfx.win();
      ui.toast(`${STORMS[e.id].name} is calm!  +${e.bonus}`, 'good', 3600);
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
    const chapter = getLevel(state.levelId)?.chapter ?? 1;
    const before = loadArcadeProgress();
    const starsBefore = chapterStars(before, chapter);
    mapProgress = before;
    const prog = recordArcadeResult(state.levelId, stars);
    if (won) renderer.fireworks(stars * 3);
    const bestStars = (prog.bestStars[state.levelId] ?? 0) as 0 | 1 | 2 | 3;
    const lvl = getLevel(state.levelId);
    const ch = lvl ? getChapter(lvl.chapter) : undefined;
    const scenes: StoryScene[] = [];
    if (won && lvl) {
      scenes.push({ label: `${lvl.riddle ? 'Riddle' : `Level ${lvl.id}`} \u00b7 Complete`, title: lvl.name, lines: lvl.outro });
      if (lvl.boss && ch) {
        scenes.push({
          label: lvl.id === LEVELS.length ? 'Finale' : `Chapter ${ch.id} \u00b7 Closing`,
          title: ch.name,
          lines: ch.closing,
        });
      }
    }
    if (scenes.length > 0) {
      ui.setOverSuppressed(true);
      setTimeout(() => {
        const snap = renderer.snapshot();
        ui.showRunSummary([], snap, false, { arcade: { stars, bestStars, levelId: lvl!.id, progress: prog, starsBefore } });
        ui.showStory(scenes, () => ui.setOverSuppressed(false));
      }, 900);
    } else {
      setTimeout(() => {
        ui.showRunSummary([], renderer.snapshot(), false, { arcade: { stars, bestStars, levelId: lvl!.id, progress: prog, starsBefore } });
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
  const camp = loadCampaign();
  return {
    hasCampaign: camp !== null,
    campaignLabel: camp ? campaignLabel(camp) : undefined,
    canContinue: cont !== null,
    hasFreeTown: savedFreeTown() !== null,
    hasEndlessRun: (readSlot('endless')?.turn ?? 0) > 0,
    canExit: desktopApp(),
    continueLabel: cont ? continueLabel(cont.mode, cont.state) : 'Continue',
    bestOverall: bestOverall(),
    bestToday: bestFor(dailySeed(new Date())),
    unlocked: loadUnlocked(),
    districts: loadDistricts(),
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

function activeLinkTool(): LinkTool | null {
  if (bridgeAim) return 'bridge';
  if (wayAim) return wayAim;
  if (maglevAim) return 'maglev';
  if (removeLinkAim) return 'removeLink';
  return null;
}

function clearLinkAims(): void {
  const had = bridgeAim !== null || wayAim !== null || maglevAim !== null || removeLinkAim;
  bridgeAim = null;
  wayAim = null;
  maglevAim = null;
  removeLinkAim = false;
  wayDragging = false;
  wayDragKey = null;
  wayDragUndo = null;
  wayDragMoved = false;
  hoverCache = null;
  if (!had) return;
  renderer.setBridgePreview(null, null, false);
  renderer.setHighlights([]);
  ui.setLinkMode(null, bridgeType, null);
}

function selectLinkTool(tool: LinkTool | null): void {
  if (!tool) {
    clearLinkAims();
    redraw();
    return;
  }
  const isFree = gameMode(state) === 'free';
  if (tool === 'bridge' && !bridgeAvailable(state)) return;
  if ((tool === 'road' || tool === 'rail' || tool === 'maglev') && !nuclearTools(state)) return;
  if (tool === 'removeLink' && !isFree) return;
  selected = null;
  freeKind = null;
  inspect = null;
  setPower(null);
  setIslandAim(false);
  clearLinkAims();
  if (tool === 'bridge') {
    const type = bridgeTypePicked ? bridgeType : bridgeLook(state, {});
    bridgeType = type;
    setBridgeAim({ from: null, type });
    ui.tip(nuclearTools(state) ? 'bridges-long' : 'bridges');
  } else if (tool === 'road' || tool === 'rail') {
    setWayAim(tool);
    ui.tip('transit');
  } else if (tool === 'maglev') {
    setMaglevAim({ from: null });
    ui.tip('transit');
  } else if (tool === 'removeLink') {
    setRemoveLinkAim(true);
  }
  sfx.select();
  redraw();
}

function islandClick(hex: Hex): void {
  const size = islandSizes[islandPlan];
  const err = islandError(state, hex, islandPlan, size);
  if (err) {
    sfx.invalid();
    ui.toast(err.charAt(0).toUpperCase() + err.slice(1), 'bad');
    return;
  }
  apply(raiseIsland(state, hex, islandPlan, size), true);
}

/** Starts or stops aiming a bridge. */
function setBridgeAim(next: { from: Hex | null; type: BridgeType } | null): void {
  bridgeAim = next;
  hoverCache = null;
  if (!next) {
    renderer.setBridgePreview(null, null, false);
    if (!activeLinkTool()) ui.setLinkMode(null, bridgeType, null);
    return;
  }
  const typeLabel = nuclearTools(state) ? ` (${bridgeTypeInfo(next.type).label})` : '';
  const text = next.from
    ? `Bridge${typeLabel}: click a land hex on another island`
    : `Bridge${typeLabel}: click a land hex on a connected island`;
  ui.setLinkMode('bridge', next.type, text, () => {
    clearLinkAims();
    redraw();
  });
}

function setWayAim(way: Way | null): void {
  wayAim = way;
  hoverCache = null;
  if (!way) {
    if (!activeLinkTool()) ui.setLinkMode(null, bridgeType, null);
    return;
  }
  const cost = wayCost(state);
  const costText = cost > 0 ? ` (${cost} coin each)` : '';
  const name = way === 'road' ? 'Road' : 'Railway';
  ui.setLinkMode(way, bridgeType, `${name}${costText}: click or drag on open land`, () => {
    clearLinkAims();
    redraw();
  });
}

function setMaglevAim(next: { from: Hex | null } | null): void {
  maglevAim = next;
  hoverCache = null;
  if (!next) {
    renderer.setHighlights([]);
    if (!activeLinkTool()) ui.setLinkMode(null, bridgeType, null);
    return;
  }
  const text = next.from
    ? 'Maglev: click another building to link'
    : 'Maglev: click a building to start';
  ui.setLinkMode('maglev', bridgeType, text, () => {
    clearLinkAims();
    redraw();
  });
}

function setRemoveLinkAim(on: boolean): void {
  removeLinkAim = on;
  hoverCache = null;
  if (!on) {
    renderer.setBridgePreview(null, null, false);
    renderer.setHighlights([]);
    if (!activeLinkTool()) ui.setLinkMode(null, bridgeType, null);
    return;
  }
  ui.setLinkMode('removeLink', bridgeType, 'Remove link: click a road, railway, bridge or maglev', () => {
    clearLinkAims();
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
    setBridgeAim({ from: hex, type: bridgeAim?.type ?? bridgeType });
    refreshPointer();
    return;
  }
  if (bridgeAim.from.q === hex.q && bridgeAim.from.r === hex.r) {
    setBridgeAim({ from: null, type: bridgeAim.type });
    refreshPointer();
    return;
  }
  const err = bridgeError(state, bridgeAim.from, hex);
  if (err) {
    sfx.invalid();
    ui.toast(err.charAt(0).toUpperCase() + err.slice(1), 'bad');
    return;
  }
  act(buildBridge(state, bridgeAim.from, hex, nuclearTools(state) ? bridgeAim.type : undefined));
}

function wayClick(hex: Hex, silent = false): boolean {
  if (!wayAim) return false;
  const err = wayError(state, hex, wayAim);
  if (err) {
    if (!silent) {
      sfx.invalid();
      ui.toast(err, 'bad');
    }
    return false;
  }
  const res = layWay(state, hex, wayAim);
  if (gameMode(state) === 'free') apply(res, true);
  else {
    undoPrev = state;
    if (isRiddle(state)) riddleHistory.push(state);
    apply(res, true);
  }
  return true;
}

function maglevClick(hex: Hex): void {
  const cell = state.cells[key(hex)];
  if (!cell?.building && !cell?.annex) {
    sfx.invalid();
    ui.toast('Click a building for the maglev', 'bad');
    return;
  }
  if (!maglevAim?.from) {
    sfx.select();
    setMaglevAim({ from: hex });
    refreshPointer();
    return;
  }
  if (maglevAim.from.q === hex.q && maglevAim.from.r === hex.r) {
    setMaglevAim({ from: null });
    refreshPointer();
    return;
  }
  const err = maglevError(state, maglevAim.from, hex);
  if (err) {
    sfx.invalid();
    ui.toast(err, 'bad');
    return;
  }
  lastMaglevCost = maglevCost(state, maglevAim.from, hex);
  act(buildMaglev(state, maglevAim.from, hex));
}

function removeLinkClick(hex: Hex): void {
  const link = linkAt(state, hex);
  if (!link) {
    sfx.invalid();
    ui.toast('No link here to remove', 'bad');
    return;
  }
  apply(removeLink(state, hex), true);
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
  ui.render(state, selected, muted, freeKind, islandAim, {
    undos: isRiddle(state) ? riddleHistory.length : freeHistory.length,
    inspect,
    linkTool: activeLinkTool(),
    bridgeType,
    islandPlan,
  });
  refreshPointer();
}

/** Ghost, highlights and tooltip all follow the hovered hex and the selected card. */
function refreshPointer(): void {
  if (inRun && islandAim) {
    renderer.setGhost(null, null, false);
    renderer.setHighlights([]);
    ui.showTooltip(null);
    if (hover) {
      const size = islandSizes[islandPlan];
      const err = islandError(state, hover.hex, islandPlan, size);
      renderer.setIslandPreview(islandFootprint(hover.hex, islandPlan, size), err === null);
      const label = islandPlanInfo(islandPlan).label;
      const text = err === null ? `Raise ${label}` : err.charAt(0).toUpperCase() + err.slice(1);
      const how = matchMedia('(pointer: coarse)').matches ? '' : ' (wheel or +/-)';
      ui.showPowerTip(`${text} \u00b7 size ${size}${how}`, hover.screen, err === null ? 'good' : 'bad');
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
  if (inRun && wayAim) {
    renderer.setGhost(null, null, false);
    renderer.setBridgePreview(null, null, false);
    ui.showTooltip(null);
    // Quiet over what was just laid.
    if (hover && state.cells[key(hover.hex)] && state.cells[key(hover.hex)].way !== wayAim) {
      const err = wayError(state, hover.hex, wayAim);
      renderer.setHighlights([{ at: hover.hex, delta: err === null ? 1 : -1 }]);
      const cost = wayCost(state);
      const name = wayAim === 'road' ? 'road' : 'railway';
      const okMsg = cost > 0 ? `Lay ${name} (${cost} coin)` : `Lay ${name}`;
      ui.showPowerTip(err === null ? okMsg : err, hover.screen, err === null ? 'good' : 'bad');
    } else {
      renderer.setHighlights([]);
      ui.showPowerTip(null);
    }
    return;
  }
  if (inRun && maglevAim) {
    renderer.setGhost(null, null, false);
    renderer.setBridgePreview(null, null, false);
    ui.showTooltip(null);
    if (hover && state.cells[key(hover.hex)]) {
      if (!maglevAim.from) {
        const c = state.cells[key(hover.hex)];
        const ok = !!c.building || !!c.annex;
        renderer.setHighlights(ok ? [{ at: hover.hex, delta: 1 }] : []);
        ui.showPowerTip(ok ? 'Start maglev here' : 'Pick a building', hover.screen, ok ? 'good' : 'bad');
      } else {
        const same = maglevAim.from.q === hover.hex.q && maglevAim.from.r === hover.hex.r;
        if (same) {
          renderer.setHighlights([{ at: hover.hex, delta: 1 }]);
          ui.showPowerTip('Maglev start (click to reset)', hover.screen, 'good');
        } else {
          const err = maglevError(state, maglevAim.from, hover.hex);
          const path = maglevPath(state, maglevAim.from, hover.hex);
          const cost = maglevCost(state, maglevAim.from, hover.hex);
          renderer.setHighlights(path ? path.map((at) => ({ at, delta: err === null ? 1 : -1 })) : [{ at: maglevAim.from, delta: 1 }, { at: hover.hex, delta: -1 }]);
          if (err === null) {
            ui.showPowerTip(cost > 0 ? `Build maglev (${cost} coins)` : 'Build maglev (free)', hover.screen, 'good');
          } else {
            ui.showPowerTip(err, hover.screen, 'bad');
          }
        }
      }
    } else {
      renderer.setHighlights(maglevAim.from ? [{ at: maglevAim.from, delta: 1 }] : []);
      ui.showPowerTip(null);
    }
    return;
  }
  if (inRun && removeLinkAim) {
    renderer.setGhost(null, null, false);
    ui.showTooltip(null);
    if (hover && state.cells[key(hover.hex)]) {
      const link = linkAt(state, hover.hex);
      if (!link) {
        renderer.setBridgePreview(null, null, false);
        renderer.setHighlights([]);
        ui.showPowerTip('No link here', hover.screen, 'bad');
      } else if (link.what === 'way') {
        const w = state.cells[key(hover.hex)]?.way === 'rail' ? 'railway' : 'road';
        renderer.setBridgePreview(null, null, false);
        renderer.setHighlights([{ at: hover.hex, delta: -1 }]);
        ui.showPowerTip(`Click to remove ${w}`, hover.screen, 'bad');
      } else if (link.what === 'bridge') {
        const b = state.bridges?.[link.id];
        renderer.setHighlights([]);
        renderer.setBridgePreview(b?.from ?? null, b?.to ?? null, false);
        ui.showPowerTip('Click to remove bridge', hover.screen, 'bad');
      } else {
        const line = state.maglevs?.find((m) => m.id === link.id);
        renderer.setBridgePreview(null, null, false);
        renderer.setHighlights(line ? line.path.map((at) => ({ at, delta: -1 })) : []);
        ui.showPowerTip('Click to remove maglev', hover.screen, 'bad');
      }
    } else {
      renderer.setBridgePreview(null, null, false);
      renderer.setHighlights([]);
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
  if (world) return ui.showTooltip(null);
  if (!inRun || !hover || !state.cells[key(hover.hex)]) {
    hoverCache = null;
    renderer.setGhost(null, null, false);
    renderer.setHighlights(inRun ? goldSpots() : []);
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
  const marked = new Set((preview?.perCell ?? []).filter((c) => c.delta).map((c) => key(c.at)));
  renderer.setHighlights([...(preview?.perCell ?? []), ...goldSpots().filter((g) => !marked.has(key(g.at)))]);
  const storm = state.storm;
  ui.showTooltip({
    cell,
    breakdown: scoreCell(state, hex),
    preview,
    blocked: placingKind && !preview && !cell.building ? blockedReason(hex, placingKind) : null,
    screen,
    hex,
    needs: cell.building ? growthNeeds(state, cell) : null,
    mark: storm && storm.hp > 0 && storm.marks.some((m) => m.q === hex.q && m.r === hex.r) ? { strike: stormStrike(storm), turns: storm.strikeIn } : null,
    frozen: (cell.frozenUntil ?? 0) > state.turn,
    land: cell.locked && canBuyShape(hex) ? { cost: landCost(state), affordable: canBuy(state, hex) } : null,
    request: req ? { text: req.text, turnsLeft: Math.max(0, req.dueTurn - state.turn) } : null,
  });
}

/** Gold hexes: the hint, or where the picked card would finish a district. */
function goldSpots(): { at: Hex; delta: number; gold: boolean }[] {
  const kind = selected !== null ? state.hand[selected]?.kind : freeKind;
  const spots = hint?.state === state && hint.at.length ? hint.at : kind && state.phase === 'placing' ? districtSpots(state).filter((d) => d.kind === kind).map((d) => d.at) : [];
  return spots.map((at) => ({ at, delta: 1, gold: true }));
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
  if (cell.tainted !== undefined && cell.tainted > state.turn) return 'This ground is fenced off';
  if (cell.annex) return 'Part of the Megacity';
  if (cell.way) return `There is a ${cell.way === 'road' ? 'road' : 'railway'} here`;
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
  if (kind === 'quarry' || kind === 'vault') return `${BUILDINGS[kind].names[0]}s must touch a mountain`;
  if (kind === 'hydro' || kind === 'reactor') return `${BUILDINGS[kind].names[0]}s must touch water or the sea`;
  if (kind === 'castle') return 'Only one Castle in the whole town';
  return "Can't build there";
}

// Mouse drag paints roads and railways without turning the camera (touch keeps tap-to-lay and drag-to-orbit).
sceneEl.addEventListener(
  'pointerdown',
  (e) => {
    if (
      !campaign.active &&
      inRun &&
      state.phase === 'placing' &&
      wayAim !== null &&
      e.button === 0 &&
      e.pointerType !== 'touch' &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey
    ) {
      e.stopPropagation();
      e.preventDefault();
      wayDragging = true;
      wayDragUndo = state;
      wayDragMoved = false;
      const h = renderer.hexAt(e.clientX, e.clientY);
      const rect = sceneEl.getBoundingClientRect();
      hover = h ? { hex: h, screen: { x: e.clientX - rect.left, y: e.clientY - rect.top } } : null;
      if (h) {
        wayDragKey = key(h);
        if (wayClick(h, false)) wayDragMoved = true;
      } else {
        wayDragKey = null;
      }
      refreshPointer();
    }
  },
  { capture: true },
);
window.addEventListener(
  'pointermove',
  (e) => {
    if (!wayDragging || !wayAim) return;
    e.stopPropagation();
    const h = renderer.hexAt(e.clientX, e.clientY);
    const rect = sceneEl.getBoundingClientRect();
    hover = h ? { hex: h, screen: { x: e.clientX - rect.left, y: e.clientY - rect.top } } : null;
    if (h) {
      const k = key(h);
      if (k !== wayDragKey) {
        // A fast mouse skips hexes; lay the ones in between too.
        for (const at of [...(wayDragKey ? hexLineBetween(parseKey(wayDragKey), h) : []), h]) if (wayClick(at, true)) wayDragMoved = true;
        wayDragKey = k;
      }
    }
    refreshPointer();
  },
  { capture: true },
);
const endWayDrag = (e: PointerEvent): void => {
  if (!wayDragging) return;
  if (e.target === sceneEl || sceneEl.contains(e.target as Node)) e.stopPropagation();
  if (wayDragMoved && gameMode(state) !== 'free' && wayDragUndo) undoPrev = wayDragUndo;
  wayDragging = false;
  wayDragKey = null;
  wayDragUndo = null;
  wayDragMoved = false;
};
window.addEventListener('pointerup', endWayDrag, { capture: true });
window.addEventListener('pointercancel', endWayDrag, { capture: true });

// Phones select a page's content on a long press; the game has nothing to select.
document.addEventListener('selectstart', (e) => {
  if (!(e.target instanceof HTMLInputElement)) e.preventDefault();
});

// iPhones report a page pinch on its own; the map does its own zoom.
document.addEventListener('gesturestart', (e) => e.preventDefault());

installHoldTips(document.querySelector<HTMLElement>('.gt-root')!);
installCardDrag(document.querySelector<HTMLElement>('.gt-root')!, sceneEl, {
  aim: (at) => renderer.aimAt(at),
  drop: (at) => {
    const hex = renderer.hexAt(at.x, at.y);
    if (hex) mapClick(hex);
  },
});

// Right-click (without dragging the camera) cancels an aimed power, island or link tool.
let rightDown: { x: number; y: number } | null = null;
sceneEl.addEventListener('pointerdown', (e) => {
  rightDown = e.button === 2 ? { x: e.clientX, y: e.clientY } : null;
});
sceneEl.addEventListener('pointerup', (e) => {
  const d = rightDown;
  rightDown = null;
  if (e.button === 2 && d && campaign.active && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) campaign.cancel();
  if (e.button === 2 && d && (power || activeLinkTool() || islandAim) && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) {
    setIslandAim(false);
    setPower(null);
    clearLinkAims();
    redraw();
  }
});

// While aiming an island, the wheel and + / - pick its size instead of zooming (caught ahead of the camera).
const sizing = (): boolean => islandAim && inRun && !campaign.active && state.phase === 'placing' && !document.querySelector('.gt-layer.show');
function changeIslandSize(by: number): void {
  const was = islandSizes[islandPlan];
  stepIslandSize(islandPlan, by);
  if (islandSizes[islandPlan] === was) return;
  sfx.select();
  redraw();
}
window.addEventListener(ISLAND_STEP_EVENT, (e) => changeIslandSize((e as CustomEvent<number>).detail));
let wheelAt = 0;
let wheelStepAt = 0;
let wheelSum = 0;
window.addEventListener(
  'wheel',
  (e) => {
    // ctrl + wheel is a trackpad pinch: that still zooms.
    if (!sizing() || e.ctrlKey || !sceneEl.contains(e.target as Node)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (!e.deltaY) return;
    // The first move of a scroll is one step; a long flick has to travel much further for the next.
    const fresh = e.timeStamp - wheelAt > 200;
    wheelAt = e.timeStamp;
    wheelSum = fresh ? 0 : wheelSum + e.deltaY * (e.deltaMode === 1 ? 40 : 1);
    if (!fresh && (Math.abs(wheelSum) < 250 || e.timeStamp - wheelStepAt < 200)) return;
    wheelSum = 0;
    wheelStepAt = e.timeStamp;
    changeIslandSize(e.deltaY < 0 ? 1 : -1);
  },
  { capture: true, passive: false },
);
window.addEventListener(
  'keydown',
  (e) => {
    const by = e.key === '+' || e.key === '=' ? 1 : e.key === '-' || e.key === '_' ? -1 : 0;
    if (!by || e.ctrlKey || e.metaKey || e.altKey || e.target instanceof HTMLInputElement || !sizing()) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    changeIslandSize(by);
  },
  { capture: true },
);

// The campaign gets its keys first, unless a page of the game (settings, help) is open above it.
window.addEventListener(
  'keydown',
  (e) => {
    if (!campaign.active || document.querySelector('.gt-layer.show:not(.gt-cp-layer)')) return;
    if (!campaign.key(e)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  },
  { capture: true },
);

function randomSeed(): number {
  return Math.floor(Math.random() * 2 ** 31);
}

// Dev-only handle for poking the game from the browser console.
if (import.meta.env.DEV) {
  Object.assign(window, {
    gridTown: {
      renderer,
      getState: () => state,
      getWorld: () => world,
      campaign,
      openMap,
      start,
      getGraphics: () => graphics,
      setGraphics: (next: GraphicsSettings) => {
        const meshChanged = next.meshDetail !== graphics.meshDetail;
        graphics = next;
        saveGraphics(next);
        renderer.setGraphics(next);
        ui.setGraphics(next);
        hoverCache = null;
        if (meshChanged) ui.invalidateThumbs();
        if (campaign.active) return;
        if (onTitle) ui.showTitle(titleInfo());
        else redraw();
      },
      openSettings: (on = true) => ui.openSettings(on),
      place: (i: number, h: Hex) => act(place(state, i, h)),
      buy: (h: Hex) => act(buyLand(state, h)),
      extinguish: (h: Hex) => apply(extinguish(state, h)),
      bridge: (from: Hex, to: Hex) => act(buildBridge(state, from, to)),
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
