import type { BuildingKind, GameEvent, GameState, Hex, Level, SeasonId } from '../core/types';
import type { GraphicsSettings } from './graphics';
import type { BoatView, FlagView, PersonView } from './people-types';

export interface RendererCallbacks {
  /** Pointer moved over a hex (or off the island: null). `sea` is true for an open-sea hex (only while setSeaPicking(true)). */
  onHover(hex: Hex | null, screen: { x: number; y: number }, sea?: boolean): void;
  /** Left click on a hex (not fired after a camera drag). `sea` is true for an open-sea hex (only while setSeaPicking(true)). */
  onClick(hex: Hex, sea?: boolean): void;
  /** Campaign: a click on a person (instead of onClick; `at` is the hex behind them), and the person under the pointer (after onHover). */
  onPerson?(id: number, at: Hex | null): void;
  onPersonHover?(id: number | null, screen: { x: number; y: number }): void;
  /** Campaign battles: swords clash, a ship lands, the winners cheer. */
  onBattleHit?(kind: 'clash' | 'land' | 'cheer'): void;
  /** Optional smoothed FPS report (~2 Hz). */
  onFps?(fps: number): void;
}

/** Everything a campaign shows: the islands, and who and what moves on and between them. */
export interface CampaignScene {
  state: GameState;
  people: PersonView[];
  boats: BoatView[];
  flags: FlagView[];
}

/** Implemented by IslandRenderer in render/renderer.ts (Three.js). */
export interface RendererApi {
  /** Sync the scene with the state: build the island when the seed changes, add or upgrade buildings. */
  setState(state: GameState): void;
  /** Ghost preview of a building on a hex. kind or hex null hides it. */
  setGhost(kind: BuildingKind | null, hex: Hex | null, valid: boolean): void;
  /** Highlight hexes (e.g. cells whose score would change). Empty array clears. */
  setHighlights(hexes: { at: Hex; delta: number; gold?: boolean }[]): void;
  /** Play effects for game events: pop-in, growth glow and sparkles, floating +N numbers, chain banner text in world. */
  playEvents(events: GameEvent[]): void;
  /** Season mood: lighting, tint, rain (monsoon), snow on tops (winter), flowers (spring). Animated transition. */
  setSeason(season: SeasonId): void;
  /** Screen position (CSS px, relative to the container) of a hex's top centre. */
  project(hex: Hex): { x: number; y: number };
  /** Small isometric picture of a building on a grass hex, as a data URL, cached. For card art. */
  thumbnail(kind: BuildingKind, level: Level): string;
  dispose(): void;
}

// v2: setState must also show cell.locked (misty, desaturated, slightly lower, no flowers),
// cell.polluted (grey haze/smog puffs, browner grass), cell.floodWarning (pulsing blue ring + water rising at the edge),
// and playEvents gains: 'flood' (wave splash on hit cells, washed-away buildings sink), 'shrank' (building swaps down with a puff),
// 'landBought' (mist clears, tile rises into place), 'requestNew'/'requestDone'/'requestFailed' (handled by UI bubbles, renderer may ignore),
// 'coins' (small gold coin pops from markets).
// New kinds teahouse, school, lighthouse and level 3 of garden/market/farm/workshop need models.
export interface RendererV2 {
  /** PNG data URL of the current view, for the end-of-run postcard. */
  snapshot(): string;
  /** Apply PC graphics quality settings live without losing run state. */
  setGraphics(settings: GraphicsSettings): void;
  getGraphics(): GraphicsSettings;
}

// v3 (multi-island maps): setState also shows unconnected islands as misty locked land (clearing with a short ripple when
// state.connectedIslands gains them), state.bridges as wooden/stone/steel bridges (built section by section, residents walk
// over finished ones) and shipRoutes(state) as one sailing boat per route. playEvents adds bridgeBuilt / islandConnected effects.
export interface RendererV3 {
  /**
   * Highlight a candidate bridge: both land endpoints plus the sea hexes between them, green when valid, red when not
   * (the UI decides validity with core's bridgeError / canBuildBridge). Pass null for from or to to clear.
   */
  setBridgePreview(from: Hex | null, to: Hex | null, valid: boolean): void;
}

// v4 (free build islands): with setSeaPicking(true) the pointer also resolves open-sea hexes (the y=0 water plane) into
// onHover/onClick with sea = true. setIslandPreview shows a candidate island footprint green (valid) or red; null clears.
// playEvents adds islandRaised: the new island's tiles rise out of the sea.
export interface RendererV4 {
  setSeaPicking(on: boolean): void;
  setIslandPreview(hexes: Hex[] | null, valid: boolean): void;
}
