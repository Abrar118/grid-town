import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { newGame } from '../src/core';
import type { BuildingKind, Level } from '../src/core/types';
import { SeasonalMotes, Starfield } from '../src/render/ambient';
import { createBuilding } from '../src/render/buildings';
import { AA_SAMPLES, DEFAULT_GRAPHICS, FSR_SCALE, UPSCALE_FACTOR, applyPreset, detailConfig, normalizeGraphics } from '../src/render/graphics';
import { GROUND, harborMaterial, isSimpleMaterials, makeMats, modelMaterial, roadMaterial, setSimpleMaterials } from '../src/render/materials';
import { PostFx } from '../src/render/postfx';
import { SURF, buildNoiseData } from '../src/render/surface';
import { SEASONS } from '../src/render/seasons';
import { buildTerrain } from '../src/render/terrain';
import { Walkers } from '../src/render/walkers';
import { WaterReflection, buildLandField, createSea, reflectionDimensions, updateMirrorCamera } from '../src/render/water';

const KINDS: [BuildingKind, Level[]][] = [
  ['cottage', [1, 2, 3]],
  ['garden', [1, 2, 3]],
  ['market', [1, 2, 3]],
  ['farm', [1, 2, 3]],
  ['workshop', [1, 2, 3]],
  ['teahouse', [1]],
  ['school', [1]],
  ['lighthouse', [1]],
];

function vertCount(meshes: THREE.Mesh[]): number {
  return meshes.reduce((sum, m) => sum + (m.geometry.attributes.position?.count ?? 0), 0);
}

