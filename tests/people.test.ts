import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { hexToWorld, keyOf } from '../src/render/hex';
import { makeMats } from '../src/render/materials';
import { Crowd, HATS, TOOLS, lookFor } from '../src/render/people';
import type { PersonLook, PersonView } from '../src/render/people-types';
import { MAX_PEOPLE, Walkers, type PlanCell, type WalkGeo } from '../src/render/walkers';

/** A disc of open grass with a few buildings. */
function town(R: number, buildings: string[]): { cells: PlanCell[]; geo: (k: string) => WalkGeo | undefined } {
  const cells: PlanCell[] = [];
  for (let q = -R; q <= R; q++)
    for (let r = Math.max(-R, -q - R); r <= Math.min(R, -q + R); r++)
      cells.push({ q, r, walkable: true, kind: buildings.includes(keyOf(q, r)) ? 'farm' : undefined });
  const byKey = new Map(cells.map((c) => [keyOf(c.q, c.r), c]));
  return {
    cells,
    geo: (k) => {
      const c = byKey.get(k);
      if (!c) return undefined;
      return { ...hexToWorld(c.q, c.r), y: 0.4, building: buildings.includes(k) };
    },
  };
}

const look = (id: number, over: Partial<PersonLook> = {}): PersonLook => ({ ...lookFor(id), ...over });
const person = (id: number, home: [number, number], work: [number, number] | null, guard = false): PersonView => ({
  id,
  look: look(id),
  home: { q: home[0], r: home[1] },
  work: work && { q: work[0], r: work[1] },
  guard,
});

const at = (w: Walkers, id: number): THREE.Vector3 => {
  const v = new THREE.Vector3();
  expect(w.positionOf(id, v)).toBe(true);
  return v;
};
const run = (w: Walkers, seconds: number, each?: () => void, night = 0): void => {
  for (let i = 0; i < seconds * 30; i++) {
    w.update(1 / 30, 100 + i / 30, night);
    each?.();
  }
};
const flat = (a: THREE.Vector3, b: { x: number; z: number }): number => Math.hypot(a.x - b.x, a.z - b.z);

describe('looks and parts', () => {
  it('gives residents varied, stable looks without spears', () => {
    const looks = Array.from({ length: 200 }, (_, i) => lookFor(i));
    expect(lookFor(7)).toEqual(looks[7]);
    expect(new Set(looks.map((l) => l.skin)).size).toBeGreaterThan(3);
    expect(new Set(looks.map((l) => l.hairStyle)).size).toBe(4);
    expect(looks.every((l) => ['none', 'straw', 'cap', 'hood'].includes(l.hat) && l.tool !== 'spear')).toBe(true);
    expect(looks.filter((l) => l.hat === 'none').length).toBeGreaterThan(100);
  });

  it('stays under 350 triangles a person and 25 meshes', () => {
    const crowd = new Crowd(new THREE.MeshBasicMaterial(), 4);
    const tris = new Map(crowd.meshes.map((m) => [m.name, m.geometry.attributes.position.count / 3]));
    const t = (n: string): number => tris.get(n)!;
    const base = t('torso') + t('head') + 2 * (t('legs') + t('arms') + t('hands'));
    const hair = Math.max(t('hair0'), t('hair1'), t('hair2'));
    const hat = Math.max(...HATS.map(t));
    const held = Math.max(...TOOLS.map((n) => t(n) + (n === 'spear' ? t('shield') : 0)));
    expect(base + hair + hat + held).toBeLessThan(350);
    // one more for the lantern and one for the ring
    expect(crowd.meshes.length + 2).toBeLessThan(25);
    crowd.dispose();
  });
});

