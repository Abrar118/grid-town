export type QualityPreset = 'low' | 'medium' | 'high' | 'ultra' | 'custom';
export type MeshDetail = 'low' | 'medium' | 'high';
export type ShadowQuality = 'off' | 'low' | 'high' | 'ultra';
export type RenderScale = 1 | 1.5 | 2;
export type Upscale = 'off' | 'quality' | 'balanced' | 'performance';
export type FsrMode = 'off' | 'quality' | 'balanced';
export type MaterialQuality = 'full' | 'simple';
export type AntiAliasing = 'off' | '2x' | '4x';
/** Ray-traced renderer only: rendered size / shown size for each upscaling level. */
export const UPSCALE_FACTOR: Record<Upscale, number> = { off: 1, quality: 2 / 3, balanced: 0.58, performance: 0.5 };
export const FSR_SCALE: Record<FsrMode, number> = { off: 1, quality: 0.77, balanced: 0.67 };
export const AA_SAMPLES: Record<AntiAliasing, number> = { off: 0, '2x': 2, '4x': 4 };

export interface GraphicsSettings {
  preset: QualityPreset;
  /** Geometry subdivisions: beveled hex rims, smooth canopies, sculpted mountains, rounded towers, petal flowers. */
  meshDetail: MeshDetail;
  /** Shadow map resolution, soft PCF filtering, and walker/flora shadow casting. */
  shadows: ShadowQuality;
  antialias: AntiAliasing;
  bloom: boolean;
  ssao: boolean;
  tiltShift: boolean;
  /** Night starfield, drifting seasonal petals/snow/motes, and Fresnel/specular/caustic sea shading. */
  ambientFx: boolean;
  /** Max device pixel ratio cap for the WebGL canvas. */
  renderScale: RenderScale;
  materials: MaterialQuality;
  skyLight: boolean;
  waterReflections: boolean;
  /** Live FPS badge in the bottom-right corner. */
  showFps: boolean;
  /** Ray-traced renderer only: render smaller and upscale, where the machine can (MetalFX). */
  upscale: Upscale;
  fsr: FsrMode;
}

export type PresetKey = Exclude<QualityPreset, 'custom'>;

type PresetBody = Omit<GraphicsSettings, 'preset' | 'showFps' | 'upscale' | 'fsr'>;

export const GRAPHICS_PRESETS: Record<PresetKey, PresetBody> = {
  low: {
    meshDetail: 'low',
    shadows: 'off',
    antialias: '2x',
    bloom: false,
    ssao: false,
    tiltShift: false,
    ambientFx: false,
    renderScale: 1,
    materials: 'simple',
    skyLight: false,
    waterReflections: false,
  },
  medium: {
    meshDetail: 'medium',
    shadows: 'low',
    antialias: '4x',
    bloom: false,
    ssao: false,
    tiltShift: false,
    ambientFx: true,
    renderScale: 1.5,
    materials: 'full',
    skyLight: true,
    waterReflections: false,
  },
  high: {
    meshDetail: 'high',
    shadows: 'high',
    antialias: '4x',
    bloom: true,
    ssao: true,
    tiltShift: true,
    ambientFx: true,
    renderScale: 2,
    materials: 'full',
    skyLight: true,
    waterReflections: false,
  },
  ultra: {
    meshDetail: 'high',
    shadows: 'ultra',
    antialias: '4x',
    bloom: true,
    ssao: true,
    tiltShift: true,
    ambientFx: true,
    renderScale: 2,
    materials: 'full',
    skyLight: true,
    waterReflections: false,
  },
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
  fsr: 'off',
};

const MESH_VALUES: readonly MeshDetail[] = ['low', 'medium', 'high'];
const SHADOW_VALUES: readonly ShadowQuality[] = ['off', 'low', 'high', 'ultra'];
const SCALE_VALUES: readonly RenderScale[] = [1, 1.5, 2];
const MATERIAL_VALUES: readonly MaterialQuality[] = ['full', 'simple'];
const PRESET_KEYS: readonly PresetKey[] = ['low', 'medium', 'high', 'ultra'];