describe('graphics presets and normalization', () => {
  it('defaults to High on PC and switches cleanly across presets while preserving showFps', () => {
    expect(DEFAULT_GRAPHICS.preset).toBe('high');
    expect(DEFAULT_GRAPHICS.meshDetail).toBe('high');
    expect(DEFAULT_GRAPHICS.antialias).toBe('4x');
    expect(DEFAULT_GRAPHICS.bloom).toBe(true);
    expect(DEFAULT_GRAPHICS.ssao).toBe(true);
    expect(DEFAULT_GRAPHICS.tiltShift).toBe(true);
    expect(DEFAULT_GRAPHICS.ambientFx).toBe(true);
    expect(DEFAULT_GRAPHICS.materials).toBe('full');
    expect(DEFAULT_GRAPHICS.skyLight).toBe(true);
    expect(DEFAULT_GRAPHICS.waterReflections).toBe(false);

    const low = applyPreset('low', { ...DEFAULT_GRAPHICS, showFps: true });
    expect(low.preset).toBe('low');
    expect(low.meshDetail).toBe('low');
    expect(low.shadows).toBe('off');
    expect(low.antialias).toBe('2x');
    expect(low.bloom).toBe(false);
    expect(low.ssao).toBe(false);
    expect(low.tiltShift).toBe(false);
    expect(low.materials).toBe('simple');
    expect(low.skyLight).toBe(false);
    expect(low.waterReflections).toBe(false);
    expect(low.showFps).toBe(true);

    const med = applyPreset('medium', low);
    expect(med.preset).toBe('medium');
    expect(med.antialias).toBe('4x');
    expect(med.bloom).toBe(false);
    expect(med.ssao).toBe(false);
    expect(med.tiltShift).toBe(false);
    expect(med.materials).toBe('full');
    expect(med.skyLight).toBe(true);
    expect(med.waterReflections).toBe(false);

    const ultra = applyPreset('ultra', low);
    expect(ultra.preset).toBe('ultra');
    expect(ultra.shadows).toBe('ultra');
    expect(ultra.antialias).toBe('4x');
    expect(ultra.materials).toBe('full');
    expect(ultra.skyLight).toBe(true);
    expect(ultra.waterReflections).toBe(false);
    expect(ultra.showFps).toBe(true);
    expect(detailConfig(ultra).shadowMapSize).toBe(4096);
    expect(detailConfig(low).shadowMapSize).toBe(0);
  });

  it('detects custom combinations, migrates legacy postFx, and repairs corrupt inputs', () => {
    expect(normalizeGraphics({ ...DEFAULT_GRAPHICS, bloom: false }).preset).toBe('custom');
    expect(normalizeGraphics({ ...DEFAULT_GRAPHICS, antialias: '2x' }).preset).toBe('custom');
    expect(normalizeGraphics({ ...DEFAULT_GRAPHICS, antialias: 'off' }).preset).toBe('custom');
    expect(AA_SAMPLES).toEqual({ off: 0, '2x': 2, '4x': 4 });
    expect(normalizeGraphics({ ...DEFAULT_GRAPHICS, ssao: false }).preset).toBe('custom');
    expect(normalizeGraphics({ ...DEFAULT_GRAPHICS, tiltShift: false }).preset).toBe('custom');
    expect(normalizeGraphics({ ...DEFAULT_GRAPHICS, materials: 'simple' }).preset).toBe('custom');
    expect(normalizeGraphics({ ...DEFAULT_GRAPHICS, skyLight: false }).preset).toBe('custom');
    expect(normalizeGraphics({ ...DEFAULT_GRAPHICS, waterReflections: true }).preset).toBe('custom');

    const oldHigh = normalizeGraphics({
      preset: 'high',
      meshDetail: 'high',
      shadows: 'high',
      postFx: true,
      ambientFx: true,
      renderScale: 2,
    });
    expect(oldHigh).toEqual(DEFAULT_GRAPHICS);

    const oldMed = normalizeGraphics({
      preset: 'medium',
      meshDetail: 'medium',
      shadows: 'low',
      postFx: false,
      ambientFx: true,
      renderScale: 1.5,
    });
    expect(oldMed.preset).toBe('medium');
    expect(oldMed.bloom).toBe(false);
    expect(oldMed.ssao).toBe(false);
    expect(oldMed.tiltShift).toBe(false);
    expect(oldMed.materials).toBe('full');
    expect(oldMed.skyLight).toBe(true);
    expect(oldMed.waterReflections).toBe(false);

    const oldPostOff = normalizeGraphics({
      meshDetail: 'high',
      shadows: 'high',
      postFx: false,
      ambientFx: true,
      renderScale: 2,
    });
    expect(oldPostOff.preset).toBe('custom');
    expect(oldPostOff.bloom).toBe(false);
    expect(oldPostOff.ssao).toBe(false);
    expect(oldPostOff.tiltShift).toBe(false);

    const oldMedPostOn = normalizeGraphics({
      meshDetail: 'medium',
      shadows: 'low',
      postFx: true,
      ambientFx: true,
      renderScale: 1.5,
    });
    expect(oldMedPostOn.bloom).toBe(true);
    expect(oldMedPostOn.ssao).toBe(false);
    expect(oldMedPostOn.tiltShift).toBe(false);

    const repaired = normalizeGraphics({
      meshDetail: 'bogus',
      shadows: 99,
      antialias: '8x',
      renderScale: 9,
      postFx: 'yes',
      materials: 'plastic',
      skyLight: 'on',
      waterReflections: 1,
    });
    expect(repaired).toEqual(DEFAULT_GRAPHICS);
    expect(normalizeGraphics({ ...DEFAULT_GRAPHICS, antialias: 'toString' }).antialias).toBe('4x');
    expect(normalizeGraphics({ ...DEFAULT_GRAPHICS, antialias: 'off' }).antialias).toBe('off');
    expect(normalizeGraphics({ ...DEFAULT_GRAPHICS, antialias: '2x' }).antialias).toBe('2x');
  });
});

