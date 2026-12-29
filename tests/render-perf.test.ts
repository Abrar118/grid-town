import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { BuildingBatch } from '../src/render/building-batch';
import { fsrDimensions } from '../src/render/fsr';
import { LOD_MIN_DIST, ensureLodReady, getLodChain, pickLodIndex, pxPerUnit } from '../src/render/lod';
import { U, makeMats } from '../src/render/materials';
import { model } from '../src/render/models';
import { FOCUSED_FRAME_MS, UNFOCUSED_FRAME_MS, frameDeltaSeconds, shouldRenderFrame } from '../src/render/pacing';

describe('frame pacing', () => {
  it('renders every 60 Hz tick even with vsync jitter and caps 120 Hz to 60 fps', () => {
    expect(shouldRenderFrame(16.6, 0, true)).toBe(true);
    let last = 1000;
    let rendered = 0;
    const jitter = [-1.8, 1.5, -2.0, 1.9, -1.2, 0.8];
    for (let i = 1; i <= 60; i++) {
      const now = 1000 + i * FOCUSED_FRAME_MS + jitter[i % jitter.length];
      if (shouldRenderFrame(now, last, true)) {
        rendered++;
        last = now;
      }
    }
    expect(rendered).toBe(60);

    last = 1000;
    rendered = 0;
    for (let i = 1; i <= 120; i++) {
      const now = 1000 + i * (1000 / 120);
      if (shouldRenderFrame(now, last, true)) {
        rendered++;
        last = now;
      }
    }
    expect(rendered).toBe(60);
  });

  it('drops to ~10 fps while unfocused and wakes immediately on focus or input', () => {
    let last = 1000;
    let rendered = 0;
    for (let i = 1; i <= 60; i++) {
      const now = 1000 + i * FOCUSED_FRAME_MS;
      if (shouldRenderFrame(now, last, false, false)) {
        rendered++;
        last = now;
      }
    }
    expect(rendered).toBe(10);
    expect(shouldRenderFrame(1000 + 30, 1000, false, false)).toBe(false);
    expect(shouldRenderFrame(1000 + 30, 1000, true, false)).toBe(true);
    expect(shouldRenderFrame(1000 + 30, 1000, false, true)).toBe(true);
    expect(frameDeltaSeconds(1000 + UNFOCUSED_FRAME_MS + 16, 1000, false)).toBeCloseTo(0.116, 3);
    expect(frameDeltaSeconds(1000 + 500, 1000, false)).toBe(0.25);
    expect(frameDeltaSeconds(1000 + 500, 1000, true)).toBe(0.1);
  });
});

describe('distance LOD', () => {
  it('uses original geometry at closest zoom, enforces half-pixel error, and applies hysteresis', () => {
    const levels = [{ worldError: 0 }, { worldError: 0.005 }, { worldError: 0.009 }];
    expect(pickLodIndex(levels, 0, LOD_MIN_DIST - 0.1, 1080, 38)).toBe(0);
    expect(pickLodIndex(levels, 1, 8, 1080, 38)).toBe(0);

    const mid = pickLodIndex(levels, 0, 20, 1080, 38);
    expect(mid).toBe(1);
    expect(levels[mid].worldError * pxPerUnit(20, 1080, 38)).toBeLessThanOrEqual(0.5);

    const far = pickLodIndex(levels, 1, 35, 1080, 38);
    expect(far).toBe(2);
    expect(levels[far].worldError * pxPerUnit(35, 1080, 38)).toBeLessThanOrEqual(0.5);

    const borderDist = (0.005 * 1080) / (2 * Math.tan((38 * Math.PI) / 360) * 0.47);
    expect(pickLodIndex(levels, 0, borderDist, 1080, 38)).toBe(0);
    expect(pickLodIndex(levels, 1, borderDist, 1080, 38)).toBe(1);
  });

  it('simplifies flower heads and heavy buildings within bound and skips unsimplifiable models', async () => {
    await ensureLodReady();
    const flowerChain = getLodChain(model('flower0').parts.head, 1.5, [16, 32]);
    expect(flowerChain.length).toBeGreaterThan(1);
    expect(flowerChain[1].tris).toBeLessThan(flowerChain[0].tris * 0.6);

    const innChain = getLodChain(model('inn2').parts.lit, 1.25, [20, 36]);
    expect(innChain.length).toBeGreaterThan(1);
    expect(innChain[1].tris).toBeLessThan(innChain[0].tris);

    const mtnChain = getLodChain(model('mountain0').parts.lit, 1.0, [20, 36]);
    expect(mtnChain.length).toBe(1);
  });
});

describe('BuildingBatch', () => {
  it('instances repeated buildings, respects power window lighting, batches puffs, and supports picking', () => {
    const mats = makeMats();
    const puff = new THREE.IcosahedronGeometry(0.06, 1);
    const batch = new BuildingBatch(mats, puff);
    const cam = new THREE.PerspectiveCamera(38, 16 / 9, 0.5, 400);
    cam.position.set(0, 12, 20);
    cam.lookAt(0, 0, 0);

    const m1 = new THREE.Matrix4().makeTranslation(0, 0, 0);
    const m2 = new THREE.Matrix4().makeTranslation(3, 0, 0);
    batch.add('0,0', 'workshop1', m1, 0, true);
    batch.add('1,0', 'workshop1', m2, 0, false);

    U.night.value = 1;
    batch.update(1.0, cam, 1080, true);

    const instMeshes: THREE.InstancedMesh[] = [];
    batch.group.traverse((o) => {
      if ((o as THREE.InstancedMesh).isInstancedMesh) instMeshes.push(o as THREE.InstancedMesh);
    });
    const lit = instMeshes.find((m) => m.userData.bucket === 'lit')!;
    const win = instMeshes.find((m) => m.userData.bucket === 'win')!;
    const puffs = instMeshes.find((m) => m.geometry.getAttribute('aWear'))!;
    expect(lit.count).toBe(2);
    expect(win.count).toBe(2);
    expect(puffs.count).toBe(6);

    const emis = win.geometry.getAttribute('aEmis') as THREE.InstancedBufferAttribute;
    expect(emis.getX(0)).toBeGreaterThan(1);
    expect(emis.getX(1)).toBe(0);

    batch.setPowered('1,0', true);
    batch.update(1.1, cam, 1080, true);
    expect(emis.getX(1)).toBeGreaterThan(1);

    const rc = new THREE.Raycaster(new THREE.Vector3(0, 5, 0), new THREE.Vector3(0, -1, 0));
    batch.group.updateMatrixWorld(true);
    expect(batch.hitTest(rc, '0,0')).toBe(true);
    expect(batch.hitTest(rc, '1,0')).toBe(false);

    U.night.value = 0;
    batch.dispose();
    puff.dispose();
    mats.dispose();
  });
});

describe('FSR dimensions', () => {
  it('scales dimensions cleanly for quality and balanced factors', () => {
    expect(fsrDimensions(1920, 1080, 0.77)).toEqual({ width: 1478, height: 832 });
    expect(fsrDimensions(1920, 1080, 0.67)).toEqual({ width: 1286, height: 724 });
    expect(fsrDimensions(2, 2, 0.5)).toEqual({ width: 2, height: 2 });
  });
});
