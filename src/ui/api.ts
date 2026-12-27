import type { BridgeType, BuildingKind, GameState, Hex, IslandPlan, Level, PolicyId, PowerId, PlacementPreview, RelicId, ScoreBreakdown, Cell, DistrictId, StormStrike } from '../core/types';
import type { GrowthNeed } from '../core/growth';
import type { GraphicsSettings } from '../render/graphics';
import type { ArcadeProgress, EndlessBest } from '../storage';
import type { StoryScene } from './arcade';
import type { LinkTool } from './nuclear-ui';
import type { KindRequest } from './powers';
import type { PowerMode } from './powers-logic';
import type { World } from './world';

/** 'free' and 'endless' resume the saved run if there is one; the '-new' ones always start over. */
export type StartMode = 'random' | 'daily' | 'endless' | 'endless-new' | 'free' | 'free-new';

export interface UIHandlers {
  onStart(mode: StartMode): void;
  onOpenArcade(): void;
  onOpenCampaign(): void;
  /** `helped` starts it with Helping Hand. */
  onPlayLevel(levelId: number, helped?: boolean): void;
  onContinueLevel(levelId: number): void;
  onRetryLevel(): void;
  onNextLevel(): void;
  onReadChapter(chapterId: number): void;
  /** Arcade map: another chapter was picked, a ready chest was clicked, the map was closed. */
  onShowChapter(chapterId: number): void;
  onOpenChest(chestId: number): void;
  onCloseMap(): void;
  onEquip(relics: RelicId[]): void;
  /** After a loss: play another island of this level, unlock the next level without stars, or (riddles) take back the last card. */
  onNewIsland(): void;
  onSailPast(): void;
  onStepBack(): void;
  /** Ask for a good move. */
  onHint(): void;
  onSelectCard(index: number | null): void;
  onSelectFreeKind(kind: BuildingKind | null): void;
  /** Free build: aim (true) or cancel (false) raising a new island. */
  onSelectFreeIsland(on: boolean): void;
  /** Free build: pick which island plan to raise. */
  onSelectIslandPlan(plan: IslandPlan): void;
  /** Free build / Nuclear Arcade: pick a link tool (null cancels). */
  onSelectLinkTool(tool: LinkTool | null): void;
  /** Free build / Nuclear Arcade: pick which bridge type to build. */
  onSelectBridgeType(type: BridgeType): void;
  /** Free build: open (or close) a placed building's details, raise it a level for coins, or clear it. */
  onInspect(hex: Hex | null): void;
  onUpgrade(hex: Hex): void;
  onRemove(hex: Hex): void;
  onReroll(): void;
  onChoosePolicy(id: PolicyId): void;
  /** Blessings: buy one for coins, take one of the 3 offered powers, aim a held power (null cancels). */
  onBuyBlessing(): void;
  onChoosePower(id: PowerId): void;
  onUsePower(id: PowerId | null): void;
  onUseFreePower(id: PowerId | null): void;
  onToggleBridge(): void;
  onToggleFreeHazards(): void;
  onToggleMute(): void;
  onMenu(): void;
  /** v2 */
  onContinue(): void;
  onUndo(): void;
  onChangeGraphics(next: GraphicsSettings): void;
}

/** v2: what the title screen shows. */
export interface TitleInfo {
  canContinue: boolean;
  /** A free build town with something in it is saved. */
  hasFreeTown: boolean;
  /** An unfinished Endless run is saved. */
  hasEndlessRun: boolean;
  /** The desktop app, which has an Exit game button. */
  canExit?: boolean;
  continueLabel?: string;
  /** A campaign is saved; `campaignLabel` says how far it is. */
  hasCampaign?: boolean;
  campaignLabel?: string;
  bestOverall: number;
  bestToday: number;
  /** Districts ever formed (the District Book). */
  districts: DistrictId[];
  /** Kinds unlocked so far (besides the starter cards). */
  unlocked: string[];
  achievements: { id: string; name: string; text: string; earned: boolean; unlocks?: string }[];
  graphics: GraphicsSettings;
}