describe('upscaling setting', () => {
  it('loads old saved settings with the default and repairs unknown levels', () => {
    const { upscale: _, ...old } = { ...DEFAULT_GRAPHICS, showFps: true };
    expect(normalizeGraphics(old)).toEqual({ ...DEFAULT_GRAPHICS, showFps: true });
    expect(normalizeGraphics({ ...old, upscale: 'toString' }).upscale).toBe(DEFAULT_GRAPHICS.upscale);
    expect(normalizeGraphics({ ...old, upscale: 'off' }).upscale).toBe('off');
  });

  it('is kept across presets and does not make them Custom', () => {
    const g = applyPreset('low', { ...DEFAULT_GRAPHICS, upscale: 'balanced' });
    expect(g.upscale).toBe('balanced');
    expect(normalizeGraphics(g).preset).toBe('low');
    expect(UPSCALE_FACTOR).toEqual({ off: 1, quality: 2 / 3, balanced: 0.58, performance: 0.5 });
  });

  it('defaults WebGL FSR to off, validates modes, and keeps it across presets', () => {
    expect(DEFAULT_GRAPHICS.fsr).toBe('off');
    expect(FSR_SCALE).toEqual({ off: 1, quality: 0.77, balanced: 0.67 });
    const { fsr: _, ...old } = { ...DEFAULT_GRAPHICS, showFps: true };
    expect(normalizeGraphics(old).fsr).toBe('off');
    expect(normalizeGraphics({ ...old, fsr: 'bogus' }).fsr).toBe('off');
    expect(normalizeGraphics({ ...old, fsr: 'quality' }).fsr).toBe('quality');
    expect(normalizeGraphics({ ...old, fsr: 'balanced' }).fsr).toBe('balanced');

    const g = applyPreset('high', { ...DEFAULT_GRAPHICS, fsr: 'quality' });
    expect(g.fsr).toBe('quality');
    expect(normalizeGraphics(g).preset).toBe('high');
  });
});

describe('high-poly geometry upgrades', () => {
  it('builds every building within bounds at both detail settings', () => {
    const mats = makeMats();
    const puffGeom = new THREE.IcosahedronGeometry(0.06, 2);
    for (const [kind, levels] of KINDS) {
      for (const level of levels) {
        const lo = createBuilding(kind, level, { mats, puffGeom, detail: 'low' });
        const hi = createBuilding(kind, level, { mats, puffGeom, detail: 'high' });

        for (const m of [lo, hi]) {
          const box = new THREE.Box3();
          for (const mesh of m.meshes) box.union(new THREE.Box3().setFromObject(mesh));
          expect(box.max.y, `${kind} L${level}`).toBeLessThan(1.8);
          expect(Math.max(Math.abs(box.min.x), box.max.x, Math.abs(box.min.z), box.max.z), `${kind} L${level}`).toBeLessThan(0.75);
        }

        // one Blender model per building, whatever the geometry setting
        expect(vertCount(hi.meshes), `${kind} L${level}`).toBe(vertCount(lo.meshes));
        lo.dispose();
        hi.dispose();
      }
    }

    puffGeom.dispose();
    mats.dispose();
  });

  it('builds beveled high-poly terrain with lightweight mountain pick proxies', () => {
    const state = newGame(7);
    const mats = makeMats();
    const lo = buildTerrain(state, mats, applyPreset('low'));
    const hi = buildTerrain(state, mats, applyPreset('high'));

    expect(hi.tops.geometry.attributes.position.count).toBeGreaterThan(lo.tops.geometry.attributes.position.count);
    // Mountain pickables are lightweight 6-sided cone proxies, not high-poly sculpted crags.
    for (const obj of hi.pickables) {
      if (obj === hi.tops) continue;
      const mesh = obj as THREE.Mesh;
      expect(mesh.geometry.attributes.position.count).toBeLessThan(50);
    }

    lo.dispose();
    hi.dispose();
    mats.dispose();
  });

  it('upgrades walker geometry and shadow casting cleanly', () => {
    const mats = makeMats();
    const w = new Walkers(mats, 'low', false);
    const body = w.group.children[0] as THREE.InstancedMesh;
    const head = w.group.children[1] as THREE.InstancedMesh;
    const loVerts = body.geometry.attributes.position.count + head.geometry.attributes.position.count;
    expect(body.castShadow).toBe(false);

    w.setGraphics('high', true);
    const hiVerts = body.geometry.attributes.position.count + head.geometry.attributes.position.count;
    expect(body.castShadow).toBe(true);
    expect(head.castShadow).toBe(true);
    expect(hiVerts).toBe(loVerts);

    w.dispose();
    mats.dispose();
  });

  it('updates Starfield and SeasonalMotes across seasons and day/night without errors', () => {
    const stars = new Starfield(60);
    stars.setDpr(2);
    stars.update(1, 0, 0);
    expect(stars.points.visible).toBe(false);
    stars.update(1, 1, 0);
    expect(stars.points.visible).toBe(true);
    stars.setEnabled(false);
    expect(stars.points.visible).toBe(false);
    stars.dispose();

    const motes = new SeasonalMotes();
    motes.setScale(700);
    motes.setCount(240);
    motes.update(2, SEASONS.winter, 0.2);
    expect(motes.points.visible).toBe(true);
    motes.update(2, SEASONS.monsoon, 0.2);
    expect(motes.points.visible).toBe(false);
    motes.update(2, SEASONS.spring, 0.0);
    expect(motes.points.visible).toBe(true);
    motes.setCount(0);
    expect(motes.points.visible).toBe(false);
    motes.dispose();
  });
});

