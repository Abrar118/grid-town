import * as THREE from 'three';
import type { NativeScene } from './native';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { BuildingKind, Cell, GameEvent, GameState, Hex, Level, SeasonId } from '../core/types';
import { FREE_MAP_RADIUS, shipRoutes } from '../core/game';
import { isFuture, isPowered, powerNets } from '../core/power';
import { bridgeLook } from '../core/transit';
import { SeasonalMotes, Starfield } from './ambient';
import { SeaLinks } from './bridges';
import { Transit, lineHeading } from './transit';
import type { CampaignScene, RendererApi, RendererCallbacks, RendererV2, RendererV3 } from './api';
import { BattleScene } from './battle';
import { Flags } from './flags';
import { Fleet } from './fleet';
import type { BattleView } from './people-types';
import { CellFx, Coins, Pulses } from './cellfx';
import { BuildingBatch } from './building-batch';
import { BUILD_SCALE, createBuilding, modelName, type BuildCtx, type BuildingModel } from './buildings';
import { SNAPSHOT_TOD, START_TOD, computeLook, makeLook, todAt } from './daynight';
import { FxLabels, LightColumns, ParticlePool, Rain } from './effects';
import { Fireflies } from './fireflies';
import { FsrPipeline, fsrDimensions } from './fsr';
import { beveledHexTopGeom } from './geom';
import { AA_SAMPLES, DEFAULT_GRAPHICS, FSR_SCALE, UPSCALE_FACTOR, detailConfig, normalizeGraphics, type DetailConfig, type GraphicsSettings } from './graphics';
import { SIZE, SQRT3, clamp, easeOutBack, easeOutCubic, hash, hexToWorld, keyOf, smoothstep } from './hex';
import { LAYER, groundMaterial, makeMats, setSimpleMaterials, U, type Mats } from './materials';
import { INPUT_WAKE_MS, frameDeltaSeconds, shouldRenderFrame } from './pacing';
import { PostFx, type PostOptions } from './postfx';
import { envIntensity, skyEnvironment, skyLight } from './sky';
import { setSurfaceDetail } from './surface';
import { SeaLife } from './sealife';
import { SEASONS, cloneParams, mixParams, type SeasonParams } from './seasons';
import { buildTerrain, type CellInfo, type TerrainScene } from './terrain';
import { Walkers, planWalkers, type PlanCell } from './walkers';
import { Footpaths } from './footpaths';
import { MarvelFx, STRIKE_COLOR } from './marvels';
import { DISTRICTS, MARVELS, STORMS } from '../core';

/** Neutral tone mapping keeps colours saturated (ACES greyed them out); a touch less exposure stops greens going neon. */
const EXPOSURE = 0.88;
const HEMI_SHARE = 0.55;
import { WaterReflection, buildLandField, createClouds, createSea, type Clouds, type Sea } from './water';
import './fx.css';

/** Height of the sea surface (matches the sea mesh in water.ts). */
const SEA_PLANE_Y = -0.25;
/** Distance from the map centre to the farthest cell centre of a radius-5 island. */
const CLASSIC_REACH = 5 * Math.sqrt(3);
/** Starting camera angles: down from straight above, and around. */
const VIEW_POLAR = 0.72;
const VIEW_AZIMUTH = 0.45;
/** Card-picture camera: distance and look-at point (tile centre, a little above the ground). */
const THUMB_DIST = 4.6;
const THUMB_LOOK = new THREE.Vector3(0, 0.55, 0);
const DROP_DUR = 0.65;
const POP_DUR = 0.55;
const SEASON_DUR = 1.5;
const DRAG_PX = 5;
const REVEAL_DUR = 0.95;
const SINK_DUR = 1.1;

interface Shown {
  kind: BuildingKind;
  level: Level;
}

interface Entry {
  key: string;
  cell: CellInfo;
  root: THREE.Group;
  inner: THREE.Group;
  pickMesh: THREE.Mesh;
  modelName: string;
  winDelay: number;
  powered: boolean;
  /** Size the model is drawn at. */
  scale: number;
  shown: Shown;
  want: Shown;
  wantSince: number;
  grows: { at: number; to: Shown }[];
  anim: { type: 'drop' | 'pop'; t0: number } | null;
  matrixDirty: boolean;
  lastY: number;
}

interface Sinking {
  key: string;
  cell: CellInfo;
  root: THREE.Group;
  inner: THREE.Group;
  scale: number;
  model: BuildingModel;
  t0: number;
  mats: THREE.Material[];
}

interface PendingVisual {
  born: number;
  placed?: BuildingKind;
  grows: { step: number; to: Shown }[];
}

function hexGeometry(inner: number, outer: number): THREE.BufferGeometry {
  const g = new THREE.RingGeometry(inner, outer, 6, 1, Math.PI / 6, Math.PI * 2);
  g.rotateX(-Math.PI / 2);
  return g;
}

function hexFill(r: number): THREE.BufferGeometry {
  const g = new THREE.CircleGeometry(r, 6, Math.PI / 6);
  g.rotateX(-Math.PI / 2);
  return g;
}

export class IslandRenderer implements RendererApi, RendererV2, RendererV3 {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly mats: Mats = makeMats();
  private readonly buildCtx: BuildCtx;
  private puffGeom: THREE.BufferGeometry;
  private readonly buildingBatch: BuildingBatch;
  private readonly fsr = new FsrPipeline();
  private readonly reflection = new WaterReflection();
  private readonly reflectHidden: THREE.Object3D[] = [];
  private skyEnv: THREE.Texture | null = null;
  private readonly tmpMat = new THREE.Matrix4();
  private readonly pickProxyGeo = new THREE.CylinderGeometry(0.62, 0.66, 1.35, 6).translate(0, 0.675, 0);
  private readonly pickProxyMat = new THREE.MeshBasicMaterial({ visible: false });
  private readonly sun: THREE.DirectionalLight;
  private readonly hemi: THREE.HemisphereLight;
  private readonly islandRoot = new THREE.Group();
  private readonly buildingsRoot = new THREE.Group();
  private readonly fogObj = new THREE.Fog(0xc3d4dc, 45, 125);
  private clouds: Clouds;
  private sea: Sea | null = null;
  private readonly postFx: PostFx;
  private readonly stars = new Starfield();
  private readonly motes = new SeasonalMotes();
  private readonly seaLife = new SeaLife();
  private readonly rain = new Rain();
  private readonly dust = new ParticlePool(160, false);
  private readonly sparks = new ParticlePool(520, true);
  private readonly columns = new LightColumns();
  private readonly labels: FxLabels;
  private readonly cellFx = new CellFx();
  private readonly pulses = new Pulses();
  private readonly coins = new Coins();
  private readonly raycaster = new THREE.Raycaster();
  private readonly resizeObs: ResizeObserver;
  private graphics: GraphicsSettings;
  private msaaSamples: number;

  private terrain: TerrainScene | null = null;
  private terrainSig = '';
  private lastState: GameState | null = null;
  private seed = 0;
  private readonly entries = new Map<string, Entry>();
  private pickList: THREE.Object3D[] = [];
  private pending = new Map<string, PendingVisual>();
  private timers: { at: number; fn: () => void }[] = [];
  // buildings that left the state: wait one frame for a 'flood' event, then sink away or vanish
  private limbo: Entry[] = [];
  private sinking: Sinking[] = [];
  private readonly washedKeys = new Map<string, number>();

  // season
  private seasonCur: SeasonParams = cloneParams(SEASONS.spring);
  private seasonFrom: SeasonParams = cloneParams(SEASONS.spring);
  private seasonTo: SeasonParams = SEASONS.spring;
  private seasonT0 = -10;
  private seasonActive = false;

  // day / night
  private readonly look = makeLook();
  private todOverride: number | null = null;

  // residents + night ambience
  private readonly walkers: Walkers;
  private readonly footpaths = new Footpaths();
  private readonly links = new SeaLinks(this.mats);
  private readonly transit = new Transit(this.mats);
  /** Ways and fenced-off or built-over hexes whose flowers the sync hid, to show them again. */
  private bare = new Set<string>();
  private readonly marvelFx = new MarvelFx(this.mats, (k) => {
    const c = this.terrain?.byKey.get(k);
    return c && { x: c.x, y: c.topY + c.lift + c.sink, z: c.z };
  });
  /** The campaign on screen, or null. */
  private campaign: CampaignScene | null = null;
  private readonly topOf = (k: string): { x: number; y: number; z: number } | undefined => {
    const c = this.terrain?.byKey.get(k);
    return c && { x: c.x, y: c.topY, z: c.z };
  };
  private readonly fleet = new Fleet(this.mats);
  private readonly flags = new Flags(this.mats, this.topOf);
  private readonly battle = new BattleScene(this.mats, this.topOf);
  /** Campaign: clicks and hovers look for people first. */
  pickPeople = false;
  /** How far the picture is pushed up, as a share of the height, and to the right, as a share of the width. */
  private nudge = 0.09;
  private shift = 0;
  private stormAt: Hex | undefined;
  /** Where the camera is gliding to (see glideTo), or null. */
  private glide: THREE.Vector3 | null = null;
  /** Camera distance to glide to, or 0 to keep it. */
  private glideDist = 0;
  /** Island ids that were cut off (not connected to home) in the last synced state. */
  private isoPrev = new Set<number>();
  /** 1 for classic (radius 5) maps; larger maps zoom out, widen the shadow box, fog and pan range by this factor. */
  private viewScale = 1;
  private wideView = false;
  /** Distance from the map centre to its farthest hex. */
  private reach = 0;
  private seasonIdx = 0;
  private readonly fireflies: Fireflies;
  private walkSig = '';
  private walkDirtyAt = 0;

  // interaction & keyboard camera
  private hoverKey: string | null = null;
  private seaPicking = false;
  private lifting = new Set<CellInfo>();
  private down: { x: number; y: number; button: number } | null = null;
  private dragged = false;
  private pointerX = 0;
  private pointerY = 0;
  private pointerPending = false;
  private readonly keys = new Set<string>();
  private camPanX = 0;
  private camPanZ = 0;
  private camRot = 0;
  private camZoom = 0;
  private readonly tmpFwd = new THREE.Vector3();
  private readonly tmpRight = new THREE.Vector3();
  private readonly tmpOffset = new THREE.Vector3();
  private readonly hoverRing: THREE.Mesh;
  private readonly hoverMat: THREE.MeshBasicMaterial;
  private readonly ringGeo = hexGeometry(0.62, 0.8);
  private readonly outlineGeo = hexGeometry(0.86, 0.97);
  private readonly fillGeo = hexFill(0.8);
  private readonly hlGroup = new THREE.Group();
  private hlPool: { group: THREE.Group; ring: THREE.Mesh; fill: THREE.Mesh }[] = [];
  private hlItems: { hex: Hex; group: THREE.Group }[] = [];
  private readonly hlMats = {
    gold: [
      new THREE.MeshBasicMaterial({ color: 0xffd048, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }),
      new THREE.MeshBasicMaterial({ color: 0xffd048, transparent: true, opacity: 0.24, depthWrite: false, toneMapped: false }),
    ],
    plus: [
      new THREE.MeshBasicMaterial({ color: 0x59f08a, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }),
      new THREE.MeshBasicMaterial({ color: 0x59f08a, transparent: true, opacity: 0.22, depthWrite: false, toneMapped: false }),
    ],
    minus: [
      new THREE.MeshBasicMaterial({ color: 0xff5a4d, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }),
      new THREE.MeshBasicMaterial({ color: 0xff5a4d, transparent: true, opacity: 0.22, depthWrite: false, toneMapped: false }),
    ],
  };
  private readonly ghostRoot = new THREE.Group();
  private readonly ghostMats = new Map<THREE.Material, THREE.MeshStandardMaterial>();
  private readonly ghostCache = new Map<BuildingKind, BuildingModel>();
  private ghostHex: Hex | null = null;

  // thumbnails
  private thumbRenderer: THREE.WebGLRenderer | null = null;
  private thumbSky: THREE.Texture | null = null;
  private readonly thumbCache = new Map<string, string>();

  private time = 0;
  private last = 0;
  private activeUntil = 0;
  private shadowDirty = true;
  private shadowSkip = false;
  private lastShadowTx = 0;
  private lastShadowTz = 0;
  private raf = 0;
  private introT0 = -10;
  private rippleAcc = 0;
  private fpsAcc = 0;
  private fpsFrames = 0;
  private disposed = false;
  private width = 1;
  private height = 1;

