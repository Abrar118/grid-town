export type QualityPreset = 'low' | 'medium' | 'high' | 'ultra' | 'custom';
export type MeshDetail = 'low' | 'medium' | 'high';
export type ShadowQuality = 'off' | 'low' | 'high' | 'ultra';
export type RenderScale = 1 | 1.5 | 2;
export type Upscale = 'off' | 'quality' | 'balanced' | 'performance';
/** Ray-traced renderer only: rendered size / shown size for each upscaling level. */
export const UPSCALE_FACTOR: Record<Upscale, number> = { off: 1, quality: 2 / 3, balanced: 0.58, performance: 0.5 };

export interface GraphicsSettings {
  preset: QualityPreset;
  /** Geometry subdivisions: beveled hex rims, smooth canopies, sculpted mountains, rounded towers, petal flowers. */
  meshDetail: MeshDetail;
  /** Shadow map resolution, soft PCF filtering, and walker/flora shadow casting. */
  shadows: ShadowQuality;
  /** HDR post-processing: 4x MSAA + warm UnrealBloom + subtle atmospheric vignette. */
  postFx: boolean;
  /** Night starfield, drifting seasonal petals/snow/motes, and Fresnel/specular/caustic sea shading. */
  ambientFx: boolean;
  /** Max device pixel ratio cap for the WebGL canvas. */
  renderScale: RenderScale;
  /** Live FPS badge in the bottom-right corner. */
  showFps: boolean;
  /** Ray-traced renderer only: render smaller and upscale, where the machine can (MetalFX). */
  upscale: Upscale;
}

export type PresetKey = Exclude<QualityPreset, 'custom'>;

type PresetBody = Omit<GraphicsSettings, 'preset' | 'showFps' | 'upscale'>;

export const GRAPHICS_PRESETS: Record<PresetKey, PresetBody> = {
  low: { meshDetail: 'low', shadows: 'off', postFx: false, ambientFx: false, renderScale: 1 },
  medium: { meshDetail: 'medium', shadows: 'low', postFx: false, ambientFx: true, renderScale: 1.5 },
  high: { meshDetail: 'high', shadows: 'high', postFx: true, ambientFx: true, renderScale: 2 },
  ultra: { meshDetail: 'high', shadows: 'ultra', postFx: true, ambientFx: true, renderScale: 2 },
};

export const PRESET_LABELS: Record<QualityPreset, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  ultra: 'Ultra',
  custom: 'Custom',
};

/** Default PC profile: high-poly meshes, crisp soft shadows, HDR bloom, and ambient effects. */
export const DEFAULT_GRAPHICS: GraphicsSettings = {
  preset: 'high',
  ...GRAPHICS_PRESETS.high,
  showFps: false,
  upscale: 'performance',
};

const MESH_VALUES: readonly MeshDetail[] = ['low', 'medium', 'high'];
const SHADOW_VALUES: readonly ShadowQuality[] = ['off', 'low', 'high', 'ultra'];
const SCALE_VALUES: readonly RenderScale[] = [1, 1.5, 2];
const PRESET_KEYS: readonly PresetKey[] = ['low', 'medium', 'high', 'ultra'];

function detectPreset(body: PresetBody): QualityPreset {
  for (const key of PRESET_KEYS) {
    const p = GRAPHICS_PRESETS[key];
    if (
      p.meshDetail === body.meshDetail &&
      p.shadows === body.shadows &&
      p.postFx === body.postFx &&
      p.ambientFx === body.ambientFx &&
      p.renderScale === body.renderScale
    ) {
      return key;
    }
  }
  return 'custom';
}

export function applyPreset(preset: PresetKey, prev: GraphicsSettings = DEFAULT_GRAPHICS): GraphicsSettings {
  return {
    preset,
    ...GRAPHICS_PRESETS[preset],
    showFps: prev.showFps,
    upscale: prev.upscale,
  };
}