describe('procedural surface detail', () => {
  it('is on for High/Ultra only and keeps Ultra shadows at 4096', () => {
    expect(detailConfig(applyPreset('low')).surfaceDetail).toBe(false);
    expect(detailConfig(applyPreset('medium')).surfaceDetail).toBe(false);
    expect(detailConfig(applyPreset('high')).surfaceDetail).toBe(true);
    expect(detailConfig(applyPreset('ultra')).surfaceDetail).toBe(true);
    expect(detailConfig({ ...applyPreset('high'), materials: 'simple' }).surfaceDetail).toBe(false);
    expect(detailConfig({ ...applyPreset('high'), materials: 'simple' }).grade).toBe(true);
    expect(detailConfig(applyPreset('ultra')).shadowMapSize).toBe(4096);
  });

  it('builds a tiling noise volume with mean near 0.5 and patches every lit shader (textured ground replaces the noise detail)', () => {
    const data = buildNoiseData(16);
    expect(data.length).toBe(16 * 16 * 16 * 4);
    let sum = 0;
    for (const v of data) sum += v;
    expect(sum / data.length / 255).toBeGreaterThan(0.4);
    expect(sum / data.length / 255).toBeLessThan(0.6);

    const mats = makeMats();
    const patched = (m: THREE.Material) => {
      const shader = {
        uniforms: {} as Record<string, { value: unknown }>,
        vertexShader: THREE.ShaderLib.standard.vertexShader,
        fragmentShader: THREE.ShaderLib.standard.fragmentShader,
      };
      m.onBeforeCompile(shader as unknown as THREE.WebGLProgramParametersWithUniforms, undefined as unknown as THREE.WebGLRenderer);
      return shader;
    };
    for (const m of [mats.lit, mats.foliage, mats.rock]) {
      const shader = patched(m);
      expect(shader.fragmentShader).toContain('gtDetail');
      expect(shader.fragmentShader).toContain('diffuseColor.rgb *= gtK');
      expect(shader.vertexShader).toContain('vGtP = gtp.xyz');
      expect(shader.uniforms.uGtDetail).toBeDefined();
    }
    GROUND.color.value = new THREE.Texture();
    for (const m of [mats.top, mats.skirt]) {
      expect(patched(m).fragmentShader).toContain('diffuseColor.rgb *= gtTint');
    }
    GROUND.color.value = null;
    mats.dispose();
  });
});