describe('campaign people', () => {
  const buildings = ['0,0', '3,0', '-2,2'];

  it('commutes to work, strolls without work and stands guard', () => {
    const { cells, geo } = town(5, buildings);
    const w = new Walkers(makeMats());
    w.setPeople([person(1, [0, 0], [3, 0]), person(2, [0, 0], null), person(3, [0, 0], [-2, 2], true)], cells, geo, 9, 0);
    expect(w.count).toBe(3);
    run(w, 40);
    const work = geo('3,0')!;
    const home = geo('0,0')!;
    const guard = at(w, 3);
    let nearWork = Infinity;
    let nearHome = Infinity;
    let farStroll = 0;
    run(w, 40, () => {
      nearWork = Math.min(nearWork, flat(at(w, 1), work));
      nearHome = Math.min(nearHome, flat(at(w, 1), home));
      farStroll = Math.max(farStroll, flat(at(w, 2), home));
    });
    expect(nearWork).toBeLessThan(0.9);
    expect(nearHome).toBeLessThan(0.9);
    expect(farStroll).toBeGreaterThan(1);
    expect(farStroll).toBeLessThan(3 * Math.sqrt(3) + 1);
    expect(at(w, 3).distanceTo(guard)).toBeLessThan(0.001);
    w.dispose();
  });

  it('spreads people sharing a hex and keeps them in place when the list changes', () => {
    const { cells, geo } = town(4, buildings);
    const w = new Walkers(makeMats());
    const guards = Array.from({ length: 8 }, (_, i) => person(i, [0, 0], [3, 0], true));
    w.setPeople(guards, cells, geo, 3, 0);
    const before = guards.map((p) => at(w, p.id));
    for (let i = 0; i < 8; i++) for (let j = i + 1; j < 8; j++) expect(flat(before[i], before[j])).toBeGreaterThan(0.14);
    w.setPeople([...guards.slice(1), person(20, [0, 0], [3, 0], true)], cells, geo, 3, 1);
    for (let i = 1; i < 8; i++) expect(at(w, i).distanceTo(before[i])).toBeLessThan(0.001);
    expect(w.positionOf(0, new THREE.Vector3())).toBe(false);
    for (let i = 1; i < 8; i++) expect(flat(at(w, 20), before[i])).toBeGreaterThan(0.14);
    w.dispose();
  });

  it('walks to new work from where they stand, without jumping', () => {
    const { cells, geo } = town(5, buildings);
    const w = new Walkers(makeMats());
    w.setPeople([person(1, [0, 0], [3, 0])], cells, geo, 5, 0);
    run(w, 3.3);
    let prev = at(w, 1);
    w.setPeople([person(1, [0, 0], [-2, 2])], cells, geo, 5, 103.3);
    expect(at(w, 1).distanceTo(prev)).toBeLessThan(0.02);
    let jump = 0;
    let near = Infinity;
    run(w, 30, () => {
      const p = at(w, 1);
      jump = Math.max(jump, flat(p, prev));
      near = Math.min(near, flat(p, geo('-2,2')!));
      prev = p;
    });
    expect(jump).toBeLessThan(0.06);
    expect(near).toBeLessThan(0.9);
    w.dispose();
  });

  it('can be picked, followed by a ring, and hands back to residents', () => {
    const { cells, geo } = town(3, ['0,0']);
    cells.find((c) => c.q === 0 && c.r === 0)!.kind = 'cottage';
    const w = new Walkers(makeMats());
    w.group.position.set(2, 0, 1);
    w.setPeople([person(1, [0, 0], [2, 0], true), person(2, [0, 0], [-2, 0], true)], cells, geo, 1, 0);
    const head = at(w, 2).add(w.group.position);
    const ray = new THREE.Raycaster(head.clone().add(new THREE.Vector3(0, 8, 8)), new THREE.Vector3(0, -1, -1).normalize());
    expect(w.personAt(ray)).toBe(2);
    ray.ray.origin.x += 1;
    expect(w.personAt(ray)).toBeNull();
    const ring = w.group.children[w.group.children.length - 1];
    w.select(2);
    run(w, 1);
    expect(ring.visible).toBe(true);
    expect(flat(ring.position, at(w, 2))).toBeLessThan(0.001);
    w.select(null);
    expect(ring.visible).toBe(false);
    w.setPeople(null, cells, geo, 1, 2);
    expect(w.count).toBeGreaterThan(0);
    expect(w.positionOf(2, new THREE.Vector3())).toBe(false);
    w.clear();
    expect(w.count).toBe(0);
    w.dispose();
  });

  it('thins out at night but not the guards, and reports footpaths', () => {
    const { cells, geo } = town(4, buildings);
    const w = new Walkers(makeMats());
    const list = Array.from({ length: 30 }, (_, i) => person(i, [0, 0], [3, 0], i < 5));
    let edges = 0;
    w.onTraverse = () => edges++;
    w.setPeople(list, cells, geo, 2, 0);
    run(w, 12, undefined, 1);
    const out = list.filter((p) => w.positionOf(p.id, new THREE.Vector3())).map((p) => p.id);
    expect(out.length).toBeLessThan(20);
    for (let i = 0; i < 5; i++) expect(out).toContain(i);
    expect(edges).toBeGreaterThan(10);
    w.dispose();
  });

  it(`moves ${MAX_PEOPLE} people quickly`, () => {
    const homes = ['0,0', '2,-1', '-2,1', '1,2', '-1,-2'];
    const works = ['4,0', '-4,0', '0,4', '0,-4', '4,-4', '-4,4'];
    const { cells, geo } = town(6, [...homes, ...works]);
    const xy = (k: string): [number, number] => k.split(',').map(Number) as [number, number];
    const list = Array.from({ length: 200 }, (_, i) =>
      person(i, xy(homes[i % 5]), i % 7 === 0 ? null : xy(works[i % 6]), i % 11 === 0),
    );
    list.forEach((p, i) => (p.look = look(i, { hat: i % 3 ? HATS[i % HATS.length] : 'none', tool: i % 2 ? TOOLS[i % TOOLS.length] : 'none' })));
    const w = new Walkers(makeMats());
    w.setPeople(list, cells, geo, 4, 0);
    expect(w.count).toBe(MAX_PEOPLE);
    for (let i = 0; i < 300; i++) w.update(1 / 60, i / 60, 0.5);
    const t0 = performance.now();
    for (let i = 0; i < 1000; i++) w.update(1 / 60, 5 + i / 60, 0.5);
    const ms = (performance.now() - t0) / 1000;
    const calls = w.group.children.filter((m) => m.visible && (m as THREE.InstancedMesh).count !== 0).length;
    console.log(`${MAX_PEOPLE} people: ${ms.toFixed(3)} ms per update, ${calls} meshes drawn`);
    expect(ms).toBeLessThan(2);
    w.dispose();
  });
});