export function normalizeGraphics(raw: unknown): GraphicsSettings {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const meshDetail = MESH_VALUES.includes(o.meshDetail as MeshDetail) ? (o.meshDetail as MeshDetail) : DEFAULT_GRAPHICS.meshDetail;
  const shadows = SHADOW_VALUES.includes(o.shadows as ShadowQuality) ? (o.shadows as ShadowQuality) : DEFAULT_GRAPHICS.shadows;
  const postFx = typeof o.postFx === 'boolean' ? o.postFx : DEFAULT_GRAPHICS.postFx;
  const ambientFx = typeof o.ambientFx === 'boolean' ? o.ambientFx : DEFAULT_GRAPHICS.ambientFx;
  const renderScale = SCALE_VALUES.includes(o.renderScale as RenderScale) ? (o.renderScale as RenderScale) : DEFAULT_GRAPHICS.renderScale;
  const showFps = typeof o.showFps === 'boolean' ? o.showFps : DEFAULT_GRAPHICS.showFps;
  const upscale = Object.hasOwn(UPSCALE_FACTOR, String(o.upscale)) ? (o.upscale as Upscale) : DEFAULT_GRAPHICS.upscale;
  const body: PresetBody = { meshDetail, shadows, postFx, ambientFx, renderScale };
  return {
    preset: detectPreset(body),
    ...body,
    showFps,
    upscale,
  };
}

export interface DetailConfig {
  icoDetail: 0 | 1 | 2;
  bevelTiles: boolean;
  mountainSegs: readonly [number, number];
  pineLayers: number;
  pineSegs: number;
  flowersPerHex: number;
  tuftsPerHex: number;
  petalFlowers: boolean;
  seaSegs: number;
  cloudCount: number;
  cloudDetail: 1 | 2;
  walkerSegs: readonly [number, number];
  shadowMapSize: number;
  walkerShadows: boolean;
  decorShadows: boolean;
  moteCount: number;
  rainFrac: number;
  /** Procedural material detail (albedo variation + bump) on tiles, rock, buildings, foliage. */
  surfaceDetail: boolean;
  /** Tilt-shift + colour grade in the post chain (High and up). */
  grade: boolean;
  /** Depth-based screen-space ambient occlusion (High and up; costs a resolved MSAA depth texture). */
  ssao: boolean;
}

export function detailConfig(g: GraphicsSettings): DetailConfig {
  const ultra = g.preset === 'ultra';
  const high = g.meshDetail === 'high';
  const med = g.meshDetail === 'medium';
  return {
    icoDetail: high ? 2 : med ? 1 : 0,
    bevelTiles: g.meshDetail !== 'low',
    mountainSegs: high ? [18, 9] : med ? [12, 6] : [7, 3],
    pineLayers: high ? 5 : med ? 4 : 3,
    pineSegs: high ? 16 : med ? 10 : 6,
    flowersPerHex: ultra ? 20 : high ? 15 : med ? 10 : 6,
    tuftsPerHex: ultra ? 11 : high ? 8 : med ? 5 : 3,
    petalFlowers: g.meshDetail !== 'low',
    seaSegs: ultra ? 220 : high ? 176 : med ? 128 : 84,
    cloudCount: high ? 11 : med ? 8 : 6,
    cloudDetail: high ? 2 : 1,
    walkerSegs: high ? [18, 12] : med ? [10, 8] : [6, 5],
    shadowMapSize: g.shadows === 'ultra' ? 4096 : g.shadows === 'high' ? 2048 : g.shadows === 'low' ? 1024 : 0,
    walkerShadows: g.shadows === 'high' || g.shadows === 'ultra',
    decorShadows: g.shadows === 'ultra',
    moteCount: !g.ambientFx ? 0 : ultra ? 380 : 240,
    rainFrac: !g.ambientFx ? 0.45 : ultra ? 1.0 : 0.75,
    surfaceDetail: high,
    grade: high,
    ssao: high,
  };
}