describe('split post-processing passes', () => {
  const fakeRenderer = () => {
    let applied: unknown[] = [];
    const renderer = {
      domElement: { width: 1280, height: 720 },
      setEffects(effects: unknown[]) {
        applied = effects;
      },
    } as unknown as THREE.WebGLRenderer;
    return { renderer, getApplied: () => applied };
  };

  it('uses no passes or bloom buffers when every post effect is off', () => {
    const { renderer, getApplied } = fakeRenderer();
    const post = new PostFx(1280, 720);
    post.apply(renderer, { bloom: false, ssao: false, tiltShift: false, grade: true });
    expect(post.isEnabled).toBe(false);
    expect(post.wantsAo).toBe(false);
    expect(post.hasBloom).toBe(false);
    expect(getApplied()).toHaveLength(0);
    post.dispose();
  });

  it('activates bloom, SSAO, and tilt-shift independently and disposes bloom when switched off', () => {
    const { renderer, getApplied } = fakeRenderer();
    const post = new PostFx(1280, 720);

    post.apply(renderer, { bloom: true, ssao: true, tiltShift: true, grade: true });
    expect(post.isEnabled).toBe(true);
    expect(post.wantsAo).toBe(true);
    expect(post.hasBloom).toBe(true);
    expect(getApplied()).toHaveLength(2);

    post.apply(renderer, { bloom: false, ssao: true, tiltShift: false, grade: true });
    expect(post.isEnabled).toBe(true);
    expect(post.wantsAo).toBe(true);
    expect(post.hasBloom).toBe(false);
    expect(getApplied()).toHaveLength(1);

    post.apply(renderer, { bloom: false, ssao: false, tiltShift: true, grade: false });
    expect(post.isEnabled).toBe(true);
    expect(post.wantsAo).toBe(false);
    expect(post.hasBloom).toBe(false);
    expect(getApplied()).toHaveLength(1);

    post.apply(renderer, { bloom: true, ssao: false, tiltShift: false, grade: true }, true);
    expect(post.isEnabled).toBe(true);
    expect(post.wantsAo).toBe(false);
    expect(post.hasBloom).toBe(true);
    expect(getApplied()).toHaveLength(0);

    post.dispose();
  });
});

describe('simple materials mode', () => {
  it('drops normal/roughness maps and ground normals live while keeping colour maps, snow, and season tints', () => {
    const maps = {
      map: new THREE.Texture(),
      normalMap: new THREE.Texture(),
      roughnessMap: new THREE.Texture(),
    };
    const mModel = modelMaterial(maps, true);
    const mRoad = roadMaterial(maps);
    const mHarbor = harborMaterial(maps);
    const mats = makeMats();
    const compile = (m: THREE.Material) => {
      const shader = {
        uniforms: {} as Record<string, { value: unknown }>,
        vertexShader: THREE.ShaderLib.standard.vertexShader,
        fragmentShader: THREE.ShaderLib.standard.fragmentShader,
      };
      m.onBeforeCompile(shader as unknown as THREE.WebGLProgramParametersWithUniforms, undefined as unknown as THREE.WebGLRenderer);
      return shader;
    };

    try {
      expect(isSimpleMaterials()).toBe(false);
      expect(mModel.normalMap).toBe(maps.normalMap);
      expect(mModel.roughnessMap).toBe(maps.roughnessMap);

      setSimpleMaterials(true);
      expect(isSimpleMaterials()).toBe(true);
      for (const m of [mModel, mRoad, mHarbor]) {
        expect(m.map).toBe(maps.map);
        expect(m.normalMap).toBeNull();
        expect(m.roughnessMap).toBeNull();
      }
      GROUND.color.value = new THREE.Texture();
      const topSimple = compile(mats.top);
      expect(topSimple.fragmentShader).toContain('diffuseColor.rgb *= gtTint');
      expect(topSimple.fragmentShader).toContain('uSnow');
      expect(topSimple.fragmentShader).toContain('uFoliage');
      expect(topSimple.fragmentShader).not.toContain('uGtGroundN');

      const litSimple = compile(mats.lit);
      expect(litSimple.fragmentShader).toContain('uSnow');
      expect(litSimple.fragmentShader).not.toContain('gtDetail');

      setSimpleMaterials(false);
      for (const m of [mModel, mRoad, mHarbor]) {
        expect(m.map).toBe(maps.map);
        expect(m.normalMap).toBe(maps.normalMap);
        expect(m.roughnessMap).toBe(maps.roughnessMap);
        expect(m.roughness).toBe(1);
      }
      const topFull = compile(mats.top);
      expect(topFull.fragmentShader).toContain('uGtGroundN');
    } finally {
      setSimpleMaterials(false);
      GROUND.color.value = null;
      mats.dispose();
    }
  });

  it('keeps all custom uniforms attached across Full -> Simple -> Full switches without untracking materials', () => {
    const mats = makeMats();
    const compile = (m: THREE.Material) => {
      const shader = {
        uniforms: {} as Record<string, { value: unknown }>,
        vertexShader: THREE.ShaderLib.standard.vertexShader,
        fragmentShader: THREE.ShaderLib.standard.fragmentShader,
      };
      m.onBeforeCompile(shader as unknown as THREE.WebGLProgramParametersWithUniforms, undefined as unknown as THREE.WebGLRenderer);
      return shader;
    };

    try {
      GROUND.color.value = new THREE.Texture();
      GROUND.normal.value = new THREE.Texture();

      setSimpleMaterials(true);
      const vTopSimple = mats.top.version;
      const vLitSimple = mats.lit.version;
      for (const m of [mats.top, mats.skirt]) {
        const s = compile(m);
        expect(s.uniforms.uGtGround).toBe(GROUND.color);
        expect(s.uniforms.uGtGroundN).toBe(GROUND.normal);
      }
      for (const m of [mats.lit, mats.foliage, mats.rock]) {
        const s = compile(m);
        expect(s.uniforms.uGtNoise).toBe(SURF.noise);
        expect(s.uniforms.uGtDetail).toBe(SURF.detail);
      }

      setSimpleMaterials(false);
      expect(mats.top.version).toBeGreaterThan(vTopSimple);
      expect(mats.lit.version).toBeGreaterThan(vLitSimple);

      const vTopFull = mats.top.version;
      setSimpleMaterials(true);
      expect(mats.top.version).toBeGreaterThan(vTopFull);
    } finally {
      setSimpleMaterials(false);
      GROUND.color.value = null;
      GROUND.normal.value = null;
      mats.dispose();
    }
  });
});