  constructor(
    private readonly container: HTMLElement,
    private readonly callbacks: RendererCallbacks,
    initialGraphics: GraphicsSettings = DEFAULT_GRAPHICS,
  ) {
    if (getComputedStyle(container).position === 'static') container.style.position = 'relative';
    this.graphics = normalizeGraphics(initialGraphics);
    const cfg = detailConfig(this.graphics);
    this.puffGeom = new THREE.IcosahedronGeometry(0.06, Math.max(1, cfg.icoDetail));
    this.buildCtx = { mats: this.mats, puffGeom: this.puffGeom, detail: this.graphics.meshDetail };
    this.buildingBatch = new BuildingBatch(this.mats, this.puffGeom);
    this.walkers = new Walkers(this.mats, this.graphics.meshDetail, cfg.walkerShadows);
    this.walkers.onTraverse = (a, b, n) => this.footpaths.addTraversal(a, b, n);
    this.fireflies = new Fireflies(this.mats);
    computeLook(this.look, this.seasonCur, this.curTod());

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      outputBufferType: THREE.HalfFloatType,
    });
    this.msaaSamples = AA_SAMPLES[this.graphics.antialias];
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.renderbufferStorageMultisample === 'function') {
      const origMsaa = gl.renderbufferStorageMultisample.bind(gl);
      gl.renderbufferStorageMultisample = (target, samples, internalformat, width, height) => {
        origMsaa(target, Math.min(samples, this.msaaSamples), internalformat, width, height);
      };
    }
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.graphics.renderScale));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    setSurfaceDetail(cfg.surfaceDetail);
    setSimpleMaterials(this.graphics.materials === 'simple');
    this.postFx = new PostFx(Math.max(1, container.clientWidth), Math.max(1, container.clientHeight));
    this.postFx.apply(this.renderer, this.postOpts(this.graphics, cfg), this.graphics.fsr !== 'off');
    const el = this.renderer.domElement;
    el.classList.add('gt-webgl');
    el.style.display = 'block';
    el.style.width = '100%';
    el.style.height = '100%';
    el.style.touchAction = 'none';
    container.appendChild(el);

    this.scene.fog = this.fogObj;
    this.scene.background = new THREE.Color(0xc3d4dc);
    if (this.graphics.skyLight) this.skyEnv = skyEnvironment(this.renderer);
    this.scene.environment = this.skyEnv;
    this.scene.userData.skyLight = skyLight();

    // lights
    this.hemi = new THREE.HemisphereLight(0xc4d8eb, 0x8a9972, 1.22);
    this.sun = new THREE.DirectionalLight(0xffecd0, 2.85);
    this.sun.position.set(9, 16, 7);
    this.sun.castShadow = cfg.shadowMapSize > 0;
    const initShadow = Math.min(Math.max(1024, cfg.shadowMapSize), this.renderer.capabilities.maxTextureSize);
    this.sun.shadow.mapSize.set(initShadow, initShadow);
    const sc = this.sun.shadow.camera;
    sc.left = -13;
    sc.right = 13;
    sc.top = 13;
    sc.bottom = -13;
    sc.near = 2;
    sc.far = 50;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.04;
    this.sun.shadow.radius = 3;
    this.sun.shadow.intensity = 0.84;
    this.scene.add(this.hemi, this.sun, this.sun.target);

    // camera + controls
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.5, 400);
    // Input listens on the container, so it keeps working while the canvas is hidden for the native renderer.
    this.controls = new OrbitControls(this.camera, container);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minPolarAngle = 0.35;
    this.controls.maxPolarAngle = 1.12;
    this.controls.minDistance = 8;
    this.controls.maxDistance = 36;
    this.controls.rotateSpeed = 0.72;
    this.controls.zoomSpeed = 0.85;
    this.controls.screenSpacePanning = false;
    this.controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
    this.controls.target.set(0, 0.3, 0);
    this.controls.addEventListener('change', this.clampPan);

    // scene graph
    this.buildingsRoot.add(this.buildingBatch.group);
    this.islandRoot.add(this.buildingsRoot, this.hlGroup, this.ghostRoot);
    this.ghostRoot.visible = false;
    this.islandRoot.add(this.transit.group, this.links.group, this.cellFx.group, this.pulses.group, this.coins.mesh, this.footpaths.group, this.walkers.group, this.fireflies.mesh, this.marvelFx.group, this.fleet.group, this.flags.group, this.battle.group);
    this.battle.onHit = (_x, _y, _z, kind) => this.callbacks.onBattleHit?.(kind);
    this.scene.add(this.islandRoot);
    this.rain.lines.position.set(0, 0, 0);
    this.scene.add(this.seaLife.group, this.stars.points, this.motes.points, this.rain.lines, this.dust.points, this.sparks.points, this.columns.group);
    this.clouds = createClouds(this.mats.cloud, cfg.cloudCount);
    this.scene.add(this.clouds.group);
    this.installSea(buildLandField([]));

    this.cellFx.setDetail(this.graphics.meshDetail);
    this.stars.setEnabled(this.graphics.ambientFx);
    this.seaLife.setEnabled(this.graphics.ambientFx);
    this.motes.setCount(cfg.moteCount);
    this.rain.setDensity(cfg.rainFrac);

    this.hoverMat = new THREE.MeshBasicMaterial({ color: 0x7fe8d8, transparent: true, opacity: 0.95, depthWrite: false, toneMapped: false });
    this.hoverRing = new THREE.Mesh(this.outlineGeo, this.hoverMat);
    this.hoverRing.visible = false;
    this.hoverRing.renderOrder = 6;
    this.islandRoot.add(this.hoverRing);

    this.labels = new FxLabels(container);

    this.applySeason(this.seasonCur);
    this.resize();
    this.fitCamera();
    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(container);

    container.addEventListener('pointerdown', this.onDown);
    container.addEventListener('pointermove', this.onMove);
    container.addEventListener('pointerup', this.onUp);
    container.addEventListener('pointerleave', this.onLeave);
    container.addEventListener('wheel', this.onWake, { passive: true });
    container.addEventListener('contextmenu', this.onContext);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    window.addEventListener('focus', this.onWake);

    this.raf = requestAnimationFrame(this.frame);
  }

  // ---------------------------------------------------------------- API

  /** `stormAt` pins the storm boss to a hex (the world map) instead of over its marks. */
  setState(state: GameState, stormAt?: Hex): void {
    if (state === this.lastState) return;
    this.lastState = state;
    this.stormAt = stormAt;
    this.onWake();
    this.invalidateShadows();
    let sig = `${state.seed}:${state.radius}:`;
    for (const k in state.cells) sig += k + state.cells[k].terrain[0];
    const fresh = sig !== this.terrainSig;
    // Same island, different terrain (a burnt forest turned to grass): rebuild without replaying the intro.
    const sameIsland = fresh && this.terrainSig.startsWith(`${state.seed}:${state.radius}:`);
    const savedIntro = this.introT0;
    if (fresh) this.rebuildTerrain(state, sig);
    if (sameIsland) {
      this.introT0 = savedIntro;
      if (this.time - savedIntro >= 1) {
        this.islandRoot.scale.setScalar(1);
        this.islandRoot.position.y = 0;
      }
    }
    const t = this.terrain;
    if (!t) return;
    this.syncCells(state, fresh);
    this.syncLinks(state, fresh);
    this.cellFx.syncFire(state.cells, fresh);
    this.marvelFx.sync(state, stormAt);
    for (const k in state.cells) if (state.cells[k].marvel) t.decor.setHidden(k, true);
    this.syncGround(state);
    t.decor.commit();
    let changed = false;
    for (const k in state.cells) {
      const b = state.cells[k].building;
      const e = this.entries.get(k);
      if (!b) {
        if (e) {
          this.entries.delete(k);
          this.limbo.push(e);
          changed = true;
        }
        continue;
      }
      if (!e) {
        this.createEntry(k, { kind: b.kind, level: b.level });
        changed = true;
      } else if (e.want.kind !== b.kind || e.want.level !== b.level) {
        e.want = { kind: b.kind, level: b.level };
        e.wantSince = this.time;
      }
    }
    if (changed) this.rebuildPick();
    this.applyPending();
    this.syncBuildings(state);
    let wsig = '';
    for (const k in state.cells) {
      const c = state.cells[k];
      wsig += c.locked || this.isoPrev.has(c.islandId ?? 0) ? `${k}L;` : c.building ? `${k}${c.building.kind[0]}${c.building.level};` : c.annex ? `${k}A;` : '';
    }
    for (const b of state.bridges ?? []) wsig += `b${b.from.q},${b.from.r}>${b.to.q},${b.to.r}${bridgeLook(state, b)};`;
    for (const p of this.campaign?.people ?? []) wsig += `p${p.id}${p.look.hat}${p.look.tool}${p.home.q},${p.home.r}>${p.work?.q},${p.work?.r};`;
    if (wsig !== this.walkSig) {
      this.walkSig = wsig;
      this.rebuildLife();
    }
  }

  /** Shows a campaign (its islands, people, ships and flags), or null to clear what only a campaign has. */
  setCampaign(scene: CampaignScene | null): void {
    this.campaign = scene;
    this.invalidateShadows();
    this.onWake();
    if (scene) {
      this.setState(scene.state);
      this.fleet.setBoats(scene.boats, scene.state.cells);
      this.flags.set(scene.flags);
      return;
    }
    this.battle.skip();
    this.fleet.setBoats([], {});
    this.fleet.reset();
    this.flags.set([]);
    this.walkers.select(null);
    this.pickPeople = false;
    this.walkSig = '';
  }

  /** Rings a person of the campaign. */
  selectPerson(id: number | null): void {
    this.walkers.select(id);
  }

  /** Plays a landing on the shore. Returns how many seconds it takes. */
  playBattle(b: BattleView): number {
    this.invalidateShadows();
    return this.battle.play(b, this.time);
  }

  skipBattle(): void {
    this.invalidateShadows();
    this.battle.skip();
  }

  /** The title screen: the camera circles slowly, with the picture pushed aside (`shift`: share of the width) to leave room for the menu. */
  setShowcase(on: boolean, shift = 0): void {
    this.shift = on ? shift : 0;
    this.controls.autoRotate = on && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.controls.autoRotateSpeed = 0.22;
    this.offsetView();
  }

  private offsetView(): void {
    this.camera.setViewOffset(this.width, this.height, Math.round(-this.width * this.shift), Math.round(this.height * this.nudge), this.width, this.height);
  }

  /** Time of day (0..1, 0 = midnight). Pass null to go back to the real-time cycle. For tuning and tests. */
  setTimeOfDay(tod: number | null): void {
    this.todOverride = tod;
    this.invalidateShadows();
  }

  private postOpts(g: GraphicsSettings, cfg: DetailConfig): PostOptions {
    return { bloom: g.bloom, ssao: g.ssao, tiltShift: g.tiltShift, grade: cfg.grade };
  }

  private syncWebGlOnly(): void {
    const rt = Boolean(this._native);
    const cfg = detailConfig(this.graphics);
    setSimpleMaterials(!rt && this.graphics.materials === 'simple');
    setSurfaceDetail(rt ? this.graphics.meshDetail === 'high' : cfg.surfaceDetail);
    if (rt || !this.graphics.waterReflections) {
      this.reflection.release();
      this.sea?.setReflection(null);
    }
    this.applyLook(this.curTod());
  }

  getGraphics(): GraphicsSettings {
    return this.graphics;
  }

  /** Apply graphics settings live, rebuilding high-poly meshes in place without resetting camera or intro. */
  setGraphics(settings: GraphicsSettings): void {
    const prev = this.graphics;
    const prevCfg = detailConfig(prev);
    const next = normalizeGraphics(settings);
    const nextCfg = detailConfig(next);
    this.graphics = next;
    this.onWake();
    this.invalidateShadows();

    if (next.renderScale !== prev.renderScale) this.resize();
    if (next.antialias !== prev.antialias) {
      this.msaaSamples = AA_SAMPLES[next.antialias];
      this.reallocateRenderTargets();
    }
    if (next.fsr !== prev.fsr) {
      if (next.fsr === 'off') this.fsr.releaseTargets();
      this.updateParticleScales();
    }
    if (
      next.bloom !== prev.bloom ||
      next.ssao !== prev.ssao ||
      next.tiltShift !== prev.tiltShift ||
      next.fsr !== prev.fsr ||
      nextCfg.grade !== prevCfg.grade
    ) {
      this.postFx.apply(this.renderer, this.postOpts(next, nextCfg), next.fsr !== 'off');
    }

    // Shadows
    const wantsShadow = nextCfg.shadowMapSize > 0;
    this.sun.castShadow = wantsShadow;
    if (wantsShadow) {
      const sz = Math.min(nextCfg.shadowMapSize, this.renderer.capabilities.maxTextureSize);
      if (this.sun.shadow.mapSize.x !== sz || this.sun.shadow.mapSize.y !== sz) {
        this.sun.shadow.mapSize.set(sz, sz);
        if (this.sun.shadow.map) {
          this.sun.shadow.map.dispose();
          this.sun.shadow.map = null;
        }
      }
    }
    const rt = Boolean(this._native);
    setSimpleMaterials(!rt && next.materials === 'simple');
    setSurfaceDetail(rt ? next.meshDetail === 'high' : nextCfg.surfaceDetail);
    if (rt || !next.waterReflections) {
      this.reflection.release();
      this.sea?.setReflection(null);
    }
    this.walkers.setGraphics(next.meshDetail, nextCfg.walkerShadows);
    this.transit.setGraphics(next);
    this.terrain?.decor.setShadows(nextCfg.decorShadows);

    // Ambient effects & sea shader
    this.stars.setEnabled(next.ambientFx);
    this.seaLife.setEnabled(next.ambientFx);
    this.motes.setCount(nextCfg.moteCount);
    this.rain.setDensity(nextCfg.rainFrac);
    this.sea?.setRich(next.ambientFx);

    const geoChanged =
      next.meshDetail !== prev.meshDetail ||
      nextCfg.seaSegs !== prevCfg.seaSegs ||
      nextCfg.flowersPerHex !== prevCfg.flowersPerHex ||
      nextCfg.tuftsPerHex !== prevCfg.tuftsPerHex ||
      nextCfg.cloudCount !== prevCfg.cloudCount;

    if (geoChanged) {
      const oldPuff = this.puffGeom;
      this.puffGeom = new THREE.IcosahedronGeometry(0.06, Math.max(1, nextCfg.icoDetail));
      this.buildCtx.puffGeom = this.puffGeom;
      this.buildCtx.detail = next.meshDetail;
      this.buildingBatch.setPuffGeom(this.puffGeom);
      this.cellFx.setDetail(next.meshDetail);

      for (const m of this.ghostCache.values()) m.dispose();
      this.ghostCache.clear();
      this.ghostRoot.clear();
      this.ghostRoot.visible = false;
      this.thumbCache.clear();

      this.scene.remove(this.clouds.group);
      this.clouds.dispose();
      this.clouds = createClouds(this.mats.cloud, nextCfg.cloudCount);
      this.scene.add(this.clouds.group);

      if (this.lastState) {
        const savedIntro = this.introT0;
        const st = this.lastState;
        this.terrainSig = '';
        this.lastState = null;
        this.setState(st, this.stormAt);
        this.introT0 = savedIntro;
        if (this.time - this.introT0 >= 1) {
          this.islandRoot.scale.setScalar(1);
          this.islandRoot.position.y = 0;
        }
      }
      oldPuff.dispose();
    }
    this.applyLook(this.curTod());
  }

  setGhost(kind: BuildingKind | null, hex: Hex | null, valid: boolean): void {
    this.onWake();
    this.ghostHex = kind && hex ? hex : null;
    if (!kind || !hex || !this.terrain) {
      this.ghostRoot.visible = false;
      return;
    }
    let m = this.ghostCache.get(kind);
    if (!m) {
      m = createBuilding(kind, 1, this.buildCtx);
      m.group.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (o.userData.noGhost) o.visible = false;
        if (!mesh.isMesh) return;
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        const bucket = mesh.userData.bucket as string | undefined;
        if (bucket) mesh.material = bucket === 'glow' || bucket === 'win' ? this.mats.ghostGlow : this.ghostMaterial(mesh.material as THREE.MeshStandardMaterial);
      });
      m.group.scale.setScalar(kind === 'megacity' ? 1 : BUILD_SCALE);
      this.ghostCache.set(kind, m);
    }
    this.ghostRoot.clear();
    this.ghostRoot.add(m.group);
    for (const gm of this.ghostMats.values()) {
      gm.color.setHex(valid ? 0xffffff : 0xffc4c4);
      gm.emissive.setHex(valid ? 0x0c3016 : 0x7a1515);
    }
    this.mats.ghostGlow.color.setHex(valid ? 0xc8ffd2 : 0xffc0c0);
    const { x, z } = hexToWorld(hex.q, hex.r);
    const c = this.terrain.byKey.get(keyOf(hex.q, hex.r));
    this.ghostRoot.position.set(x, c ? c.topY : 0.3, z);
    this.ghostRoot.visible = true;
  }

  /** See-through copy of a building material for the placement preview. */
  private ghostMaterial(source: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
    let m = this.ghostMats.get(source);
    if (!m) {
      m = source.clone();
      m.transparent = true;
      m.opacity = 0.82;
      m.depthWrite = false;
      this.ghostMats.set(source, m);
    }
    return m;
  }

  /** Green for a gain, red for a loss, gold for a suggestion. */
  setHighlights(hexes: { at: Hex; delta: number; gold?: boolean }[]): void {
    this.onWake();
    for (const it of this.hlItems) it.group.visible = false;
    this.hlItems = [];
    if (!this.terrain) return;
    let idx = 0;
    for (const h of hexes) {
      if (!h.delta) continue;
      const c = this.terrain.byKey.get(keyOf(h.at.q, h.at.r));
      if (!c) continue;
      let slot = this.hlPool[idx];
      if (!slot) {
        const g = new THREE.Group();
        const ring = new THREE.Mesh(this.ringGeo, this.hlMats.plus[0]);
        const fill = new THREE.Mesh(this.fillGeo, this.hlMats.plus[1]);
        ring.renderOrder = 7;
        fill.renderOrder = 6;
        fill.position.y = -0.005;
        g.add(fill, ring);
        this.hlGroup.add(g);
        slot = { group: g, ring, fill };
        this.hlPool.push(slot);
      }
      const m = h.gold ? this.hlMats.gold : h.delta > 0 ? this.hlMats.plus : this.hlMats.minus;
      slot.ring.material = m[0];
      slot.fill.material = m[1];
      slot.group.position.set(c.x, c.topY + c.lift + 0.03, c.z);
      slot.group.visible = true;
      this.hlItems.push({ hex: h.at, group: slot.group });
      idx++;
    }
  }

  playEvents(events: GameEvent[]): void {
    this.onWake();
    this.invalidateShadows();
    const born = this.time;
    const placedNow = events.some((e) => e.type === 'placed');
    const visuals = new Map<string, PendingVisual>();
    const get = (h: Hex): PendingVisual => {
      const k = keyOf(h.q, h.r);
      let v = visuals.get(k);
      if (!v) visuals.set(k, (v = { born, grows: [] }));
      return v;
    };
    let nDelta = 0;
    for (const ev of events) {
      switch (ev.type) {
        case 'placed':
          get(ev.at).placed = ev.kind;
          break;
        case 'grew':
          get(ev.at).grows.push({ step: ev.chainStep, to: { kind: ev.kind, level: ev.level } });
          break;
        case 'scoreDelta': {
          if (!ev.delta) break;
          const p = this.worldTop(ev.at, 1.0);
          const delay = (placedNow ? 380 : 0) + Math.min(700, nDelta * 70);
          nDelta++;
          const txt = ev.delta > 0 ? `+${+ev.delta.toFixed(1)}` : `\u2212${+Math.abs(ev.delta).toFixed(1)}`;
          this.labels.add(p, txt, ev.delta > 0 ? 'fx-plus' : 'fx-minus', born, delay, 1300, 70);
          break;
        }
        case 'flood':
          this.floodFx(ev.hits);
          break;
        case 'shrank':
          this.shrankFx(ev.at, ev.kind, ev.level);
          break;
        case 'fireStart':
        case 'fireSpread':
        case 'burnedDown':
        case 'extinguished':
          this.fireFx(ev);
          break;
        case 'landBought':
          this.revealFx(ev.at);
          break;
        case 'coins':
          if (ev.at) this.coinsFx(ev.at, ev.amount);
          break;
        case 'bridgeBuilt':
          this.bridgeFx(ev.sea);
          break;
        case 'islandConnected':
          this.connectFx(ev.islandId);
          break;
        case 'wayBuilt':
          this.linkFx(ev.at, 0xfff2c4);
          break;
        case 'linkRemoved':
          this.linkFx(ev.at, 0xd9d2c4);
          break;
        case 'maglevBuilt':
          this.maglevFx(ev.line.path);
          break;
        case 'leakWarning': {
          const p = this.worldTop(ev.at, 1.6);
          this.labels.add(p, `Leak in ${ev.turns}!`, 'fx-minus', born, 0, 2000, 40);
          for (let i = 0; i < 3; i++) this.pulses.ring({ x: p.x, y: p.y - 1.5, z: p.z, color: 0xf5c12e, t0: born + i * 0.35, dur: 0.9, s0: 0.5, s1: 1.7, opacity: 0.9 });
          break;
        }
        case 'leak':
          this.leakFx(ev.at, ev.cells);
          break;
        case 'islandRaised':
          this.raiseFx(ev.cells, ev.at);
          break;
        case 'district':
          this.districtFx(ev.id, ev.at, ev.bonus);
          break;
        case 'marvel':
          this.marvelBurst(ev.at, MARVELS[ev.id].name);
          break;
        case 'stormStrike':
          this.marvelFx.play(ev);
          for (const h of ev.hits) this.strikeFx(h.at, STRIKE_COLOR[ev.strike], h.result === 'sheltered');
          break;
        case 'stormCalmed':
          this.labels.add(new THREE.Vector3(0, 3, 0), `${STORMS[ev.id].name} is calm!<small>+${ev.bonus}</small>`, 'fx-chain', born, 700, 2600, 26, true);
          this.fireworks(5);
          break;
        case 'chain':
          this.labels.add(new THREE.Vector3(0, 2.4, 0), `Chain \u00d7${ev.length}!<small>+${ev.bonus}</small>`, 'fx-chain', born, (ev.length * 0.35 + 0.15) * 1000, 1900, 26, true);
          break;
        default:
          break;
      }
    }
    for (const [k, v] of visuals) {
      const prev = this.pending.get(k);
      if (prev) {
        v.placed ??= prev.placed;
        v.grows.unshift(...prev.grows);
      }
      this.pending.set(k, v);
    }
    this.applyPending();
  }

  /** What the ambient soundscape should match right now. */
  ambienceLook(): { night: number; season: number; rain: number } {
    return { night: this.look.night, season: this.seasonIdx, rain: this.seasonCur.rain };
  }

  setSeason(season: SeasonId): void {
    const to = SEASONS[season];
    this.seasonIdx = (['spring', 'summer', 'monsoon', 'winter'] as const).indexOf(season);
    if (to === this.seasonTo) return;
    this.invalidateShadows();
    this.seasonFrom = cloneParams(this.seasonCur);
    this.seasonTo = to;
    this.seasonT0 = this.time;
    this.seasonActive = true;
  }

  project(hex: Hex): { x: number; y: number } {
    return this.projectWorld(this.worldTop(hex, 0));
  }

  thumbnail(kind: BuildingKind, level: Level): string {
    const ck = `${kind}:${level}`;
    const hit = this.thumbCache.get(ck);
    if (hit) return hit;
    let url = '';
    try {
      url = this.renderThumb(kind, level);
    } catch {
      url = '';
    }
    if (url) this.thumbCache.set(ck, url);
    return url;
  }

  snapshot(): string {
    // Render and read back in the same call: with preserveDrawingBuffer off the buffer is only valid until the next task.
    const ring = this.hoverRing.visible;
    const ghost = this.ghostRoot.visible;
    this.hoverRing.visible = false;
    this.ghostRoot.visible = false;
    this.hlGroup.visible = false;
    const flies = this.fireflies.mesh.visible;
    const stars = this.stars.points.visible;
    const motes = this.motes.points.visible;
    this.fireflies.mesh.visible = false;
    this.stars.points.visible = false;
    this.motes.points.visible = false;
    // full daylight for the postcard: force day values, restore afterwards
    this.applyLook(SNAPSHOT_TOD);
    this.tickModels();
    this.walkers.update(0, this.time, 0);
    let url = '';
    try {
      this.renderWebGl(true);
      url = this.renderer.domElement.toDataURL('image/png');
    } finally {
      this.hoverRing.visible = ring;
      this.ghostRoot.visible = ghost;
      this.hlGroup.visible = true;
      this.fireflies.mesh.visible = flies;
      this.stars.points.visible = stars;
      this.motes.points.visible = motes;
      this.applyLook(this.curTod());
      this.tickModels();
      this.walkers.update(0, this.time, this.look.night);
      this.renderWebGl(true);
    }
    return url;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.resizeObs.disconnect();
    const el = this.container;
    el.removeEventListener('pointerdown', this.onDown);
    el.removeEventListener('pointermove', this.onMove);
    el.removeEventListener('pointerup', this.onUp);
    el.removeEventListener('pointerleave', this.onLeave);
    el.removeEventListener('wheel', this.onWake);
    el.removeEventListener('contextmenu', this.onContext);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    window.removeEventListener('focus', this.onWake);
    this.controls.removeEventListener('change', this.clampPan);
    this.controls.dispose();
    for (const e of [...this.entries.values()]) this.removeEntry(e);
    this.flushLeaving(false);
    this.cellFx.dispose();
    this.pulses.dispose();
    this.marvelFx.dispose();
    this.coins.dispose();
    this.terrain?.dispose();
    this.sea?.dispose();
    this.clouds.dispose();
    this.stars.dispose();
    this.seaLife.dispose();
    this.motes.dispose();
    this.rain.dispose();
    this.dust.dispose();
    this.sparks.dispose();
    this.columns.dispose();
    this.walkers.dispose();
    this.footpaths.dispose();
    this.links.dispose();
    this.transit.dispose();
    this.fleet.dispose();
    this.flags.dispose();
    this.battle.dispose();
    this.fireflies.dispose();
    this.labels.dispose();
    this.postFx.apply(this.renderer, { bloom: false, ssao: false, tiltShift: false, grade: false });
    this.postFx.dispose();
    this.fsr.dispose();
    this.reflection.dispose();
    this.skyEnv?.dispose();
    this.skyEnv = null;
    this.buildingBatch.dispose();
    for (const m of this.ghostCache.values()) m.dispose();
    this.ghostCache.clear();
    this.ringGeo.dispose();
    this.outlineGeo.dispose();
    this.fillGeo.dispose();
    this.hoverMat.dispose();
    this.pickProxyGeo.dispose();
    this.pickProxyMat.dispose();
    for (const m of Object.values(this.hlMats).flat()) m.dispose();
    this.puffGeom.dispose();
    this.mats.dispose();
    if (this.thumbRenderer) {
      this.thumbRenderer.dispose();
      this.thumbRenderer.forceContextLoss();
      this.thumbRenderer = null;
      this.thumbSky = null;
    }
    this.renderer.dispose();
    el.remove();
  }

  // ---------------------------------------------------------------- build

  private installSea(field: ReturnType<typeof buildLandField>): void {
    if (this.sea) {
      this.scene.remove(this.sea.mesh);
      this.sea.dispose();
    }
    const cfg = detailConfig(this.graphics);
    this.sea = createSea(field, cfg.seaSegs, this.graphics.ambientFx);
    this.scene.add(this.sea.mesh);
    this.sea.setColors(this.look.seaDeep, this.look.seaShallow, this.look.foam);
    this.sea.setSun(this.look.lightPos, this.look.lightColor, this.look.fog, this.camera.position);
    this.motes.setLand(field);
    this.applyViewRange();
  }

  private rebuildTerrain(state: GameState, sig: string): void {
    for (const e of [...this.entries.values()]) this.removeEntry(e);
    this.flushLeaving(false);
    this.pending.clear();
    this.marvelFx.clear();
    this.glide = null;
    this.walkers.clear();
    this.walkSig = '';
    this.setHighlights([]);
    if (this.terrain) {
      this.islandRoot.remove(this.terrain.group);
      this.terrain.dispose();
    }
    this.lifting.clear();
    this.hoverKey = null;
    this.hoverRing.visible = false;
    if (state.seed !== this.seed || !this.terrainSig) this.footpaths.clear();
    this.terrainSig = sig;
    this.seed = state.seed;
    this.terrain = buildTerrain(state, this.mats, this.graphics);
    this.islandRoot.add(this.terrain.group);
    this.terrain.decor.setFlowerAmount(this.seasonCur.flowers);
    this.cellFx.setCells(this.terrain.list);
    this.installSea(this.terrain.land);
    this.fitView(this.terrain.list);
    this.links.reset();
    this.transit.reset();
    this.bare.clear();
    this.introT0 = this.time;
    this.rebuildPick();
  }

  /** Scale camera range, fog, shadow box and pan limit to the map's real extent (radius-5 maps stay at 1). */
  private fitView(list: CellInfo[]): void {
    let far = 0;
    for (const c of list) far = Math.max(far, Math.hypot(c.x, c.z));
    this.seaLife.setReach(far);
    this.reach = far;
    const scale = Math.max(1, far / CLASSIC_REACH);
    if (scale === this.viewScale) {
      this.applyViewRange();
      return;
    }
    this.viewScale = scale;
    this.applyViewRange();
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -13 * scale;
    sc.right = sc.top = 13 * scale;
    sc.far = 50 + 14 * (scale - 1);
    sc.updateProjectionMatrix();
    this.fitCamera();
  }

  private rebuildPick(): void {
    const list: THREE.Object3D[] = this.terrain ? [...this.terrain.pickables] : [];
    for (const e of this.entries.values()) list.push(e.pickMesh);
    this.pickList = list;
  }

  private entryMatrix(e: Pick<Entry, 'root' | 'inner'>): THREE.Matrix4 {
    e.root.updateMatrix();
    e.inner.updateMatrix();
    return this.tmpMat.multiplyMatrices(e.root.matrix, e.inner.matrix);
  }

  private createEntry(key: string, want: Shown): void {
    const cell = this.terrain!.byKey.get(key);
    if (!cell) return;
    const root = new THREE.Group();
    const inner = new THREE.Group();
    // the Megacity is built to fill its island exactly, its docks facing the six neighbours
    const mega = want.kind === 'megacity';
    const scale = mega ? 1 : BUILD_SCALE;
    inner.rotation.y = mega ? 0 : (hash(this.seed, cell.q, cell.r, 77) - 0.5) * 0.7;
    inner.scale.setScalar(scale);
    const pickMesh = new THREE.Mesh(this.pickProxyGeo, this.pickProxyMat);
    pickMesh.userData.key = key;
    if (mega) pickMesh.scale.set(3.6, 4, 3.6);
    root.add(inner, pickMesh);
    const y = cell.topY + cell.lift;
    root.position.set(cell.x, y, cell.z);
    this.buildingsRoot.add(root);
    this.terrain!.decor.setHidden(key, true);
    const mn = modelName(want.kind, want.level);
    const winDelay = hash(this.seed, cell.q, cell.r, 5);
    const powered = !this.lastState || !isFuture(want.kind) || isPowered(this.lastState, cell);
    this.buildingBatch.add(key, mn, this.entryMatrix({ root, inner }), winDelay, powered);
    this.invalidateShadows();
    this.entries.set(key, {
      key,
      cell,
      root,
      inner,
      pickMesh,
      modelName: mn,
      winDelay,
      powered,
      scale,
      shown: want,
      want,
      wantSince: this.time,
      grows: [],
      anim: null,
      matrixDirty: false,
      lastY: y,
    });
  }

  private removeEntry(e: Entry): void {
    this.buildingsRoot.remove(e.root);
    this.buildingBatch.remove(e.key);
    this.entries.delete(e.key);
    this.terrain?.decor.setHidden(e.key, false);
    this.invalidateShadows();
    this.rebuildPickSoon = true;
  }
  private rebuildPickSoon = false;

  private swapModel(e: Entry, s: Shown): void {
    e.shown = s;
    e.modelName = modelName(s.kind, s.level);
    e.powered = !this.lastState || !isFuture(s.kind) || isPowered(this.lastState, e.cell);
    this.buildingBatch.add(e.key, e.modelName, this.entryMatrix(e), e.winDelay, e.powered);
    this.invalidateShadows();
    this.rebuildPick();
  }

  private applyPending(): void {
    for (const [k, v] of this.pending) {
      const e = this.entries.get(k);
      if (!e) {
        if (this.time - v.born > 2) this.pending.delete(k);
        continue;
      }
      this.pending.delete(k);
      let start: Shown | null = null;
      if (v.grows.length) {
        const first = v.grows[0].to;
        start = v.placed ? { kind: v.placed, level: 1 } : { kind: first.kind, level: Math.max(1, first.level - 1) as Level };
      } else if (v.placed) {
        start = { kind: v.placed, level: e.want.level };
      }
      if (start && (start.kind !== e.shown.kind || start.level !== e.shown.level)) this.swapModel(e, start);
      if (v.placed) e.anim = { type: 'drop', t0: v.born };
      if (v.placed) this.timers.push({ at: v.born + DROP_DUR * 0.55, fn: () => this.puffDust(e.cell) });
      for (const g of v.grows) e.grows.push({ at: v.born + g.step * 0.35, to: g.to });
      e.grows.sort((a, b) => a.at - b.at);
    }
  }

  // ---------------------------------------------------------------- cell states

  /** Diff locked / polluted / floodWarning per cell and set targets; amounts animate in updateCells. */
  private syncCells(state: GameState, instant: boolean): void {
    const t = this.terrain!;
    let dirty = false;
    // Islands not yet connected to home look like locked land (mist, grey, low); when one connects it clears from its bridge end.
    const connected = state.connectedIslands ?? [0];
    const iso = new Set<number>();
    for (const k in state.cells) {
      const id = state.cells[k].islandId ?? 0;
      if (id !== 0 && !connected.includes(id)) iso.add(id);
    }
    const freed = new Set<number>();
    for (const id of this.isoPrev) if (!iso.has(id)) freed.add(id);
    this.isoPrev = iso;
    for (const k in state.cells) {
      const sc = state.cells[k];
      const c = t.byKey.get(k);
      if (!c) continue;
      const lock = sc.locked || iso.has(sc.islandId ?? 0);
      if (lock !== c.locked) {
        c.locked = lock;
        t.decor.setLocked(k, lock);
        if (instant) {
          c.lockAmt = lock ? 1 : 0;
          c.sink = lock ? -c.sinkMax : 0;
          c.reveal = -1;
          t.writeColor(c);
          t.writeTop(c);
          dirty = true;
        } else if (!lock) {
          if (c.reveal < 0) c.reveal = this.time + (freed.has(sc.islandId ?? 0) ? this.islandDelay(state, sc) : 0);
        } else c.reveal = -1;
      }
      if (sc.polluted !== c.polluted) {
        c.polluted = sc.polluted;
        if (instant) {
          c.polAmt = sc.polluted ? 1 : 0;
          t.writeColor(c);
          dirty = true;
        }
      }
      if (sc.floodWarning !== c.flood) {
        c.flood = sc.floodWarning;
        if (instant) c.floodAmt = sc.floodWarning ? 1 : 0;
      }
    }
    t.decor.commit();
    if (dirty) t.flushTops();
  }

  /** Delay (s) before a cell of a freshly connected island clears: ripples outward from the bridge end (or harbor). */
  private islandDelay(state: GameState, sc: Cell): number {
    const id = sc.islandId ?? 0;
    let entry: Hex | null = null;
    for (const b of state.bridges ?? []) {
      for (const h of [b.from, b.to]) if ((state.cells[keyOf(h.q, h.r)]?.islandId ?? 0) === id) entry = h;
    }
    if (!entry) {
      for (const m of state.maglevs ?? []) {
        for (const h of [m.from, m.to]) if ((state.cells[keyOf(h.q, h.r)]?.islandId ?? 0) === id) entry = h;
      }
    }
    if (!entry) {
      for (const k in state.cells) {
        const c = state.cells[k];
        if ((c.islandId ?? 0) === id && c.building?.kind === 'harbor') entry = c;
      }
    }
    if (!entry) return 0;
    const d = Math.max(Math.abs(sc.q - entry.q), Math.abs(sc.r - entry.r), Math.abs(sc.q + sc.r - entry.q - entry.r));
    return Math.min(1.1, d * 0.07);
  }

  /** Bridges, ship routes, roads, rails and maglevs follow the state. */
  private syncLinks(state: GameState, instant: boolean): void {
    const t = this.terrain;
    if (!t) return;
    this.links.setBridges(state.bridges ?? [], (k) => t.byKey.get(k)?.topY, (br) => bridgeLook(state, br), instant, this.time);
    this.links.setShips(shipRoutes(state), state.cells);
    this.syncTransit(state);
  }

  private syncTransit(state: GameState): void {
    const t = this.terrain!;
    const roads: Cell[] = [];
    const rails: Cell[] = [];
    const tainted: Cell[] = [];
    for (const k in state.cells) {
      const c = state.cells[k];
      if (c.way === 'road') roads.push(c);
      else if (c.way === 'rail') rails.push(c);
      if (c.tainted !== undefined && c.tainted > state.turn) tainted.push(c);
    }
    const maglevs = state.maglevs ?? [];
    const nets = maglevs.length ? powerNets(state) : [];
    this.transit.sync({
      roads,
      rails,
      tainted,
      // nothing drives onto a bridge that is still going up
      bridges: (state.bridges ?? []).filter((br) => !this.links.isBuilding(br)).map((br) => ({ from: br.from, to: br.to, type: bridgeLook(state, br) })),
      maglevs: maglevs.map((m) => {
        const island = state.cells[keyOf(m.from.q, m.from.r)]?.islandId ?? 0;
        return { id: m.id, from: m.from, to: m.to, path: m.path, powered: !nets.some((n) => n.short && n.islands.includes(island)) };
      }),
      building: (k) => state.cells[k]?.building?.kind,
      cell: (k) => t.byKey.get(k),
    });
  }

  /** No flowers on roads, rails, fenced-off ground or under the parts of a Megacity. */
  private syncGround(state: GameState): void {
    const decor = this.terrain!.decor;
    const bare = new Set<string>();
    for (const k in state.cells) {
      const c = state.cells[k];
      if (c.way || c.annex || (c.tainted !== undefined && c.tainted > state.turn)) bare.add(k);
    }
    for (const k of this.bare) if (!bare.has(k) && !state.cells[k]?.building && !state.cells[k]?.marvel) decor.setHidden(k, false);
    for (const k of bare) decor.setHidden(k, true);
    this.bare = bare;
  }

  /** Windows of the new kinds go dark on a power net that is short, and a Maglev Hub turns to face its line. */
  private syncBuildings(state: GameState): void {
    for (const e of this.entries.values()) {
      const powered = !isFuture(e.want.kind) || isPowered(state, e.cell);
      if (powered !== e.powered) {
        e.powered = powered;
        this.buildingBatch.setPowered(e.key, powered);
      }
      if (e.want.kind === 'maglevhub') {
        const nextRot = -lineHeading(state.maglevs ?? [], e.key);
        if (nextRot !== e.inner.rotation.y) {
          e.inner.rotation.y = nextRot;
          e.matrixDirty = true;
        }
      }
    }
  }

  private updateCells(dt: number, time: number): void {
    const t = this.terrain;
    if (!t) return;
    const k5 = Math.min(1, dt * 5);
    const k3 = Math.min(1, dt * 3);
    let dirty = false;
    for (const c of t.list) {
      let colors = false;
      let top = false;
      if (c.reveal >= 0) {
        const u = Math.max(0, (time - c.reveal) / REVEAL_DUR);
        if (u >= 1) {
          c.reveal = -1;
          c.lockAmt = 0;
          c.sink = 0;
        } else {
          c.lockAmt = 1 - easeOutCubic(clamp(u * 1.2));
          c.sink = -c.sinkMax * (1 - easeOutCubic(u)) + (c.sinkMax ? 0.15 * Math.sin(Math.PI * u) * (1 - u) : 0);
        }
        colors = top = true;
      } else {
        const la = c.locked ? 1 : 0;
        const sk = c.locked ? -c.sinkMax : 0;
        if (c.lockAmt !== la) {
          c.lockAmt = Math.abs(la - c.lockAmt) < 0.004 ? la : c.lockAmt + (la - c.lockAmt) * k5;
          colors = true;
        }
        if (c.sink !== sk) {
          c.sink = Math.abs(sk - c.sink) < 0.002 ? sk : c.sink + (sk - c.sink) * k5;
          top = true;
        }
      }
      const pa = c.polluted ? 1 : 0;
      if (c.polAmt !== pa) {
        c.polAmt = Math.abs(pa - c.polAmt) < 0.004 ? pa : c.polAmt + (pa - c.polAmt) * k3;
        colors = true;
      }
      const fa = c.flood ? 1 : 0;
      if (c.floodAmt !== fa) c.floodAmt = Math.abs(fa - c.floodAmt) < 0.004 ? fa : c.floodAmt + (fa - c.floodAmt) * k5;
      if (colors) t.writeColor(c);
      if (top) t.writeTop(c);
      if (colors || top) dirty = true;
    }
    if (dirty) t.flushTops();
  }

  private finishRemove(e: Entry, unhide: boolean): void {
    this.buildingsRoot.remove(e.root);
    this.buildingBatch.remove(e.key);
    if (unhide && !this.entries.has(e.key)) this.terrain?.decor.setHidden(e.key, false);
    this.invalidateShadows();
    this.rebuildPickSoon = true;
  }

  private finishSinking(s: Sinking, unhide: boolean): void {
    s.mats.forEach((m) => m.dispose());
    this.buildingsRoot.remove(s.root);
    s.model.dispose();
    if (unhide && !this.entries.has(s.key)) this.terrain?.decor.setHidden(s.key, false);
    this.invalidateShadows();
    this.rebuildPickSoon = true;
  }

  private flushLeaving(unhide: boolean): void {
    for (const e of this.limbo) this.finishRemove(e, unhide);
    for (const s of this.sinking) this.finishSinking(s, unhide);
    this.limbo.length = 0;
    this.sinking.length = 0;
  }

  /** Buildings that left the state: sink and fade if a flood washed them away, otherwise vanish. */
  private updateLeaving(time: number): void {
    if (this.limbo.length) {
      for (const e of this.limbo) {
        const w = this.washedKeys.get(e.key);
        if (w === undefined || time - w > 1.5) {
          this.finishRemove(e, true);
          continue;
        }
        this.buildingBatch.remove(e.key);
        const model = createBuilding(e.shown.kind, e.shown.level, { ...this.buildCtx, winDelay: e.winDelay });
        model.setPowered(e.powered);
        e.inner.add(model.group);
        const mats: THREE.Material[] = [];
        for (const m of model.meshes) {
          const mm = (m.material as THREE.Material).clone();
          mm.transparent = true;
          m.material = mm;
          mats.push(mm);
        }
        e.anim = null;
        this.invalidateShadows();
        this.sinking.push({ key: e.key, cell: e.cell, root: e.root, inner: e.inner, scale: e.scale, model, t0: time, mats });
      }
      this.limbo.length = 0;
    }
    if (this.washedKeys.size) {
      for (const [k, v] of this.washedKeys) if (time - v > 1.5) this.washedKeys.delete(k);
    }
    for (let i = this.sinking.length - 1; i >= 0; i--) {
      const s = this.sinking[i];
      const u = (time - s.t0) / SINK_DUR;
      if (u >= 1) {
        this.finishSinking(s, true);
        this.sinking.splice(i, 1);
        continue;
      }
      s.root.position.y = s.cell.topY + s.cell.lift - 0.9 * u * u;
      s.inner.rotation.z = Math.sin(u * 14) * 0.06 * (1 - u);
      s.inner.scale.setScalar(s.scale * (1 - 0.2 * u));
      const o = 1 - smoothstep(0.25, 1, u);
      for (const m of s.mats) m.opacity = o;
    }
  }

  // ---------------------------------------------------------------- effects

  private worldTop(h: Hex, up: number): THREE.Vector3 {
    const { x, z } = hexToWorld(h.q, h.r);
    const c = this.terrain?.byKey.get(keyOf(h.q, h.r));
    return new THREE.Vector3(x, (c ? c.topY : 0.3) + up, z);
  }

  /** Back to the starting view, centred on the map. `half` = [width, depth] in world units that must fit from the centre out. */
  recenter(half?: [number, number], nudge = 0.09): void {
    this.invalidateShadows();
    this.glide = null;
    this.nudge = nudge;
    this.shift = 0;
    this.offsetView();
    this.controls.target.set(0, 0.3, 0);
    this.fitCamera();
    if (!half) return;
    const t = Math.tan((this.camera.fov * Math.PI) / 360);
    const dist = Math.max(half[0] / (t * (this.width / this.height)), half[1] / t);
    const from = this.tmpOffset.subVectors(this.camera.position, this.controls.target).normalize();
    this.camera.position.copy(this.controls.target).addScaledVector(from, Math.min(dist, this.controls.maxDistance));
    this.controls.update();
  }

  /** Starting view that shows all the land inside the free part of the screen (`inset`: pixels covered by panels on each side). */
  frameLand(inset: { top: number; right: number; bottom: number; left: number }): void {
    const list = this.terrain?.list;
    if (!list?.length) return;
    this.invalidateShadows();
    this.glide = null;
    const w = this.width - inset.left - inset.right;
    const h = this.height - inset.top - inset.bottom;
    this.shift = (inset.left - inset.right) / 2 / this.width;
    this.nudge = (inset.bottom - inset.top) / 2 / this.height;
    this.offsetView();
    const min = 13;
    const max = this.controls.maxDistance;
    const v = new THREE.Vector3();
    const place = (az: number, dist: number, x: number, z: number): void => {
      this.controls.target.set(x, 0.3, z);
      this.camera.position.set(x + dist * Math.sin(VIEW_POLAR) * Math.sin(az), 0.3 + dist * Math.cos(VIEW_POLAR), z + dist * Math.sin(VIEW_POLAR) * Math.cos(az));
      this.camera.lookAt(this.controls.target);
      this.camera.updateMatrixWorld();
    };
    const solve = (az: number, cells = list): { az: number; dist: number; x: number; z: number } => {
      let dist = 24 * this.viewScale;
      let x = 0;
      let z = 0;
      // Each pass measures the land on screen, then moves and zooms to fit; four passes are enough.
      for (let i = 0; i < 5; i++) {
        place(az, dist, x, z);
        let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
        for (const c of cells) {
          for (const [dx, dy, dz] of [[-1, 0, 0], [1, 0, 0], [0, 0, -1], [0, 0, 1], [0, 0.9, 0]]) {
            v.set(c.x + dx, c.topY + dy, c.z + dz).project(this.camera);
            x0 = Math.min(x0, v.x);
            x1 = Math.max(x1, v.x);
            y0 = Math.min(y0, v.y);
            y1 = Math.max(y1, v.y);
          }
        }
        const scale = Math.max(((x1 - x0) / 2) * (this.width / w), ((y1 - y0) / 2) * (this.height / h));
        // Screen centre of the land, as a step on the ground from the centre of the free area.
        const half = dist * Math.tan((this.camera.fov * Math.PI) / 360);
        const right = ((x0 + x1) / 2 - 2 * this.shift) * half * this.camera.aspect;
        const back = (-((y0 + y1) / 2 - 2 * this.nudge) * half) / Math.cos(VIEW_POLAR);
        x += right * Math.cos(az) + back * Math.sin(az);
        z += -right * Math.sin(az) + back * Math.cos(az);
        dist = clamp(dist * scale, min, max);
      }
      return { az, dist, x, z };
    };
    let best = solve(VIEW_AZIMUTH);
    // A tall screen may turn the view when that shows the land clearly bigger.
    if (this.height > this.width) {
      for (const turn of [-1, 1, -2, 2, 3]) {
        const o = solve(VIEW_AZIMUTH + (turn * Math.PI) / 6);
        if (o.dist < best.dist * 0.88) best = o;
      }
    }
    place(best.az, best.dist, best.x, best.z);
    this.controls.update();
    // Hexes too small to tap: after a look at the whole map, glide down to the land that is already open.
    const hexPx = (Math.sqrt(3) * this.height) / (2 * best.dist * Math.tan((this.camera.fov * Math.PI) / 360));
    const open = list.filter((c) => !c.locked);
    if (hexPx > 40 || !open.length || open.length === list.length) return;
    const home = solve(best.az, open);
    place(best.az, best.dist, best.x, best.z);
    this.controls.update();
    const from = this.camera.position.clone();
    this.timers.push({
      at: this.time + 1.6,
      fn: () => {
        if (this.camera.position.distanceTo(from) > 0.05) return; // the player has moved the view already
        this.glide = new THREE.Vector3(home.x, 0.3, home.z);
        this.glideDist = Math.max(home.dist, best.dist * 0.55);
      },
    });
  }

  /** A beam of light on a hex (a hint, an islet just reached). */
  beacon(hex: Hex): void {
    const p = this.worldTop(hex, 0);
    this.columns.add(p.x, p.y, p.z, this.time);
    this.pulses.ring({ x: p.x, y: p.y + 0.06, z: p.z, color: 0xffd35a, t0: this.time, dur: 1.1, s0: 0.5, s1: 1.4, opacity: 1 });
  }

  /** Smoothly centres the view on a hex (null keeps the current view), from `dist` away if given. */
  glideTo(hex: Hex | null, dist = 0): void {
    this.glide = hex ? this.worldTop(hex, 0) : null;
    this.glideDist = dist;
  }

  private districtFx(id: string, at: Hex[], bonus: number): void {
    const mid = new THREE.Vector3();
    at.forEach((h, i) => {
      const p = this.worldTop(h, 0);
      mid.add(p);
      this.pulses.ring({ x: p.x, y: p.y + 0.06, z: p.z, color: 0xffd35a, t0: this.time + 0.45 + i * 0.12, dur: 1.2, s0: 0.95, s1: 1.02, opacity: 1 });
      this.pulses.ring({ x: p.x, y: p.y + 0.08, z: p.z, color: 0xfff0b8, t0: this.time + 0.6 + i * 0.12, dur: 1.2, s0: 0.9, s1: 0.9, opacity: 0.8, rise: 0.8 });
    });
    mid.multiplyScalar(1 / at.length);
    this.labels.add(mid.clone().setY(mid.y + 1.5), `${DISTRICTS.find((d) => d.id === id)?.name ?? ''}<small>+${bonus}</small>`, 'fx-chain fx-district', this.time, 550, 2300, 30, true);
    this.timers.push({ at: this.time + 0.6, fn: () => this.burst(mid.x, mid.y + 0.9, mid.z, [0xffd86b, 0xfff3c4], 26, 1.5) });
  }

  private marvelBurst(at: Hex, name: string): void {
    const p = this.worldTop(at, 0.4);
    this.labels.add(p.clone().setY(p.y + 0.9), name, 'fx-plus', this.time, 420, 1700, 60);
    this.timers.push({ at: this.time + 0.35, fn: () => this.burst(p.x, p.y, p.z, [0x9ff5e2, 0xffe7a0], 22, 1.6) });
  }

  private strikeFx(at: Hex, color: number, sheltered: boolean): void {
    const p = this.worldTop(at, 0);
    if (sheltered) {
      this.pulses.dome({ x: p.x, y: p.y, z: p.z, color: 0xffc94d, t0: this.time, dur: 1.2, s0: 0.65, s1: 1.1, opacity: 0.4 });
      this.labels.add(p.clone().setY(p.y + 0.9), 'Sheltered', 'fx-plus', this.time, 150, 1300, 50);
      return;
    }
    this.pulses.ring({ x: p.x, y: p.y + 0.06, z: p.z, color, t0: this.time, dur: 0.7, s0: 0.4, s1: 1.5, opacity: 1 });
    this.burst(p.x, p.y + 0.2, p.z, [color, 0xffffff], 20, 1.8);
    const c = this.terrain?.byKey.get(keyOf(at.q, at.r));
    if (c) this.puffDust(c);
  }

  private burst(x: number, y: number, z: number, colors: number[], n: number, speed: number): void {
    const cols = colors.map((c) => new THREE.Color(c));
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const up = Math.random() * 2 - 0.5;
      const sp = speed * (0.6 + Math.random() * 0.6);
      this.sparks.emit({ x, y, z, vx: Math.cos(a) * sp, vy: up * sp, vz: Math.sin(a) * sp, life: 0.8 + Math.random() * 0.6, s0: 0.17, s1: 0.02, color: cols[i % cols.length], alpha: 1, gravity: 1.6, drag: 0.9 });
    }
  }

  /** A few rockets over the town, for wins and calmed storms. */
  fireworks(count = 7): void {
    const palette = [[0xffd86b, 0xfff3c4], [0xff8f6b, 0xffd2b0], [0x7fe8d8, 0xd8fff6], [0xc7a0ff, 0xf0e0ff], [0x8fd0ff, 0xe0f4ff]];
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 1.5 + Math.random() * 4.5;
      this.timers.push({ at: this.time + 0.3 + i * 0.38, fn: () => this.burst(Math.cos(a) * r, 3.2 + Math.random() * 1.8, Math.sin(a) * r, palette[i % palette.length], 42, 2.6) });
    }
  }

  private puffDust(c: CellInfo): void {
    const col = new THREE.Color(0xeadfc8);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + Math.random() * 0.5;
      const sp = 0.5 + Math.random() * 0.7;
      this.dust.emit({ x: c.x + Math.cos(a) * 0.45, y: c.topY + 0.06, z: c.z + Math.sin(a) * 0.45, vx: Math.cos(a) * sp, vy: 0.25 + Math.random() * 0.3, vz: Math.sin(a) * sp, life: 0.6 + Math.random() * 0.4, s0: 0.22, s1: 0.6, color: col, alpha: 0.6, drag: 3 });
    }
  }

  private growFx(c: CellInfo): void {
    const gold = new THREE.Color(0xffd86b);
    const white = new THREE.Color(0xfff3c4);
    for (let i = 0; i < 24; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 0.3 + Math.random() * 0.9;
      this.sparks.emit({
        x: c.x + Math.cos(a) * 0.3,
        y: c.topY + 0.2 + Math.random() * 0.4,
        z: c.z + Math.sin(a) * 0.3,
        vx: Math.cos(a) * sp,
        vy: 1.0 + Math.random() * 1.8,
        vz: Math.sin(a) * sp,
        life: 0.9 + Math.random() * 0.7,
        s0: 0.16,
        s1: 0.02,
        color: i % 3 ? gold : white,
        alpha: 0.95,
        gravity: 1.2,
        drag: 0.6,
      });
    }
    this.sparks.emit({ x: c.x, y: c.topY + 0.5, z: c.z, vx: 0, vy: 0, vz: 0, life: 0.45, s0: 0.8, s1: 2.0, color: white, alpha: 0.5 });
    this.columns.add(c.x, c.topY, c.z, this.time);
  }

  private floodFx(hits: { at: Hex; washedAway: boolean; protected: boolean }[]): void {
    const now = this.time;
    const water = new THREE.Color(0xa6e4ff);
    const foam = new THREE.Color(0xeaf8ff);
    hits.forEach((h, i) => {
      const c = this.terrain?.byKey.get(keyOf(h.at.q, h.at.r));
      if (!c) return;
      const d = Math.min(0.5, i * 0.06);
      if (h.protected) {
        this.pulses.ring({ x: c.x, y: c.topY + 0.08, z: c.z, color: 0xffd35a, t0: now + d, dur: 1.1, s0: 0.75, s1: 1.25, opacity: 0.95 });
        this.pulses.ring({ x: c.x, y: c.topY + 0.1, z: c.z, color: 0xffe9a0, t0: now + d + 0.15, dur: 1.0, s0: 0.95, s1: 0.95, opacity: 0.7, rise: 0.7 });
        this.pulses.dome({ x: c.x, y: c.topY, z: c.z, color: 0xffc94d, t0: now + d, dur: 1.2, s0: 0.65, s1: 1.1, opacity: 0.32 });
        this.timers.push({
          at: now + d,
          fn: () => {
            const gold = new THREE.Color(0xffe08a);
            for (let k = 0; k < 14; k++) {
              const a = (k / 14) * Math.PI * 2;
              this.sparks.emit({ x: c.x + Math.cos(a) * 0.8, y: c.topY + 0.1, z: c.z + Math.sin(a) * 0.8, vx: 0, vy: 0.9 + Math.random() * 0.6, vz: 0, life: 0.8, s0: 0.12, s1: 0.02, color: gold, alpha: 0.9, drag: 1 });
            }
          },
        });
        return;
      }
      this.pulses.ring({ x: c.x, y: c.topY + 0.05, z: c.z, color: 0x4fb4ff, t0: now + d, dur: 0.9, s0: 0.45, s1: 1.35, opacity: 0.9 });
      this.pulses.ring({ x: c.x, y: c.topY + 0.07, z: c.z, color: 0x9fdcff, t0: now + d + 0.2, dur: 0.9, s0: 0.35, s1: 1.2, opacity: 0.7 });
      if (h.washedAway) this.washedKeys.set(c.key, now);
      this.timers.push({
        at: now + d + 0.05,
        fn: () => {
          for (let k = 0; k < 16; k++) {
            const a = Math.random() * Math.PI * 2;
            const sp = 0.4 + Math.random() * 0.9;
            this.sparks.emit({ x: c.x + Math.cos(a) * 0.5, y: c.topY + 0.1, z: c.z + Math.sin(a) * 0.5, vx: Math.cos(a) * sp, vy: 1.5 + Math.random() * 1.6, vz: Math.sin(a) * sp, life: 0.7 + Math.random() * 0.4, s0: 0.13, s1: 0.04, color: water, alpha: 0.9, gravity: 5, drag: 0.4 });
          }
          for (let k = 0; k < 7; k++) {
            const a = Math.random() * Math.PI * 2;
            this.dust.emit({ x: c.x + Math.cos(a) * 0.55, y: c.topY + 0.08, z: c.z + Math.sin(a) * 0.55, vx: Math.cos(a) * 0.5, vy: 0.4 + Math.random() * 0.4, vz: Math.sin(a) * 0.5, life: 0.7 + Math.random() * 0.3, s0: 0.2, s1: 0.55, color: foam, alpha: 0.55, drag: 2 });
          }
        },
      });
    });
  }

  private shrankFx(at: Hex, kind: BuildingKind, level: Level): void {
    const c = this.terrain?.byKey.get(keyOf(at.q, at.r));
    const e = this.entries.get(keyOf(at.q, at.r));
    if (!c) return;
    if (e) {
      if (e.shown.kind !== kind || e.shown.level !== level) this.swapModel(e, { kind, level });
      e.grows.length = 0;
      e.want = { kind, level };
      e.wantSince = this.time;
      e.anim = { type: 'pop', t0: this.time };
    }
    const grey = new THREE.Color(0x8e8e96);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + Math.random() * 0.5;
      const sp = 0.3 + Math.random() * 0.5;
      this.dust.emit({ x: c.x + Math.cos(a) * 0.3, y: c.topY + 0.2 + Math.random() * 0.3, z: c.z + Math.sin(a) * 0.3, vx: Math.cos(a) * sp, vy: 0.5 + Math.random() * 0.5, vz: Math.sin(a) * sp, life: 0.8 + Math.random() * 0.4, s0: 0.25, s1: 0.7, color: grey, alpha: 0.7, drag: 2 });
    }
  }

  /** One-shot fire moments (the looping flames, smoke and embers live in CellFx). */
  private fireFx(ev: Extract<GameEvent, { type: 'fireStart' | 'fireSpread' | 'burnedDown' | 'extinguished' }>): void {
    const where = ev.type === 'fireSpread' ? ev.to : ev.at;
    const c = this.terrain?.byKey.get(keyOf(where.q, where.r));
    if (!c) return;
    const now = this.time;
    const ember = new THREE.Color(1.0, 0.5, 0.12);
    const gold = new THREE.Color(1.0, 0.8, 0.3);
    if (ev.type === 'fireStart' || ev.type === 'fireSpread') {
      let from = c;
      let delay = 0;
      if (ev.type === 'fireSpread') {
        from = this.terrain?.byKey.get(keyOf(ev.from.q, ev.from.r)) ?? c;
        delay = 0.35;
        // Embers fly across from the old fire to the new one.
        for (let k = 0; k < 8; k++) {
          const u = 0.45 + Math.random() * 0.2;
          this.sparks.emit({ x: from.x, y: from.topY + 0.5, z: from.z, vx: (c.x - from.x) / u, vy: 1.6 + Math.random(), vz: (c.z - from.z) / u, life: u, s0: 0.1, s1: 0.03, color: k % 2 ? gold : ember, alpha: 0.95, gravity: 7, drag: 0 });
        }
      }
      this.pulses.ring({ x: c.x, y: c.topY + 0.06, z: c.z, color: 0xff7a1c, t0: now + delay, dur: 0.8, s0: 0.5, s1: 1.2, opacity: 0.9 });
      this.timers.push({
        at: now + delay,
        fn: () => {
          for (let k = 0; k < 14; k++) {
            const a = Math.random() * Math.PI * 2;
            const sp = 0.3 + Math.random() * 0.6;
            this.sparks.emit({ x: c.x + Math.cos(a) * 0.3, y: c.topY + 0.2, z: c.z + Math.sin(a) * 0.3, vx: Math.cos(a) * sp, vy: 1.2 + Math.random() * 1.6, vz: Math.sin(a) * sp, life: 0.6 + Math.random() * 0.5, s0: 0.12, s1: 0.02, color: k % 3 ? ember : gold, alpha: 0.95, gravity: 3, drag: 0.5 });
          }
        },
      });
    } else if (ev.type === 'burnedDown') {
      const soot = new THREE.Color(0x3a332e);
      for (let k = 0; k < 14; k++) {
        const a = Math.random() * Math.PI * 2;
        const sp = 0.3 + Math.random() * 0.5;
        this.dust.emit({ x: c.x + Math.cos(a) * 0.3, y: c.topY + 0.2 + Math.random() * 0.3, z: c.z + Math.sin(a) * 0.3, vx: Math.cos(a) * sp, vy: 0.6 + Math.random() * 0.6, vz: Math.sin(a) * sp, life: 0.9 + Math.random() * 0.5, s0: 0.25, s1: 0.8, color: soot, alpha: 0.75, drag: 2 });
      }
      for (let k = 0; k < 10; k++) {
        const a = Math.random() * Math.PI * 2;
        this.sparks.emit({ x: c.x, y: c.topY + 0.3, z: c.z, vx: Math.cos(a) * 0.6, vy: 1.5 + Math.random() * 1.5, vz: Math.sin(a) * 0.6, life: 0.7 + Math.random() * 0.4, s0: 0.1, s1: 0.02, color: ember, alpha: 0.9, gravity: 4, drag: 0.4 });
      }
    } else {
      // Put out: a burst of white steam and a cool ring.
      const steam = new THREE.Color(0xf2f6f8);
      this.pulses.ring({ x: c.x, y: c.topY + 0.06, z: c.z, color: 0x9fdcff, t0: now, dur: 0.8, s0: 0.4, s1: 1.2, opacity: 0.8 });
      for (let k = 0; k < 12; k++) {
        const a = Math.random() * Math.PI * 2;
        const sp = 0.2 + Math.random() * 0.4;
        this.dust.emit({ x: c.x + Math.cos(a) * 0.3, y: c.topY + 0.2, z: c.z + Math.sin(a) * 0.3, vx: Math.cos(a) * sp, vy: 0.8 + Math.random() * 0.8, vz: Math.sin(a) * sp, life: 0.9 + Math.random() * 0.5, s0: 0.2, s1: 0.7, color: steam, alpha: 0.6, drag: 1.5 });
      }
    }
  }

  /** Splash rings and spray where a new bridge crosses the water, section by section. */
  private bridgeFx(sea: Hex[]): void {
    const spray = new THREE.Color(0xe6f6ff);
    const step = Math.min(0.3, 2.6 / Math.max(1, sea.length));
    sea.forEach((h, i) => {
      const { x, z } = hexToWorld(h.q, h.r);
      const at = this.time + 0.15 + i * step;
      this.pulses.ring({ x, y: -0.15, z, color: 0xdff3ff, t0: at, dur: 1.0, s0: 0.4, s1: 1.4, opacity: 0.7 });
      this.timers.push({
        at,
        fn: () => {
          for (let k = 0; k < 8; k++) {
            const a = Math.random() * Math.PI * 2;
            const sp = 0.3 + Math.random() * 0.6;
            this.sparks.emit({ x: x + Math.cos(a) * 0.3, y: -0.1, z: z + Math.sin(a) * 0.3, vx: Math.cos(a) * sp, vy: 1.4 + Math.random() * 1.2, vz: Math.sin(a) * sp, life: 0.6 + Math.random() * 0.3, s0: 0.1, s1: 0.03, color: spray, alpha: 0.9, gravity: 5, drag: 0.4 });
          }
        },
      });
    });
  }

  /** A ring and a puff where a piece of road, rail or bridge appears or goes. */
  private linkFx(at: Hex, color: number): void {
    const c = this.terrain?.byKey.get(keyOf(at.q, at.r));
    const { x, z } = hexToWorld(at.q, at.r);
    const y = c ? c.topY : SEA_PLANE_Y + 0.1;
    this.pulses.ring({ x, y: y + 0.06, z, color, t0: this.time, dur: 0.7, s0: 0.3, s1: 1.1, opacity: 0.8 });
    if (c) this.puffDust(c);
  }

  /** Teal sparks running along a new maglev line from one end to the other. */
  private maglevFx(path: Hex[]): void {
    const teal = new THREE.Color(0x5fe0d2);
    const step = Math.min(0.12, 1.8 / path.length);
    path.forEach((h, i) => {
      const { x, z } = hexToWorld(h.q, h.r);
      const y = Math.max(SEA_PLANE_Y, this.terrain?.byKey.get(keyOf(h.q, h.r))?.topY ?? SEA_PLANE_Y) + 1.7;
      this.timers.push({
        at: this.time + i * step,
        fn: () => {
          for (let k = 0; k < 5; k++) {
            const a = Math.random() * Math.PI * 2;
            this.sparks.emit({ x, y, z, vx: Math.cos(a) * 0.5, vy: 0.3 + Math.random() * 0.6, vz: Math.sin(a) * 0.5, life: 0.8, s0: 0.14, s1: 0.02, color: teal, alpha: 0.95, gravity: 0.8, drag: 0.8 });
          }
        },
      });
    });
  }

  /** A sickly green burst from the reactor, and yellow rings on the ground that gets fenced off. */
  private leakFx(at: Hex, cells: Hex[]): void {
    const glow = new THREE.Color(0xc4f25a);
    const from = this.worldTop(at, 0.8);
    for (let k = 0; k < 40; k++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 0.3 + Math.random() * 1.1;
      this.dust.emit({ x: from.x, y: from.y, z: from.z, vx: Math.cos(a) * sp, vy: 0.4 + Math.random() * 1.2, vz: Math.sin(a) * sp, life: 1.4 + Math.random(), s0: 0.25, s1: 0.9, color: glow, alpha: 0.55, drag: 1.2 });
    }
    cells.forEach((h, i) => {
      const c = this.terrain?.byKey.get(keyOf(h.q, h.r));
      if (c) this.pulses.ring({ x: c.x, y: c.topY + 0.06, z: c.z, color: 0xf5c12e, t0: this.time + 0.2 + i * 0.05, dur: 1.2, s0: 0.3, s1: 1.1, opacity: 0.9 });
    });
    this.labels.add(this.worldTop(at, 1.8), 'Leak!', 'fx-minus', this.time, 0, 2200, 30);
  }

  /** Sparkles rippling outward across an island that just joined the home island (the tiles clear via setState). */
  private connectFx(islandId: number): void {
    const state = this.lastState;
    const t = this.terrain;
    if (!state || !t) return;
    const mint = new THREE.Color(0xd8fff0);
    let n = 0;
    for (const k in state.cells) {
      const sc = state.cells[k];
      if ((sc.islandId ?? 0) !== islandId || sc.terrain === 'water') continue;
      const c = t.byKey.get(k);
      if (!c || n++ >= 36) continue;
      this.timers.push({
        at: this.time + 0.2 + this.islandDelay(state, sc),
        fn: () => {
          for (let i = 0; i < 3; i++) {
            const a = Math.random() * Math.PI * 2;
            this.sparks.emit({ x: c.x + Math.cos(a) * 0.4, y: c.topY + 0.1, z: c.z + Math.sin(a) * 0.4, vx: 0, vy: 0.8 + Math.random() * 1.0, vz: 0, life: 0.9, s0: 0.14, s1: 0.02, color: mint, alpha: 0.9, gravity: 0.8, drag: 0.5 });
          }
        },
      });
    }
  }

  /** Highlight a candidate bridge: endpoints plus the sea hexes between, green when valid, red when not. Null clears. */
  setBridgePreview(from: Hex | null, to: Hex | null, valid: boolean): void {
    const t = this.terrain;
    this.links.setPreview(from, to, valid, (k) => {
      const c = t?.byKey.get(k);
      return c ? c.topY + c.lift : undefined;
    });
  }

  /** A new island's tiles rise out of the sea from its centre outward, with a ring and a few sparks. */
  private raiseFx(cells: Hex[], at: Hex): void {
    const t = this.terrain;
    if (!t) return;
    const mint = new THREE.Color(0xd8fff0);
    for (const h of cells) {
      const c = t.byKey.get(keyOf(h.q, h.r));
      if (!c) continue;
      const d = Math.max(Math.abs(h.q - at.q), Math.abs(h.r - at.r), Math.abs(h.q + h.r - at.q - at.r));
      const delay = d * 0.14;
      const sinkMax = c.sinkMax;
      c.sinkMax = 0.9;
      c.sink = -c.sinkMax;
      c.lockAmt = 1;
      c.reveal = this.time + delay;
      t.writeColor(c);
      t.writeTop(c);
      this.timers.push({ at: this.time + delay + REVEAL_DUR + 0.1, fn: () => { c.sinkMax = sinkMax; } });
      this.timers.push({ at: this.time + delay + REVEAL_DUR * 0.4, fn: () => this.puffDust(c) });
    }
    t.flushTops();
    const mid = t.byKey.get(keyOf(at.q, at.r));
    if (!mid) return;
    for (let i = 0; i < 3; i++) {
      this.pulses.ring({ x: mid.x, y: -0.2, z: mid.z, color: 0xcff7e4, t0: this.time + i * 0.25, dur: 1.4, s0: 1, s1: 4.5, opacity: 0.8 });
    }
    for (let i = 0; i < 18; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 0.4 + Math.random() * 1.2;
      this.sparks.emit({ x: mid.x, y: 0.2, z: mid.z, vx: Math.cos(a) * sp, vy: 1 + Math.random() * 1.5, vz: Math.sin(a) * sp, life: 1 + Math.random() * 0.6, s0: 0.14, s1: 0.02, color: mint, alpha: 0.9, gravity: 0.8, drag: 0.5 });
    }
  }

  private revealFx(at: Hex): void {
    const c = this.terrain?.byKey.get(keyOf(at.q, at.r));
    if (!c) return;
    if (c.locked && c.reveal < 0) c.reveal = this.time;
    this.timers.push({ at: this.time + REVEAL_DUR * 0.3, fn: () => this.puffDust(c) });
    const mint = new THREE.Color(0xd8fff0);
    for (let i = 0; i < 16; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 0.2 + Math.random() * 0.6;
      this.sparks.emit({ x: c.x + Math.cos(a) * 0.4, y: c.topY + 0.1, z: c.z + Math.sin(a) * 0.4, vx: Math.cos(a) * sp, vy: 0.8 + Math.random() * 1.2, vz: Math.sin(a) * sp, life: 0.9 + Math.random() * 0.5, s0: 0.14, s1: 0.02, color: mint, alpha: 0.9, gravity: 0.8, drag: 0.5 });
    }
    this.pulses.ring({ x: c.x, y: c.topY + 0.05, z: c.z, color: 0xcff7e4, t0: this.time + 0.2, dur: 0.9, s0: 0.6, s1: 1.3, opacity: 0.8 });
  }

  private coinsFx(at: Hex, amount: number): void {
    const c = this.terrain?.byKey.get(keyOf(at.q, at.r));
    if (!c) return;
    const gold = new THREE.Color(0xffd34d);
    this.coins.spawn(c.x, c.topY + 0.85, c.z, Math.max(2, Math.min(6, Math.round(amount))));
    for (let i = 0; i < 6; i++) {
      this.sparks.emit({ x: c.x, y: c.topY + 0.85, z: c.z, vx: (Math.random() - 0.5) * 0.8, vy: 0.8 + Math.random(), vz: (Math.random() - 0.5) * 0.8, life: 0.5, s0: 0.1, s1: 0.02, color: gold, alpha: 0.9, gravity: 1, drag: 0.5 });
    }
  }

  // ---------------------------------------------------------------- season

  /** Season-only parts (snow, foliage tint, flowers); lights, fog and sea come from applyLook. */
  private applySeason(p: SeasonParams): void {
    U.snow.value = p.snow;
    U.foliage.value.copy(p.foliage);
    this.terrain?.decor.setFlowerAmount(p.flowers);
    this.applyLook(this.curTod());
  }

  private curTod(): number {
    return this.todOverride ?? todAt(this.time, START_TOD);
  }

  private invalidateShadows(): void {
    this.shadowDirty = true;
  }

  /** On a big map one shadow box over everything would be blurry, so the box follows the camera and grows with its distance. */
  private aimShadows(): void {
    const at = this.controls.target;
    const half = clamp(Math.ceil((this.camera.position.distanceTo(at) * 0.62) / 4) * 4, 13, 13 * this.viewScale);
    const tx = Math.round(at.x / 2) * 2;
    const tz = Math.round(at.z / 2) * 2;
    this.sun.target.position.set(tx, 0, tz);
    // Farther back along the same ray, so a wide box still starts in front of everything.
    this.sun.position.multiplyScalar(half / 13).add(this.sun.target.position);
    const sc = this.sun.shadow.camera;
    if (tx !== this.lastShadowTx || tz !== this.lastShadowTz || sc.right !== half) {
      this.lastShadowTx = tx;
      this.lastShadowTz = tz;
      this.invalidateShadows();
    }
    if (sc.right === half) return;
    sc.left = sc.bottom = -half;
    sc.right = sc.top = half;
    sc.far = 50 * (half / 13);
    sc.updateProjectionMatrix();
  }

  /** Season palette modulated by the time of day: lights, sky, fog, sea, clouds, beam, night uniform. */
  private applyLook(tod: number): void {
    const L = this.look;
    const p = this.seasonCur;
    computeLook(L, p, tod);
    this.sun.position.copy(L.lightPos);
    this.sun.target.position.set(0, 0, 0);
    if (this.viewScale > 1.6) this.aimShadows();
    this.sun.color.copy(L.lightColor);
    this.sun.intensity = L.lightIntensity;
    // keep the penumbra a similar world size across shadow-map resolutions (soft diorama shadows)
    const sm = this.sun.shadow.mapSize.x;
    this.sun.shadow.radius = L.shadowRadius * (sm >= 4096 ? 1.9 : sm >= 2048 ? 1.25 : 1);
    this.hemi.color.copy(L.hemiSky);
    this.hemi.groundColor.copy(L.hemiGround);
    // the sky image supplies part of the ambient light; the hemisphere light carries the time-of-day colour
    const useSky = Boolean(this._native) || this.graphics.skyLight;
    if (useSky && !this.skyEnv) this.skyEnv = skyEnvironment(this.renderer);
    const envK = envIntensity(L);
    this.scene.environment = useSky ? this.skyEnv : null;
    this.scene.environmentIntensity = useSky ? envK : 0;
    const hemiShare = useSky ? HEMI_SHARE : HEMI_SHARE + (1 - HEMI_SHARE) * (envK / 0.55);
    this.hemi.intensity = L.hemiIntensity * hemiShare;
    this.fogObj.color.copy(L.fog);
    (this.scene.background as THREE.Color).copy(L.fog);
    this.renderer.toneMappingExposure = L.exposure * EXPOSURE;
    this.mats.cloud.color.copy(L.cloud);
    this.mats.cloud.emissive.setHex(0x3c4450).multiplyScalar(L.cloudGlow);
    this.sea?.setColors(L.seaDeep, L.seaShallow, L.foam);
    this.sea?.setSun(L.lightPos, L.lightColor, L.fog, this.camera.position);
    this.postFx.updateLook(L.night, L.twilight);
    U.night.value = L.night;
    const amb = this.graphics.ambientFx ? 1 : 0;
    U.wind.value = amb * (1 + clamp(p.rain) * 0.9);
    // soft-edged shade in fair weather; an overcast monsoon sky or the night has none
    U.clouds.value = amb * 0.5 * (1 - L.night) * (1 - 0.7 * clamp(p.rain));
    U.beam.value = Math.max(clamp(p.rain + p.snow * 0.9), smoothstep(0.2, 0.7, L.night));
  }

  private tickModels(): void {
    this.buildingBatch.update(this.time, this.camera, this.renderHeightPx(), !this.native);
  }

  private fsrScale(): number {
    return FSR_SCALE[this.graphics.fsr];
  }

  private renderHeightPx(): number {
    return Math.max(1, Math.round(this.renderer.domElement.height * this.fsrScale()));
  }

  private updateParticleScales(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, this.graphics.renderScale);
    const scale = this.fsrScale();
    const h = this.renderHeightPx();
    const px = h / (2 * Math.tan((this.camera.fov * Math.PI) / 360));
    this.dust.setScale(px);
    this.sparks.setScale(px);
    this.motes.setScale(px);
    this.stars.setDpr(dpr * scale);
  }

  // ---------------------------------------------------------------- residents + fireflies

  /** Re-plan walkers and firefly spots from the state (only when buildings or land changed). */
  private rebuildLife(): void {
    const t = this.terrain;
    const state = this.lastState;
    if (!t || !state) return;
    const cells: PlanCell[] = [];
    const spots: { x: number; y: number; z: number; weight: number }[] = [];
    let revealing = false;
    for (const k in state.cells) {
      const sc = state.cells[k];
      const ci = t.byKey.get(k);
      const reveal = !!ci && ci.reveal >= 0;
      if (reveal) revealing = true;
      const b = sc.building;
      cells.push({
        q: sc.q,
        r: sc.r,
        walkable: !!ci && !sc.locked && !sc.annex && !this.isoPrev.has(sc.islandId ?? 0) && !reveal && (sc.terrain === 'grass' || sc.terrain === 'sand'),
        kind: b?.kind,
        level: b?.level,
      });
      if (ci && b && (b.kind === 'garden' || b.kind === 'teahouse')) spots.push({ x: ci.x, y: ci.topY, z: ci.z, weight: b.kind === 'garden' ? b.level : 1 });
    }
    // Residents cross finished bridges between two walkable land ends.
    for (const b of state.bridges ?? []) {
      const ends = [b.from, b.to].map((h) => cells.find((c) => c.q === h.q && c.r === h.r));
      if (!ends[0]?.walkable || !ends[1]?.walkable) continue;
      const chain = [b.from, ...b.sea, b.to].map((h) => keyOf(h.q, h.r));
      b.sea.forEach((h, i) => {
        if (this.links.deckAt(chain[i + 1])) cells.push({ q: h.q, r: h.r, walkable: true, only: [chain[i], chain[i + 2]] });
      });
    }
    if (this.links.animating) revealing = true;
    const cellAt = (key: string): { x: number; y: number; z: number; building: boolean } | undefined => {
      const c = t.byKey.get(key);
      if (!c) return this.links.deckAt(key) ? { ...this.links.deckAt(key)!, building: false } : undefined;
      return { x: c.x, y: c.topY, z: c.z, building: !!this.lastState?.cells[key]?.building };
    };
    if (this.campaign) this.walkers.setPeople(this.campaign.people, cells, cellAt, this.seed, this.time);
    else this.walkers.rebuild(planWalkers(cells, this.seed, this.walkers.destinations()), cellAt, this.seed, this.time);
    this.fireflies.setSources(spots, this.seed);
    this.footpaths.setTerrain((key) => {
      const c = t.byKey.get(key);
      const sc = this.lastState?.cells[key];
      if (!c || !sc) return undefined;
      const walkable = !sc.locked && !this.isoPrev.has(sc.islandId ?? 0) && c.reveal < 0 && (sc.terrain === 'grass' || sc.terrain === 'sand');
      return { x: c.x, y: c.topY, z: c.z, walkable, building: !!sc.building };
    });
    // tiles that are still rising after a land purchase are not walkable yet: plan again once they settle
    this.walkDirtyAt = revealing ? this.time + 0.4 : 0;
  }

  // ---------------------------------------------------------------- camera / sizing

  private readonly clampPan = (): void => {
    const t = this.controls.target;
    let MAX = this.campaign ? CLASSIC_REACH * this.viewScale : Math.max(6.5 * this.viewScale * (this.wideView ? 1.8 : 1), this.reach - 6);
    // aiming a new island in Free build: the camera can go wherever one may rise
    if (this.wideView && this.lastState?.mode === 'free') MAX = Math.max(MAX, FREE_MAP_RADIUS * SQRT3);
    const r = Math.hypot(t.x, t.z);
    let dx = 0;
    let dz = 0;
    if (r > MAX) {
      dx = (t.x * MAX) / r - t.x;
      dz = (t.z * MAX) / r - t.z;
    }
    const dy = 0.3 - t.y;
    if (dx || dz || dy) {
      t.x += dx;
      t.z += dz;
      t.y += dy;
      this.camera.position.x += dx;
      this.camera.position.z += dz;
      this.camera.position.y += dy;
    }
  };

  private fitCamera(): void {
    const t = Math.tan((this.camera.fov * Math.PI) / 360);
    const aspect = this.width / this.height;
    const dist = Math.min(34 * this.viewScale, Math.max(7.8 / t, 10.5 / (t * Math.min(aspect, 2.2))) * 1.2 * this.viewScale);
    this.camera.position.set(
      this.controls.target.x + dist * Math.sin(VIEW_POLAR) * Math.sin(VIEW_AZIMUTH),
      this.controls.target.y + dist * Math.cos(VIEW_POLAR),
      this.controls.target.z + dist * Math.sin(VIEW_POLAR) * Math.cos(VIEW_AZIMUTH),
    );
    this.controls.update();
  }

  private reallocateRenderTargets(): void {
    const w = this.width;
    const h = this.height;
    if (w >= 2 && h >= 2) {
      this.renderer.setSize(w - 1, h, false);
      this.renderer.setSize(w, h, false);
    }
    this.fsr.releaseTargets();
  }

  private resize(): void {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w < 2 || h < 2) return;
    const first = this.width === 1 && this.height === 1;
    this.width = w;
    this.height = h;
    const dpr = Math.min(window.devicePixelRatio || 1, this.graphics.renderScale);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // Nudge the island up so the card hand at the bottom covers less of it.
    this.offsetView();
    this.camera.updateProjectionMatrix();
    this.updateParticleScales();
    this.applyViewRange();
    this.invalidateShadows();
    this.onWake();
    if (first) this.fitCamera();
  }

  private projectWorld(v: THREE.Vector3): { x: number; y: number } {
    this.camera.updateMatrixWorld();
    const p = v.clone().project(this.camera);
    return { x: (p.x * 0.5 + 0.5) * this.width, y: (-p.y * 0.5 + 0.5) * this.height };
  }

  // ---------------------------------------------------------------- pointer

  /** Sea-level hex under the pointer (ray against the water plane), or null when the ray misses it. */
  private pickSea(clientX: number, clientY: number): Hex | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const { origin, direction } = this.raycaster.ray;
    if (direction.y >= -1e-4) return null;
    const t = (SEA_PLANE_Y - origin.y) / direction.y;
    const x = origin.x + direction.x * t;
    const z = origin.z + direction.z * t;
    // Pointy-top pixel to axial, then cube rounding.
    const fq = ((SQRT3 / 3) * x - z / 3) / SIZE;
    const fr = ((2 / 3) * z) / SIZE;
    let q = Math.round(fq);
    let r = Math.round(fr);
    const s = Math.round(-fq - fr);
    const dq = Math.abs(q - fq);
    const dr = Math.abs(r - fr);
    const ds = Math.abs(s + fq + fr);
    if (dq > dr && dq > ds) q = -r - s;
    else if (dr > ds) r = -q - s;
    return { q, r };
  }

  setSeaPicking(on: boolean): void {
    this.seaPicking = on;
    this.wideView = on;
    this.applyViewRange();
  }

  /** Island aiming zooms out 1.8x further (camera range, fog, pan limit) so open sea is visible. */
  private applyViewRange(): void {
    // A narrow screen has to stand further back to see the same width.
    const k = this.viewScale * (this.wideView ? 1.8 : 1) * Math.max(1, (0.8 * this.height) / this.width);
    const max = 36 * k;
    this.controls.maxDistance = max;
    this.fogObj.near = 45 * k;
    this.fogObj.far = 125 * k;
    // far-out islands: push the far plane, the stars and the edge of the sea beyond what the zoom can reach
    const far = Math.max(400, max + this.reach + 150);
    const near = k > 2.5 ? 1 : 0.5;
    if (far !== this.camera.far || near !== this.camera.near) {
      this.camera.far = far;
      this.camera.near = near;
      this.camera.updateProjectionMatrix();
    }
    this.stars.points.scale.setScalar(Math.max(1, (max * 1.7) / 155));
    const wide = Math.max(1, (max + this.reach) / 230);
    this.sea?.mesh.scale.set(wide, 1, wide);
  }

  /** Candidate island footprint over the sea, green when valid, red when not. Null clears. */
  setIslandPreview(hexes: Hex[] | null, valid: boolean): void {
    const t = this.terrain;
    this.links.setPreviewHexes(hexes ?? [], valid, (k) => {
      const c = t?.byKey.get(k);
      return c ? c.topY + c.lift : undefined;
    });
  }

  /** The land hex under a point of the page, or null over the sea. */
  hexAt(clientX: number, clientY: number): Hex | null {
    const c = this.pick(clientX, clientY);
    return c && { q: c.q, r: c.r };
  }

  /** Hovers a point of the page as a mouse would (a card dragged by touch); null leaves the island. */
  aimAt(at: { x: number; y: number } | null): void {
    if (!at) return this.onLeave();
    this.pointerX = at.x;
    this.pointerY = at.y;
    this.pointerPending = true;
  }

  private pick(clientX: number, clientY: number): CellInfo | null {
    const t = this.terrain;
    if (!t) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const hits = this.raycaster.intersectObjects(this.pickList, false);
    for (const h of hits) {
      if (h.object === t.tops) {
        if (h.instanceId === undefined) continue;
        const c = t.list[h.instanceId];
        // part of a Megacity: the pointer means the city
        const annex = c && this.lastState?.cells[c.key]?.annex;
        return (annex ? t.byKey.get(annex) : c) ?? null;
      } else {
        const k = h.object.userData.key as string | undefined;
        const c = k ? t.byKey.get(k) : undefined;
        // The proxy is a coarse hex prism; only count it if the ray really touches the building, else a
        // low cottage's proxy in front would steal hovers meant for the hex behind it.
        const e = k ? this.entries.get(k) : undefined;
        if (c && (!e || this.buildingBatch.hitTest(this.raycaster, k!))) return c;
      }
    }
    return null;
  }

  private setHover(c: CellInfo | null): void {
    const key = c ? c.key : null;
    if (key === this.hoverKey) return;
    const t = this.terrain;
    if (t && this.hoverKey) {
      const o = t.byKey.get(this.hoverKey);
      if (o) {
        o.liftTarget = 0;
        this.lifting.add(o);
      }
    }
    this.hoverKey = key;
    if (c) {
      c.liftTarget = 0.07;
      this.lifting.add(c);
    }
    this.hoverRing.visible = !!c;
    const big = !!c && this.lastState?.cells[c.key]?.building?.kind === 'megacity';
    this.hoverRing.scale.set(big ? 2.9 : 1, 1, big ? 2.9 : 1);
  }

  private readonly onWake = (): void => {
    this.activeUntil = performance.now() + INPUT_WAKE_MS;
  };

  private readonly onDown = (e: PointerEvent): void => {
    this.onWake();
    this.down = { x: e.clientX, y: e.clientY, button: e.button };
    this.dragged = false;
  };

  private readonly onMove = (e: PointerEvent): void => {
    this.onWake();
    if (this.down && !this.dragged && Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y) > DRAG_PX) this.dragged = true;
    if (this.dragged) {
      this.pointerPending = false;
      if (this.hoverKey) {
        this.setHover(null);
        this.callbacks.onHover(null, { x: 0, y: 0 });
      }
      return;
    }
    if (e.pointerType === 'touch') return;
    // Coalesce high-polling mouse moves to at most one raycast per animation frame.
    this.pointerX = e.clientX;
    this.pointerY = e.clientY;
    this.pointerPending = true;
  };

  private readonly onUp = (e: PointerEvent): void => {
    this.onWake();
    const d = this.down;
    const wasDrag = this.dragged;
    this.down = null;
    this.dragged = false;
    if (!d || d.button !== 0 || wasDrag) return;
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > DRAG_PX) return;
    const c = this.pick(e.clientX, e.clientY);
    const person = this.pickPeople ? this.walkers.personAt(this.raycaster) : null;
    if (person !== null) this.callbacks.onPerson?.(person, c && { q: c.q, r: c.r });
    else if (c) this.callbacks.onClick({ q: c.q, r: c.r });
    else if (this.seaPicking) {
      const sea = this.pickSea(e.clientX, e.clientY);
      if (sea) this.callbacks.onClick(sea, true);
    }
  };

  private readonly onLeave = (e?: PointerEvent): void => {
    // A lifted finger also "leaves"; what its tap shows stays until the map moves.
    if (e?.pointerType === 'touch') return;
    this.pointerPending = false;
    this.setHover(null);
    this.callbacks.onHover(null, { x: 0, y: 0 });
  };

  private readonly onContext = (e: Event): void => e.preventDefault();

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    this.onWake();
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    this.keys.add(e.key.toLowerCase());
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    this.onWake();
    this.keys.delete(e.key.toLowerCase());
  };

  private readonly onBlur = (): void => {
    this.keys.clear();
  };

  private updateCameraKeys(dt: number): void {
    const modalOpen = !!document.querySelector('.gt-layer.show');
    const has = (k: string): boolean => !modalOpen && this.keys.has(k);
    const wantPanX = (has('d') || has('arrowright') ? 1 : 0) - (has('a') || has('arrowleft') ? 1 : 0);
    const wantPanZ = (has('s') || has('arrowdown') ? 1 : 0) - (has('w') || has('arrowup') ? 1 : 0);
    const wantRot = (has('e') ? 1 : 0) - (has('q') ? 1 : 0);
    const wantZoom = (has('-') || has('_') ? 1 : 0) - (has('=') || has('+') ? 1 : 0);
    const k = Math.min(1, dt * 12);
    this.camPanX += (wantPanX - this.camPanX) * k;
    this.camPanZ += (wantPanZ - this.camPanZ) * k;
    this.camRot += (wantRot - this.camRot) * k;
    this.camZoom += (wantZoom - this.camZoom) * k;
    if (Math.abs(this.camPanX) + Math.abs(this.camPanZ) + Math.abs(this.camRot) + Math.abs(this.camZoom) < 0.002) return;

    const target = this.controls.target;
    if (Math.abs(this.camPanX) > 0.001 || Math.abs(this.camPanZ) > 0.001) {
      this.camera.getWorldDirection(this.tmpFwd);
      this.tmpFwd.y = 0;
      if (this.tmpFwd.lengthSq() > 1e-6) this.tmpFwd.normalize();
      this.tmpRight.set(-this.tmpFwd.z, 0, this.tmpFwd.x);
      const speed = 9.5 * dt * clamp(this.camera.position.distanceTo(target) / 24, 1, 3);
      const dx = (this.tmpRight.x * this.camPanX - this.tmpFwd.x * this.camPanZ) * speed;
      const dz = (this.tmpRight.z * this.camPanX - this.tmpFwd.z * this.camPanZ) * speed;
      target.x += dx;
      target.z += dz;
      this.camera.position.x += dx;
      this.camera.position.z += dz;
      this.clampPan();
    }
    if (Math.abs(this.camRot) > 0.001) {
      const ang = this.camRot * 1.45 * dt;
      this.tmpOffset.subVectors(this.camera.position, target);
      const cs = Math.cos(ang);
      const sn = Math.sin(ang);
      const nx = this.tmpOffset.x * cs - this.tmpOffset.z * sn;
      const nz = this.tmpOffset.x * sn + this.tmpOffset.z * cs;
      this.camera.position.set(target.x + nx, this.camera.position.y, target.z + nz);
    }
    if (Math.abs(this.camZoom) > 0.001) {
      this.tmpOffset.subVectors(this.camera.position, target);
      const d = this.tmpOffset.length();
      const nextD = clamp(d * (1 + this.camZoom * 1.2 * dt), this.controls.minDistance, this.controls.maxDistance);
      if (d > 1e-4) this.camera.position.copy(target).addScaledVector(this.tmpOffset, nextD / d);
    }
  }

  // ---------------------------------------------------------------- frame

  private _native: NativeScene | null = null;

  /** Set while the native ray-traced layer draws the picture; WebGL then only updates the scene (picking still works). */
  get native(): NativeScene | null {
    return this._native;
  }

  set native(next: NativeScene | null) {
    if (this._native === next) return;
    this._native = next;
    this.syncWebGlOnly();
  }

  private renderReflection(fullW: number, fullH: number): void {
    if (!this.sea) return;
    const h = this.reflectHidden;
    h.length = 0;
    h.push(
      this.sea.mesh,
      this.walkers.group,
      this.footpaths.group,
      this.fireflies.mesh,
      this.cellFx.group,
      this.pulses.group,
      this.coins.mesh,
      this.hlGroup,
      this.ghostRoot,
      this.hoverRing,
      this.stars.points,
      this.motes.points,
      this.rain.lines,
      this.dust.points,
      this.sparks.points,
      this.columns.group,
    );
    if (this.terrain) h.push(this.terrain.decor.heads, this.terrain.decor.stems, this.terrain.decor.tufts);
    if (this.buildingBatch.puffs) h.push(this.buildingBatch.puffs);
    const ok = this.reflection.render(this.renderer, this.scene, this.camera, SEA_PLANE_Y, fullW, fullH, h);
    h.length = 0;
    this.sea.setReflection(ok ? this.reflection.texture : null, this.reflection.matrix);
  }

  private renderWebGl(forceShadows = false): void {
    const scale = this.fsrScale();
    if (this.graphics.waterReflections) {
      const fullW = Math.max(2, this.renderer.domElement.width);
      const fullH = Math.max(2, this.renderer.domElement.height);
      const dims = scale < 1 ? fsrDimensions(fullW, fullH, scale) : { width: fullW, height: fullH };
      this.renderReflection(dims.width, dims.height);
    }
    if (forceShadows || this.shadowDirty || !this.shadowSkip) {
      this.renderer.shadowMap.needsUpdate = true;
      this.shadowDirty = false;
      this.shadowSkip = true;
    } else {
      this.shadowSkip = false;
    }
    this.postFx.updateCamera(this.camera);
    if (scale < 1) {
      this.fsr.render(this.renderer, this.scene, this.camera, this.postFx, scale, this.msaaSamples);
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  private readonly frame = (ms: number): void => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.frame);
    const focused = typeof document === 'undefined' ? true : document.hasFocus();
    if (!shouldRenderFrame(ms, this.last, focused, ms < this.activeUntil)) return;
    const rawMs = this.last > 0 ? Math.max(0, ms - this.last) : 0;
    const dt = frameDeltaSeconds(ms, this.last, focused);
    this.last = ms;
    this.time += dt;

    if (this.callbacks.onFps && rawMs > 0) {
      this.fpsAcc += rawMs;
      this.fpsFrames++;
      if (this.fpsAcc >= 500) {
        this.callbacks.onFps(Math.round((this.fpsFrames * 1000) / this.fpsAcc));
        this.fpsAcc = 0;
        this.fpsFrames = 0;
      }
    }

    if (this.pointerPending && !this.dragged) {
      this.pointerPending = false;
      const c = this.pick(this.pointerX, this.pointerY);
      this.setHover(c);
      const rect = this.container.getBoundingClientRect();
      const sea = !c && this.seaPicking ? this.pickSea(this.pointerX, this.pointerY) : null;
      this.callbacks.onHover(c ? { q: c.q, r: c.r } : sea, { x: this.pointerX - rect.left, y: this.pointerY - rect.top }, !!sea);
      if (this.pickPeople) this.callbacks.onPersonHover?.(this.walkers.personAt(this.raycaster), { x: this.pointerX - rect.left, y: this.pointerY - rect.top });
    }

    this.updateCameraKeys(dt);
    if (this.glide) {
      const target = this.controls.target;
      const k = Math.min(1, dt * 3.2);
      const dx = (this.glide.x - target.x) * k;
      const dz = (this.glide.z - target.z) * k;
      target.x += dx;
      target.z += dz;
      this.camera.position.x += dx;
      this.camera.position.z += dz;
      this.clampPan();
      this.tmpOffset.subVectors(this.camera.position, target);
      const d = this.tmpOffset.length();
      const dd = this.glideDist ? (this.glideDist - d) * k : 0;
      if (dd) this.camera.position.copy(target).addScaledVector(this.tmpOffset, (d + dd) / d);
      if (this.dragged || Math.hypot(dx, dz) + Math.abs(dd) < 0.001) this.glide = null;
    }
    this.controls.update();
    this.update(dt);
    if (this._native) {
      this._native.frame(this.scene, this.camera, this.sun, this.hemi, this.renderer.toneMappingExposure, this.look, this.graphics.bloom, this.time, this.graphics.renderScale, detailConfig(this.graphics).grade, UPSCALE_FACTOR[this.graphics.upscale]);
    } else {
      this.renderWebGl(false);
    }
    this.labels.update(this.time, (v) => this.projectWorld(v));
  };

  private update(dt: number): void {
    const time = this.time;

    // season transition
    if (this.seasonActive) {
      const u = clamp((time - this.seasonT0) / SEASON_DUR);
      mixParams(this.seasonCur, this.seasonFrom, this.seasonTo, smoothstep(0, 1, u));
      this.applySeason(this.seasonCur);
      if (u >= 1) this.seasonActive = false;
    } else {
      this.applyLook(this.curTod());
    }

    // residents + fireflies
    if (this.walkDirtyAt && time >= this.walkDirtyAt) this.rebuildLife();
    const night = this.look.night;
    this.walkers.update(dt, time, night);
    this.footpaths.update(dt);
    if (this.links.update(dt, time) && this.lastState && this.terrain) this.syncTransit(this.lastState);
    // windows of bridges, trains and stops (buildings light their own, each a little differently)
    this.mats.win.emissiveIntensity = smoothstep(0.2, 0.5, night) * 1.2;
    this.transit.update(dt, time, night);
    this.fleet.update(dt, time);
    this.flags.update(time);
    this.battle.update(dt, time);
    const sp = this.seasonCur;
    this.fireflies.update(time, smoothstep(0.35, 0.85, night) * (1 - sp.rain * 0.85) * (1 - clamp(sp.snow / 0.55)));

    // sea, clouds, stars, seasonal motes, rain, ripples
    U.time.value = time;
    this.seaLife.update(dt, time, night, sp.rain);
    this.sea?.update(time);
    this.clouds.update(dt, time);
    this.stars.update(time, night, sp.rain);
    this.motes.update(time, sp, night);
    this.rain.update(time, this.seasonCur.rain);
    if (this.seasonCur.rain > 0.3 && this.terrain && this.sea) {
      this.rippleAcc += dt;
      while (this.rippleAcc > 0.09) {
        this.rippleAcc -= 0.09;
        const a = Math.random() * Math.PI * 2;
        const r = 3 + Math.random() * 10;
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        if (this.terrain.land.sample(x, z) > 0.5) this.sea.ripple(x, z, time);
      }
    }

    // island settle-in
    const iu = clamp((time - this.introT0) / 1.0);
    if (iu < 1 || this.islandRoot.scale.x !== 1) {
      const s = 0.9 + 0.1 * easeOutBack(iu);
      this.islandRoot.scale.setScalar(iu >= 1 ? 1 : s);
      this.islandRoot.position.y = iu >= 1 ? 0 : -0.8 * (1 - easeOutCubic(iu));
    }

    this.updateCells(dt, time);
    this.updateLeaving(time);

    // timers
    if (this.timers.length) {
      const due = this.timers.filter((t) => t.at <= time);
      if (due.length) {
        this.timers = this.timers.filter((t) => t.at > time);
        for (const t of due) t.fn();
      }
    }
    if (this.pending.size) this.applyPending();

    // hover lift
    const t = this.terrain;
    if (t && this.lifting.size) {
      for (const c of this.lifting) {
        c.lift += (c.liftTarget - c.lift) * Math.min(1, dt * 14);
        if (Math.abs(c.liftTarget - c.lift) < 0.002) {
          c.lift = c.liftTarget;
          this.lifting.delete(c);
        }
        t.writeTop(c);
      }
      t.flushTops();
    }
    if (t && this.hoverKey) {
      const c = t.byKey.get(this.hoverKey);
      if (c) {
        this.hoverRing.position.set(c.x, c.topY + c.lift + c.sink + 0.02, c.z);
        this.hoverMat.opacity = 0.75 + 0.2 * Math.sin(time * 5);
      }
    }

    // buildings
    let pickDirty = this.rebuildPickSoon;
    this.rebuildPickSoon = false;
    for (const e of this.entries.values()) {
      const baseY = e.cell.topY + e.cell.lift;
      let dirty = e.matrixDirty || baseY !== e.lastY;
      e.lastY = baseY;
      e.root.position.y = baseY;
      while (e.grows.length && e.grows[0].at <= time) {
        const g = e.grows.shift()!;
        this.swapModel(e, g.to);
        e.anim = { type: 'pop', t0: time };
        this.growFx(e.cell);
        pickDirty = false;
        dirty = true;
      }
      if (!e.grows.length && (e.shown.kind !== e.want.kind || e.shown.level !== e.want.level) && time - e.wantSince > 0.15 && !(e.anim && e.anim.type === 'drop')) {
        this.swapModel(e, e.want);
        e.anim = { type: 'pop', t0: time };
        dirty = true;
      }
      if (e.anim) {
        dirty = true;
        let sx = 1;
        let sy = 1;
        let yo = 0;
        const age = time - e.anim.t0;
        if (e.anim.type === 'drop') {
          const u = age / DROP_DUR;
          if (u >= 1) e.anim = null;
          else if (u < 0.55) {
            const k = u / 0.55;
            yo = 1.4 * (1 - k * k);
          } else {
            const v = (u - 0.55) / 0.45;
            sy = 1 - 0.3 * Math.exp(-4 * v) * Math.cos(9 * v);
            sx = 1 / Math.sqrt(sy);
          }
        } else {
          const u = age / POP_DUR;
          if (u >= 1) e.anim = null;
          else {
            const s = 0.6 + 0.4 * easeOutBack(clamp(u));
            sx = sy = s;
            yo = Math.sin(u * Math.PI) * 0.08;
          }
        }
        e.inner.position.y = yo;
        e.inner.scale.set(sx * e.scale, sy * e.scale, sx * e.scale);
      }
      if (dirty) {
        e.matrixDirty = false;
        this.buildingBatch.setMatrix(e.key, this.entryMatrix(e));
      }
    }
    const allowLod = !this.native;
    const renderH = this.renderHeightPx();
    this.buildingBatch.update(time, this.camera, renderH, allowLod);
    this.terrain?.decor.updateLod(this.camera, renderH, allowLod);
    this.clouds.updateLod(this.camera, renderH, allowLod);
    if (pickDirty) this.rebuildPick();

    // ghost
    if (this.ghostRoot.visible && this.ghostHex && t) {
      const c = t.byKey.get(keyOf(this.ghostHex.q, this.ghostHex.r));
      const base = (c ? c.topY + c.lift : 0.3) + 0.05;
      this.ghostRoot.position.y = base + Math.sin(time * 3) * 0.04 + 0.04;
    }

    // highlights
    const pulse = 0.85 + 0.15 * Math.sin(time * 4);
    for (const it of this.hlItems) {
      const c = t?.byKey.get(keyOf(it.hex.q, it.hex.r));
      if (c) it.group.position.y = c.topY + c.lift + 0.03;
      it.group.scale.setScalar(pulse);
    }

    this.dust.update(dt);
    this.sparks.update(dt);
    this.columns.update(time);
    this.cellFx.update(time);
    this.marvelFx.update(time, dt, this.camera);
    this.pulses.update(time);
    this.coins.update(dt);
  }

  // ---------------------------------------------------------------- thumbnails

  private renderThumb(kind: BuildingKind, level: Level): string {
    if (!this.thumbRenderer) {
      const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
      r.setPixelRatio(1);
      r.setSize(512, 512, false);
      r.outputColorSpace = THREE.SRGBColorSpace;
      r.toneMapping = THREE.NeutralToneMapping;
      r.toneMappingExposure = EXPOSURE;
      r.shadowMap.enabled = true;
      r.shadowMap.type = THREE.PCFShadowMap;
      r.setClearColor(0x000000, 0);
      this.thumbRenderer = r;
    }
    const r = this.thumbRenderer;
    const scene = new THREE.Scene();
    this.thumbSky ??= skyEnvironment(r);
    scene.environment = this.thumbSky;
    scene.environmentIntensity = envIntensity({ night: 0, twilight: 0 });
    scene.add(new THREE.HemisphereLight(0xcde8ff, 0xb5d89a, 1.4 * HEMI_SHARE));
    const sun = new THREE.DirectionalLight(0xfff0d8, 2.8);
    sun.position.set(4, 7, 5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -2.5;
    sun.shadow.camera.right = 2.5;
    sun.shadow.camera.top = 2.5;
    sun.shadow.camera.bottom = -2.5;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 20;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.03;
    scene.add(sun, sun.target);

    const cfg = detailConfig(this.graphics);
    const topGeo = cfg.bevelTiles
      ? beveledHexTopGeom().scale(1, 0.2, 1).translate(0, 0.14, 0)
      : new THREE.CylinderGeometry(0.94, 0.97, 0.2, 6).translate(0, 0.24, 0);
    // A thin earth slab, not a tall pedestal, so the building gets most of the card picture.
    const skirtGeo = new THREE.CylinderGeometry(0.92, 0.88, 0.4, 6);
    skirtGeo.translate(0, 0.04, 0);
    const topMat = groundMaterial({ color: 0x789549 }, false, 0, LAYER.grass);
    const skirtMat = groundMaterial({ color: 0x775e42 }, false, 0, LAYER.soil);
    const top = new THREE.Mesh(topGeo, topMat);
    top.receiveShadow = true;
    const skirt = new THREE.Mesh(skirtGeo, skirtMat);
    scene.add(top, skirt);

    const model = createBuilding(kind, level, this.buildCtx);
    // a whole island of a building has to shrink to fit on its card
    model.group.scale.setScalar(kind === 'megacity' ? 0.36 : BUILD_SCALE * 1.3);
    model.group.position.y = 0.34;
    model.group.rotation.y = 0.35;
    const savedNight = U.night.value;
    U.night.value = 0;
    model.tick?.(1.2);
    scene.add(model.group);

    // Same 3/4 view as before, but close in on the tile so the building fills the card picture.
    // (A fixed frame: models carry invisible smoke/lantern sprites that would throw off auto-framing.)
    const cam = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
    // the towers of the Nuclear Age are stepped back from until the whole building fits the card
    let tall = 0;
    if (isFuture(kind)) {
      for (const m of model.meshes) {
        m.geometry.computeBoundingBox();
        tall = Math.max(tall, m.geometry.boundingBox!.max.y * model.group.scale.y);
      }
    }
    const over = Math.max(0, tall - 1.2);
    const look = THUMB_LOOK.clone().setY(THUMB_LOOK.y + over * 0.52);
    cam.position.set(3.7, 3.7, 4.6).normalize().multiplyScalar(THUMB_DIST * (1 + over * 0.42)).add(look);
    cam.lookAt(look);

    const savedClouds = U.clouds.value;
    U.clouds.value = 0;
    const savedBeam = U.beam.value;
    U.beam.value = 0;
    model.tick?.(1.2);
    const savedSnow = U.snow.value;
    const savedFol = U.foliage.value.clone();
    U.snow.value = 0;
    U.foliage.value.set(1.02, 1.02, 1);
    r.render(scene, cam);
    const url = r.domElement.toDataURL('image/png');
    U.snow.value = savedSnow;
    U.beam.value = savedBeam;
    U.clouds.value = savedClouds;
    U.night.value = savedNight;
    U.foliage.value.copy(savedFol);

    model.dispose();
    topGeo.dispose();
    skirtGeo.dispose();
    topMat.dispose();
    skirtMat.dispose();
    return url;
  }
}
