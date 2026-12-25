import * as THREE from 'three';
import type { NativeScene } from './native';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { BuildingKind, Cell, GameEvent, GameState, Hex, Level, SeasonId } from '../core/types';
import { currentAge, shipRoutes } from '../core/game';
import { SeasonalMotes, Starfield } from './ambient';
import { SeaLinks, type BridgeStyle } from './bridges';
import type { RendererApi, RendererCallbacks, RendererV2, RendererV3 } from './api';
import { CellFx, Coins, Pulses } from './cellfx';
import { createBuilding, type BuildCtx, type BuildingModel } from './buildings';
import { SNAPSHOT_TOD, START_TOD, computeLook, makeLook, todAt } from './daynight';
import { FxLabels, LightColumns, ParticlePool, Rain } from './effects';
import { Fireflies } from './fireflies';
import { beveledHexTopGeom } from './geom';
import { DEFAULT_GRAPHICS, detailConfig, normalizeGraphics, type DetailConfig, type GraphicsSettings } from './graphics';
import { SIZE, SQRT3, clamp, easeOutBack, easeOutCubic, hash, hexToWorld, keyOf, smoothstep } from './hex';
import { LAYER, groundMaterial, makeMats, U, type Mats } from './materials';
import { PostFx } from './postfx';
import { envIntensity, skyEnvironment, skyLight } from './sky';
import { setSurfaceDetail } from './surface';
import { SeaLife } from './sealife';
import { SEASONS, cloneParams, mixParams, type SeasonParams } from './seasons';
import { buildTerrain, type CellInfo, type TerrainScene } from './terrain';
import { Walkers, planWalkers, type PlanCell } from './walkers';
import { Footpaths } from './footpaths';

/** Neutral tone mapping keeps colours saturated (ACES greyed them out); a touch less exposure stops greens going neon. */
const EXPOSURE = 0.88;
const HEMI_SHARE = 0.55;
import { buildLandField, createClouds, createSea, type Clouds, type Sea } from './water';
import './fx.css';

const BUILD_SCALE = 1.25;
/** Height of the sea surface (matches the sea mesh in water.ts). */
const SEA_PLANE_Y = -0.25;
/** Distance from the map centre to the farthest cell centre of a radius-5 island. */
const CLASSIC_REACH = 5 * Math.sqrt(3);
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
  model: BuildingModel;
  shown: Shown;
  want: Shown;
  wantSince: number;
  grows: { at: number; to: Shown }[];
  anim: { type: 'drop' | 'pop'; t0: number } | null;
}