describe('planar water reflections', () => {
  it('caps reflection target dimensions to half resolution and 960x540 max', () => {
    expect(reflectionDimensions(1280, 720)).toEqual({ width: 640, height: 360 });
    expect(reflectionDimensions(3840, 2160)).toEqual({ width: 960, height: 540 });
    expect(reflectionDimensions(2, 2)).toEqual({ width: 2, height: 2 });
  });

  it('mirrors camera across the sea plane, preserves view offsets, and clips geometry below water', () => {
    const planeY = -0.25;
    const main = new THREE.PerspectiveCamera(38, 16 / 9, 0.5, 400);
    main.setViewOffset(1280, 720, -64, 65, 1280, 720);
    main.position.set(10, 12, 16);
    main.lookAt(0, 0.3, 0);
    main.updateMatrixWorld();

    const mirror = new THREE.PerspectiveCamera(38, 16 / 9, 0.5, 400);
    const texMat = new THREE.Matrix4();
    expect(updateMirrorCamera(main, mirror, planeY, texMat, 0)).toBe(true);
    expect(mirror.position.x).toBeCloseTo(10, 5);
    expect(mirror.position.y).toBeCloseTo(2 * planeY - 12, 5);
    expect(mirror.position.z).toBeCloseTo(16, 5);

    const onWater = new THREE.Vector3(2, planeY, -1.5);
    const mainNdc = onWater.clone().project(main);
    const reflUv = new THREE.Vector4(onWater.x, onWater.y, onWater.z, 1).applyMatrix4(texMat);
    expect(reflUv.x / reflUv.w).toBeCloseTo(0.5 * -mainNdc.x + 0.5, 4);
    expect(reflUv.y / reflUv.w).toBeCloseTo(0.5 * mainNdc.y + 0.5, 4);

    const above = new THREE.Vector3(0, 1.5, 0).project(mirror);
    const below = new THREE.Vector3(0, -2.5, 0).project(mirror);
    expect(above.z).toBeGreaterThan(-1);
    expect(below.z).toBeLessThan(-1);
  });

  it('leaves sea shader untouched when reflections are off and toggles define cleanly', () => {
    const field = buildLandField([]);
    const sea = createSea(field, 16, true);
    const mat = sea.mesh.material as THREE.ShaderMaterial;
    expect(mat.defines.USE_WATER_REFLECTION).toBeUndefined();
    const tex = new THREE.Texture();
    sea.setReflection(tex, new THREE.Matrix4());
    expect(mat.defines.USE_WATER_REFLECTION).toBe(1);
    sea.setReflection(null);
    expect(mat.defines.USE_WATER_REFLECTION).toBeUndefined();
    tex.dispose();
    sea.dispose();
    field.dispose();
  });

  it('allocates reflection target only when rendered, hides skipped objects, skips shadows, and releases cleanly', () => {
    const refl = new WaterReflection();
    expect(refl.hasTarget).toBe(false);
    expect(refl.texture).toBeNull();

    const main = new THREE.PerspectiveCamera(38, 16 / 9, 0.5, 400);
    main.position.set(0, 10, 16);
    main.lookAt(0, 0, 0);
    const scene = new THREE.Scene();
    const bg = new THREE.Color(0xc3d4dc);
    scene.background = bg;
    const walker = new THREE.Group();
    const decor = new THREE.Group();
    decor.visible = false;
    scene.add(walker, decor);

    let seenShadowAuto = true;
    let seenShadowNeeds = true;
    let seenWalkerVisible = true;
    let seenToneMapping: THREE.ToneMapping = THREE.NeutralToneMapping;
    let seenBackground: THREE.Scene['background'] = bg;
    let seenClearAlpha = 1;
    let clearColor = new THREE.Color(0x112233);
    let clearAlpha = 1;
    let currentTarget: THREE.WebGLRenderTarget | null = null;
    const fakeRenderer = {
      toneMapping: THREE.NeutralToneMapping,
      autoClear: false,
      shadowMap: { autoUpdate: true, needsUpdate: true },
      getClearColor: (target: THREE.Color) => target.copy(clearColor),
      getClearAlpha: () => clearAlpha,
      setClearColor(c: THREE.ColorRepresentation, a = 1) {
        clearColor.set(c);
        clearAlpha = a;
      },
      getRenderTarget: () => currentTarget,
      setRenderTarget(t: THREE.WebGLRenderTarget | null) {
        currentTarget = t;
      },
      render() {
        seenShadowAuto = fakeRenderer.shadowMap.autoUpdate;
        seenShadowNeeds = fakeRenderer.shadowMap.needsUpdate;
        seenWalkerVisible = walker.visible;
        seenToneMapping = fakeRenderer.toneMapping;
        seenBackground = scene.background;
        seenClearAlpha = clearAlpha;
      },
    } as unknown as THREE.WebGLRenderer;

    expect(refl.render(fakeRenderer, scene, main, -0.25, 1920, 1080, [walker, decor])).toBe(true);
    expect(refl.hasTarget).toBe(true);
    expect(refl.texture).not.toBeNull();
    expect(seenShadowAuto).toBe(false);
    expect(seenShadowNeeds).toBe(false);
    expect(seenWalkerVisible).toBe(false);
    expect(seenToneMapping).toBe(THREE.NoToneMapping);
    expect(seenBackground).toBeNull();
    expect(seenClearAlpha).toBe(0);
    expect(scene.background).toBe(bg);
    expect(clearColor.getHex()).toBe(0x112233);
    expect(clearAlpha).toBe(1);
    expect(walker.visible).toBe(true);
    expect(decor.visible).toBe(false);
    expect(fakeRenderer.shadowMap.autoUpdate).toBe(true);
    expect(fakeRenderer.shadowMap.needsUpdate).toBe(true);
    expect(fakeRenderer.toneMapping).toBe(THREE.NeutralToneMapping);
    expect(currentTarget).toBeNull();

    refl.release();
    expect(refl.hasTarget).toBe(false);
    expect(refl.texture).toBeNull();
  });
});
