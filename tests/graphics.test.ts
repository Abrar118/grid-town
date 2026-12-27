import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { newGame } from '../src/core';
import type { BuildingKind, Level } from '../src/core/types';
import { SeasonalMotes, Starfield } from '../src/render/ambient';
import { createBuilding } from '../src/render/buildings';
import { DEFAULT_GRAPHICS, UPSCALE_FACTOR, applyPreset, detailConfig, normalizeGraphics } from '../src/render/graphics';
import { GROUND, makeMats } from '../src/render/materials';
import { buildNoiseData } from '../src/render/surface';
import { SEASONS } from '../src/render/seasons';
import { buildTerrain } from '../src/render/terrain';
import { Walkers } from '../src/render/walkers';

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
    expect(DEFAULT_GRAPHICS.postFx).toBe(true);
    expect(DEFAULT_GRAPHICS.ambientFx).toBe(true);

    const low = applyPreset('low', { ...DEFAULT_GRAPHICS, showFps: true });
    expect(low.preset).toBe('low');
    expect(low.meshDetail).toBe('low');
    expect(low.shadows).toBe('off');
    expect(low.postFx).toBe(false);
    expect(low.showFps).toBe(true);

    const ultra = applyPreset('ultra', low);
    expect(ultra.preset).toBe('ultra');
    expect(ultra.shadows).toBe('ultra');
    expect(ultra.showFps).toBe(true);
    expect(detailConfig(ultra).shadowMapSize).toBe(4096);
    expect(detailConfig(low).shadowMapSize).toBe(0);
  });

  it('detects custom combinations and safely normalizes corrupt inputs', () => {
    const custom = normalizeGraphics({ ...DEFAULT_GRAPHICS, postFx: false });
    expect(custom.preset).toBe('custom');
    expect(custom.postFx).toBe(false);

    const repaired = normalizeGraphics({ meshDetail: 'bogus', shadows: 99, renderScale: 9, postFx: 'yes' });
    expect(repaired.meshDetail).toBe(DEFAULT_GRAPHICS.meshDetail);
    expect(repaired.shadows).toBe(DEFAULT_GRAPHICS.shadows);
    expect(repaired.renderScale).toBe(DEFAULT_GRAPHICS.renderScale);
    expect(repaired.postFx).toBe(DEFAULT_GRAPHICS.postFx);
    expect(repaired.preset).toBe('high');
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