interface Sinking {
  e: Entry;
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
  private readonly pickProxyGeo = new THREE.CylinderGeometry(0.62, 0.66, 1.35, 6).translate(0, 0.675, 0);
  private readonly pickProxyMat = new THREE.MeshBasicMaterial({ visible: false });
  private readonly sun: THREE.DirectionalLight;
  private readonly hemi: THREE.HemisphereLight;
  private readonly islandRoot = new THREE.Group();
  private readonly buildingsRoot = new THREE.Group();
  private readonly fogObj = new THREE.Fog(0xcfeaf2, 45, 125);
  private clouds: Clouds;
  private sea: Sea | null = null;
  private readonly postFx: PostFx;
  private readonly stars = new Starfield();
  private readonly motes = new SeasonalMotes();
  private readonly seaLife = new SeaLife();
  private readonly rain = new Rain();
  private readonly dust = new ParticlePool(160, false);
  private readonly sparks = new ParticlePool(300, true);
  private readonly columns = new LightColumns();
  private readonly labels: FxLabels;
  private readonly cellFx = new CellFx();
  private readonly pulses = new Pulses();
  private readonly coins = new Coins();
  private readonly raycaster = new THREE.Raycaster();
  private readonly resizeObs: ResizeObserver;
  private graphics: GraphicsSettings;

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
  /** Island ids that were cut off (not connected to home) in the last synced state. */
  private isoPrev = new Set<number>();
  /** 1 for classic (radius 5) maps; larger maps zoom out, widen the shadow box, fog and pan range by this factor. */
  private viewScale = 1;
  private wideView = false;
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
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.graphics.renderScale));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    setSurfaceDetail(cfg.surfaceDetail);
    this.postFx = new PostFx(Math.max(1, container.clientWidth), Math.max(1, container.clientHeight));
    this.postFx.apply(this.renderer, this.graphics.postFx, this.postTier(cfg));
    const el = this.renderer.domElement;
    el.classList.add('gt-webgl');
    el.style.display = 'block';
    el.style.width = '100%';
    el.style.height = '100%';
    el.style.touchAction = 'none';
    container.appendChild(el);

    this.scene.fog = this.fogObj;
    this.scene.background = new THREE.Color(0xcfeaf2);
    this.scene.environment = skyEnvironment(this.renderer);
    this.scene.userData.skyLight = skyLight();

    // lights
    this.hemi = new THREE.HemisphereLight(0xcde8ff, 0xb5d89a, 1.5);
    this.sun = new THREE.DirectionalLight(0xfff0d8, 2.7);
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
    this.sun.shadow.intensity = 0.88;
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
    this.islandRoot.add(this.buildingsRoot, this.hlGroup, this.ghostRoot);
    this.ghostRoot.visible = false;
    this.islandRoot.add(this.links.group, this.cellFx.group, this.pulses.group, this.coins.mesh, this.footpaths.group, this.walkers.group, this.fireflies.mesh);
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
    container.addEventListener('contextmenu', this.onContext);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);

    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  // ---------------------------------------------------------------- API

  setState(state: GameState): void {
    if (state === this.lastState) return;
    this.lastState = state;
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
    let wsig = '';
    for (const k in state.cells) {
      const c = state.cells[k];
      wsig += c.locked || this.isoPrev.has(c.islandId ?? 0) ? `${k}L;` : c.building ? `${k}${c.building.kind[0]}${c.building.level};` : '';
    }
    for (const b of state.bridges ?? []) wsig += `b${b.from.q},${b.from.r};`;
    if (wsig !== this.walkSig) {
      this.walkSig = wsig;
      this.rebuildLife();
    }
  }

  /** Time of day (0..1, 0 = midnight). Pass null to go back to the real-time cycle. For tuning and tests. */
  setTimeOfDay(tod: number | null): void {
    this.todOverride = tod;
  }

  private postTier(cfg: DetailConfig): { grade: boolean; ao: boolean } {
    return { grade: cfg.grade, ao: cfg.ssao };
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

    if (next.renderScale !== prev.renderScale) this.resize();
    if (next.postFx !== prev.postFx || nextCfg.grade !== prevCfg.grade || nextCfg.ssao !== prevCfg.ssao) {
      this.postFx.apply(this.renderer, next.postFx, this.postTier(nextCfg));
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
    setSurfaceDetail(nextCfg.surfaceDetail);
    this.walkers.setGraphics(next.meshDetail, nextCfg.walkerShadows);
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
        this.setState(st);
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
      m.group.scale.setScalar(BUILD_SCALE);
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

  setHighlights(hexes: { at: Hex; delta: number }[]): void {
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
      const m = h.delta > 0 ? this.hlMats.plus : this.hlMats.minus;
      slot.ring.material = m[0];
      slot.fill.material = m[1];
      slot.group.position.set(c.x, c.topY + c.lift + 0.03, c.z);
      slot.group.visible = true;
      this.hlItems.push({ hex: h.at, group: slot.group });
      idx++;
    }
  }

  playEvents(events: GameEvent[]): void {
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
        case 'islandRaised':
          this.raiseFx(ev.cells, ev.at);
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
      this.renderer.render(this.scene, this.camera);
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
      this.renderer.render(this.scene, this.camera);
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
    el.removeEventListener('contextmenu', this.onContext);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    this.controls.removeEventListener('change', this.clampPan);
    this.controls.dispose();
    for (const e of [...this.entries.values()]) this.removeEntry(e);
    this.flushLeaving(false);
    this.cellFx.dispose();
    this.pulses.dispose();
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
    this.fireflies.dispose();
    this.labels.dispose();
    this.postFx.apply(this.renderer, false);
    this.postFx.dispose();
    for (const m of this.ghostCache.values()) m.dispose();
    this.ghostCache.clear();
    this.ringGeo.dispose();
    this.outlineGeo.dispose();
    this.fillGeo.dispose();
    this.hoverMat.dispose();
    this.pickProxyGeo.dispose();
    this.pickProxyMat.dispose();
    for (const m of [...this.hlMats.plus, ...this.hlMats.minus]) m.dispose();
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
  }

  private rebuildTerrain(state: GameState, sig: string): void {
    for (const e of [...this.entries.values()]) this.removeEntry(e);
    this.flushLeaving(false);
    this.pending.clear();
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
    this.introT0 = this.time;
    this.rebuildPick();
  }

  /** Scale camera range, fog, shadow box and pan limit to the map's real extent (radius-5 maps stay at 1). */
  private fitView(list: CellInfo[]): void {
    let far = 0;
    for (const c of list) far = Math.max(far, Math.hypot(c.x, c.z));
    this.seaLife.setReach(far);
    const scale = Math.max(1, far / CLASSIC_REACH);
    if (scale === this.viewScale) return;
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

  private makeModel(key: string, s: Shown): BuildingModel {
    const c = this.terrain?.byKey.get(key);
    const m = createBuilding(s.kind, s.level, { ...this.buildCtx, winDelay: hash(this.seed, c?.q ?? 0, c?.r ?? 0, 5) });
    for (const mesh of m.meshes) mesh.userData.key = key;
    return m;
  }

  private createEntry(key: string, want: Shown): void {
    const cell = this.terrain!.byKey.get(key);
    if (!cell) return;
    const model = this.makeModel(key, want);
    const root = new THREE.Group();
    const inner = new THREE.Group();
    inner.rotation.y = (hash(this.seed, cell.q, cell.r, 77) - 0.5) * 0.7;
    inner.scale.setScalar(BUILD_SCALE);
    inner.add(model.group);
    const pickMesh = new THREE.Mesh(this.pickProxyGeo, this.pickProxyMat);
    pickMesh.userData.key = key;
    root.add(inner, pickMesh);
    root.position.set(cell.x, cell.topY + cell.lift, cell.z);
    this.buildingsRoot.add(root);
    this.terrain!.decor.setHidden(key, true);
    this.entries.set(key, { key, cell, root, inner, pickMesh, model, shown: want, want, wantSince: this.time, grows: [], anim: null });
  }

  private removeEntry(e: Entry): void {
    this.buildingsRoot.remove(e.root);
    e.model.dispose();
    this.entries.delete(e.key);
    this.terrain?.decor.setHidden(e.key, false);
    this.rebuildPickSoon = true;
  }
  private rebuildPickSoon = false;

  private swapModel(e: Entry, s: Shown): void {
    e.inner.remove(e.model.group);
    e.model.dispose();
    e.model = this.makeModel(e.key, s);
    e.inner.add(e.model.group);
    e.shown = s;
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
      for (const k in state.cells) {
        const c = state.cells[k];
        if ((c.islandId ?? 0) === id && c.building?.kind === 'harbor') entry = c;
      }
    }
    if (!entry) return 0;
    const d = Math.max(Math.abs(sc.q - entry.q), Math.abs(sc.r - entry.r), Math.abs(sc.q + sc.r - entry.q - entry.r));
    return Math.min(1.1, d * 0.07);
  }

  /** Bridges and ship routes follow state.bridges / shipRoutes(state). */
  private syncLinks(state: GameState, instant: boolean): void {
    const t = this.terrain;
    if (!t) return;
    const age = ['stone', 'bronze', 'iron', 'medieval', 'industrial', 'modern'].indexOf(currentAge(state).id);
    const style: BridgeStyle = age >= 5 ? 2 : age === 4 ? 1 : 0;
    this.links.setBridges(state.bridges ?? [], (k) => t.byKey.get(k)?.topY, style, instant, this.time);
    this.links.setShips(shipRoutes(state), state.cells);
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
    e.model.dispose();
    if (unhide && !this.entries.has(e.key)) this.terrain?.decor.setHidden(e.key, false);
    this.rebuildPickSoon = true;
  }

  private flushLeaving(unhide: boolean): void {
    for (const e of this.limbo) this.finishRemove(e, unhide);
    for (const s of this.sinking) {
      s.mats.forEach((m) => m.dispose());
      this.finishRemove(s.e, unhide);
    }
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
        const mats: THREE.Material[] = [];
        for (const m of e.model.meshes) {
          const mm = (m.material as THREE.Material).clone();
          mm.transparent = true;
          m.material = mm;
          mats.push(mm);
        }
        e.anim = null;
        this.sinking.push({ e, t0: time, mats });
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
        s.mats.forEach((m) => m.dispose());
        this.finishRemove(s.e, true);
        this.sinking.splice(i, 1);
        continue;
      }
      const e = s.e;
      e.root.position.y = e.cell.topY + e.cell.lift - 0.9 * u * u;
      e.inner.rotation.z = Math.sin(u * 14) * 0.06 * (1 - u);
      e.inner.scale.setScalar(BUILD_SCALE * (1 - 0.2 * u));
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
    sea.forEach((h, i) => {
      const { x, z } = hexToWorld(h.q, h.r);
      const at = this.time + 0.15 + i * 0.3;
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

  /** Season palette modulated by the time of day: lights, sky, fog, sea, clouds, beam, night uniform. */
  private applyLook(tod: number): void {
    const L = this.look;
    const p = this.seasonCur;
    computeLook(L, p, tod);
    this.sun.position.copy(L.lightPos);
    this.sun.color.copy(L.lightColor);
    this.sun.intensity = L.lightIntensity;
    // keep the penumbra a similar world size across shadow-map resolutions (soft diorama shadows)
    const sm = this.sun.shadow.mapSize.x;
    this.sun.shadow.radius = L.shadowRadius * (sm >= 4096 ? 1.9 : sm >= 2048 ? 1.25 : 1);
    this.hemi.color.copy(L.hemiSky);
    this.hemi.groundColor.copy(L.hemiGround);
    // the sky image supplies part of the ambient light; the hemisphere light carries the time-of-day colour
    this.hemi.intensity = L.hemiIntensity * HEMI_SHARE;
    this.scene.environmentIntensity = envIntensity(L);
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
    for (const e of this.entries.values()) e.model.tick?.(this.time);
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
        walkable: !!ci && !sc.locked && !this.isoPrev.has(sc.islandId ?? 0) && !reveal && (sc.terrain === 'grass' || sc.terrain === 'sand'),
        kind: b?.kind,
        level: b?.level,
      });
      if (ci && b && (b.kind === 'garden' || b.kind === 'teahouse')) spots.push({ x: ci.x, y: ci.topY, z: ci.z, weight: b.kind === 'garden' ? b.level : 1 });
    }
    // Residents cross finished bridges between two walkable land ends.
    for (const b of state.bridges ?? []) {
      const ends = [b.from, b.to].map((h) => cells.find((c) => c.q === h.q && c.r === h.r));
      if (!ends[0]?.walkable || !ends[1]?.walkable) continue;
      for (const h of b.sea) if (this.links.deckAt(keyOf(h.q, h.r))) cells.push({ q: h.q, r: h.r, walkable: true });
    }
    if (this.links.animating) revealing = true;
    const plans = planWalkers(cells, this.seed, this.walkers.destinations());
    this.walkers.rebuild(
      plans,
      (key) => {
        const c = t.byKey.get(key);
        if (!c) return this.links.deckAt(key) ? { ...this.links.deckAt(key)!, building: false } : undefined;
        return { x: c.x, y: c.topY, z: c.z, building: !!this.lastState?.cells[key]?.building };
      },
      this.seed,
      this.time,
    );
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
    const MAX = 6.5 * this.viewScale * (this.wideView ? 1.8 : 1);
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
    const polar = 0.72;
    const az = 0.45;
    this.camera.position.set(
      this.controls.target.x + dist * Math.sin(polar) * Math.sin(az),
      this.controls.target.y + dist * Math.cos(polar),
      this.controls.target.z + dist * Math.sin(polar) * Math.cos(az),
    );
    this.controls.update();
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
    this.camera.setViewOffset(w, h, 0, Math.round(h * 0.09), w, h);
    this.camera.updateProjectionMatrix();
    const px = this.renderer.domElement.height / (2 * Math.tan((this.camera.fov * Math.PI) / 360));
    this.dust.setScale(px);
    this.sparks.setScale(px);
    this.motes.setScale(px);
    this.stars.setDpr(dpr);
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
    const k = this.viewScale * (this.wideView ? 1.8 : 1);
    this.controls.maxDistance = 36 * k;
    this.fogObj.near = 45 * k;
    this.fogObj.far = 125 * k;
  }

  /** Candidate island footprint over the sea, green when valid, red when not. Null clears. */
  setIslandPreview(hexes: Hex[] | null, valid: boolean): void {
    const t = this.terrain;
    this.links.setPreviewHexes(hexes ?? [], valid, (k) => {
      const c = t?.byKey.get(k);
      return c ? c.topY + c.lift : undefined;
    });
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
        if (h.instanceId !== undefined) return t.list[h.instanceId] ?? null;
      } else {
        const k = h.object.userData.key as string | undefined;
        const c = k ? t.byKey.get(k) : undefined;
        // The proxy is a coarse hex prism; only count it if the ray really touches the building, else a
        // low cottage's proxy in front would steal hovers meant for the hex behind it.
        const e = k ? this.entries.get(k) : undefined;
        if (c && (!e || this.raycaster.intersectObject(e.model.group, true).length > 0)) return c;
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
  }

  private readonly onDown = (e: PointerEvent): void => {
    this.down = { x: e.clientX, y: e.clientY, button: e.button };
    this.dragged = false;
  };

  private readonly onMove = (e: PointerEvent): void => {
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
    const d = this.down;
    const wasDrag = this.dragged;
    this.down = null;
    this.dragged = false;
    if (!d || d.button !== 0 || wasDrag) return;
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > DRAG_PX) return;
    const c = this.pick(e.clientX, e.clientY);
    if (c) this.callbacks.onClick({ q: c.q, r: c.r });
    else if (this.seaPicking) {
      const sea = this.pickSea(e.clientX, e.clientY);
      if (sea) this.callbacks.onClick(sea, true);
    }
  };

  private readonly onLeave = (): void => {
    this.pointerPending = false;
    this.setHover(null);
    this.callbacks.onHover(null, { x: 0, y: 0 });
  };

  private readonly onContext = (e: Event): void => e.preventDefault();

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    this.keys.add(e.key.toLowerCase());
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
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
      const speed = 9.5 * dt;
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

  /** Set while the native ray-traced layer draws the picture; WebGL then only updates the scene (picking still works). */
  native: NativeScene | null = null;

  private readonly frame = (ms: number): void => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.frame);
    const rawMs = Math.max(0, ms - this.last);
    const dt = Math.min(0.1, rawMs / 1000);
    this.last = ms;
    this.time += dt;

    if (this.callbacks.onFps) {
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
    }

    this.updateCameraKeys(dt);
    this.controls.update();
    this.update(dt);
    if (this.native) {
      this.native.frame(this.scene, this.camera, this.sun, this.hemi, this.renderer.toneMappingExposure, this.look, this.graphics.postFx, this.time, this.graphics.renderScale, detailConfig(this.graphics).grade);
    } else {
      this.postFx.updateCamera(this.camera);
      this.renderer.render(this.scene, this.camera);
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
    this.links.update(dt, time);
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
      e.root.position.y = e.cell.topY + e.cell.lift;
      while (e.grows.length && e.grows[0].at <= time) {
        const g = e.grows.shift()!;
        this.swapModel(e, g.to);
        e.anim = { type: 'pop', t0: time };
        this.growFx(e.cell);
        pickDirty = false;
      }
      if (!e.grows.length && (e.shown.kind !== e.want.kind || e.shown.level !== e.want.level) && time - e.wantSince > 0.15 && !(e.anim && e.anim.type === 'drop')) {
        this.swapModel(e, e.want);
        e.anim = { type: 'pop', t0: time };
      }
      let sx = 1;
      let sy = 1;
      let yo = 0;
      if (e.anim) {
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
      }
      e.inner.position.y = yo;
      e.inner.scale.set(sx * BUILD_SCALE, sy * BUILD_SCALE, sx * BUILD_SCALE);
      e.model.tick?.(time);
    }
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
    const topMat = groundMaterial({ color: 0x86c955 }, false, 0, LAYER.grass);
    const skirtMat = groundMaterial({ color: 0x8a6b4a }, false, 0, LAYER.soil);
    const top = new THREE.Mesh(topGeo, topMat);
    top.receiveShadow = true;
    const skirt = new THREE.Mesh(skirtGeo, skirtMat);
    scene.add(top, skirt);

    const model = createBuilding(kind, level, this.buildCtx);
    model.group.scale.setScalar(BUILD_SCALE * 1.3);
    model.group.position.y = 0.34;
    model.group.rotation.y = 0.35;
    const savedNight = U.night.value;
    U.night.value = 0;
    model.tick?.(1.2);
    scene.add(model.group);

    // Same 3/4 view as before, but close in on the tile so the building fills the card picture.
    // (A fixed frame: models carry invisible smoke/lantern sprites that would throw off auto-framing.)
    const cam = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
    cam.position.set(3.7, 3.7, 4.6).normalize().multiplyScalar(THUMB_DIST).add(THUMB_LOOK);
    cam.lookAt(THUMB_LOOK);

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