function detectPreset(body: PresetBody): QualityPreset {
  for (const key of PRESET_KEYS) {
    const p = GRAPHICS_PRESETS[key];
    if (
      p.meshDetail === body.meshDetail &&
      p.shadows === body.shadows &&
      p.antialias === body.antialias &&
      p.bloom === body.bloom &&
      p.ssao === body.ssao &&
      p.tiltShift === body.tiltShift &&
      p.ambientFx === body.ambientFx &&
      p.renderScale === body.renderScale &&
      p.materials === body.materials &&
      p.skyLight === body.skyLight &&
      p.waterReflections === body.waterReflections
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
    fsr: prev.fsr,
  };
}

export function normalizeGraphics(raw: unknown): GraphicsSettings {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const meshDetail = MESH_VALUES.includes(o.meshDetail as MeshDetail) ? (o.meshDetail as MeshDetail) : DEFAULT_GRAPHICS.meshDetail;
  const shadows = SHADOW_VALUES.includes(o.shadows as ShadowQuality) ? (o.shadows as ShadowQuality) : DEFAULT_GRAPHICS.shadows;
  const antialias = Object.hasOwn(AA_SAMPLES, String(o.antialias)) ? (o.antialias as AntiAliasing) : DEFAULT_GRAPHICS.antialias;
  const legacyPost = typeof o.postFx === 'boolean' ? o.postFx : undefined;
  const bloom = typeof o.bloom === 'boolean' ? o.bloom : legacyPost !== undefined ? legacyPost : DEFAULT_GRAPHICS.bloom;
  const ssao = typeof o.ssao === 'boolean' ? o.ssao : legacyPost !== undefined ? legacyPost && meshDetail === 'high' : DEFAULT_GRAPHICS.ssao;
  const tiltShift = typeof o.tiltShift === 'boolean' ? o.tiltShift : legacyPost !== undefined ? legacyPost && meshDetail === 'high' : DEFAULT_GRAPHICS.tiltShift;
  const ambientFx = typeof o.ambientFx === 'boolean' ? o.ambientFx : DEFAULT_GRAPHICS.ambientFx;
  const renderScale = SCALE_VALUES.includes(o.renderScale as RenderScale) ? (o.renderScale as RenderScale) : DEFAULT_GRAPHICS.renderScale;
  const materials = MATERIAL_VALUES.includes(o.materials as MaterialQuality) ? (o.materials as MaterialQuality) : DEFAULT_GRAPHICS.materials;
  const skyLight = typeof o.skyLight === 'boolean' ? o.skyLight : DEFAULT_GRAPHICS.skyLight;
  const waterReflections = typeof o.waterReflections === 'boolean' ? o.waterReflections : DEFAULT_GRAPHICS.waterReflections;
  const showFps = typeof o.showFps === 'boolean' ? o.showFps : DEFAULT_GRAPHICS.showFps;
  const upscale = Object.hasOwn(UPSCALE_FACTOR, String(o.upscale)) ? (o.upscale as Upscale) : DEFAULT_GRAPHICS.upscale;
  const fsr = Object.hasOwn(FSR_SCALE, String(o.fsr)) ? (o.fsr as FsrMode) : DEFAULT_GRAPHICS.fsr;
  const body: PresetBody = {
    meshDetail,
    shadows,
    antialias,
    bloom,
    ssao,
    tiltShift,
    ambientFx,
    renderScale,
    materials,
    skyLight,
    waterReflections,
  };
  return {
    preset: detectPreset(body),
    ...body,
    showFps,
    upscale,
    fsr,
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
  /** Colour grade in the post chain (High and up). */
  grade: boolean;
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
    surfaceDetail: high && g.materials === 'full',
    grade: high,
  };
}