export interface RunSummary {
  earned: { name: string; text: string; unlocks?: string }[];
  snapshot: string | null;
  isNewBest: boolean;
  /** Arcade end screen extras. */
  arcade?: {
    stars: 0 | 1 | 2 | 3;
    bestStars: 0 | 1 | 2 | 3;
    levelId: number;
    /** Progress after this result was saved, and the chapter's stars before it. */
    progress: ArcadeProgress;
    starsBefore: number;
  };
  /** Endless end screen extras. */
  endless?: { best: EndlessBest; seasons: number; years: number };
}

/** Free build only: how many moves can be undone, and the placed building being looked at. */
export interface FreeView {
  undos: number;
  inspect: Hex | null;
  linkTool?: LinkTool | null;
  bridgeType?: BridgeType;
  islandPlan?: IslandPlan;
}

export interface TooltipInfo {
  cell: Cell;
  breakdown: ScoreBreakdown;
  /** Present when a card is selected and the cell is a legal target. */
  preview: PlacementPreview | null;
  /** Why the picked card can't go here (null when it can, or no card is picked). */
  blocked?: string | null;
  screen: { x: number; y: number };
  hex: Hex;
  /** v2: for a locked cell that can be bought: its cost and whether coins suffice (click buys). */
  land: { cost: number; affordable: boolean } | null;
  /** What the building here still needs to grow (null when it cannot grow any more). */
  needs?: GrowthNeed[] | null;
  /** Under storm ice: scores nothing, can't grow. */
  frozen?: boolean;
  /** The storm strikes this hex in `turns` placements. */
  mark?: { strike: StormStrike; turns: number } | null;
  /** v2: open request whose resident lives here. */
  request: { text: string; turnsLeft: number } | null;
}

/** Implemented by GameUI in ui/ui.ts. Pure DOM + CSS, no Three.js. */
export interface UIApi {
  /** Title screen with mode buttons. */
  showTitle(info: TitleInfo): void;
  /** Redraw HUD, hand, policies, modals from state. selected = selected card index. */
  render(state: GameState, selected: number | null, muted: boolean, freeKind?: BuildingKind | null, islandAim?: boolean, free?: FreeView): void;
  showTooltip(info: TooltipInfo | null): void;
  moveTooltip(screen: { x: number; y: number }): void;
  setGraphics(settings: GraphicsSettings): void;
  setFps(fps: number): void;
  invalidateThumbs(): void;
  /** Short banner message, e.g. "Chain ×3!" or "Can't build on a mountain". */
  toast(text: string, tone?: 'good' | 'bad' | 'info', ms?: number): void;
  /**
   * v2: speech bubbles over buildings with open requests (state.requests), positioned with project().
   * Call every frame-ish (main calls it on camera change and after moves); keep it cheap.
   */
  placeRequestBubbles(state: GameState, project: (h: Hex) => { x: number; y: number }): void;
  /** One-time tutorial by id from ui/tutorials.ts, shown the first time its feature appears (seen list in localStorage). */
  tip(id: string): void;
  /** Close the open tutorial and show the next queued one (main calls it on each placement). */
  nextTip(): void;
  /** Blessings: the power being aimed (banner, active card), or null. */
  setPowerMode(mode: PowerMode | null): void;
  /** Bridge aiming banner (or null to clear). */
  setBridgeMode(active: boolean, text: string | null, onCancel?: () => void): void;
  /** Why the hovered hex is no valid pick for the aimed power or bridge (shown by the pointer); null hides it. */
  showPowerTip(text: string | null, screen?: { x: number; y: number }, tone?: 'bad' | 'good'): void;
  /** Kind picker for Wild Plot / Remodel. Cancelling just closes it. */
  pickPowerKind(req: KindRequest, onPick: (kind: BuildingKind) => void): void;
  /** v2: achievements earned this run, shown on the game-over postcard; snapshot = island picture (data URL). */
  showRunSummary(
    earned: { name: string; text: string; unlocks?: string }[],
    snapshot: string | null,
    isNewBest: boolean,
    extra?: Pick<RunSummary, 'arcade' | 'endless'>,
  ): void;
  /** Shows the map pins over the 3D world (main draws the world itself). Call again to update. */
  openArcadeMap(world: World, progress: ArcadeProgress, savedLevelId: number | null): void;
  showStory(scenes: StoryScene[], onDone?: () => void): void;
}

export type ThumbnailFn = (kind: BuildingKind, level: Level) => string;
