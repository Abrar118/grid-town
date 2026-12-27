import { describe, expect, it } from 'vitest';
import type { BridgeType, Hex } from '../src/core/types';
import { SeaLinks, deckDistance, deckLine, deckPoint, hexLineBetween, stepDelay } from '../src/render/bridges';
import { hexToWorld, keyOf, mulberry32 } from '../src/render/hex';
import { makeMats } from '../src/render/materials';
import { Transit, advance, buildNetwork, flyoverEnds, maglevHeight, maglevTrack, spawnRider, trackPoint, type NetBridge, type TransitScene } from '../src/render/transit';

const flat = (): number => 0.4;
const hex = (q: number, r: number): Hex => ({ q, r });
/** Not along any of the six hex directions, 12 steps long. */
const FROM = hex(0, 0);
const TO = hex(8, 4);

/** Two roads joined by a long bridge. */
function crossing(type: BridgeType): { ways: Hex[]; bridges: NetBridge[] } {
  return { ways: [hex(-2, 0), hex(-1, 0), FROM, TO, hex(9, 4), hex(10, 4)], bridges: [{ from: FROM, to: TO, type }] };
}

describe('bridge deck', () => {
  it('projects every crossed hex onto an off-axis line, in order', () => {
    const line = deckLine(FROM, TO, 0.3, 0.45);
    const sea = hexLineBetween(FROM, TO);
    expect(sea.length).toBe(11);
    let last = 0;
    for (const h of sea) {
      const s = deckDistance(line, h);
      expect(s).toBeGreaterThan(last);
      last = s;
      const p = deckPoint(line, s);
      // on the line, and within a hex of the hex it stands for
      expect(Math.abs((p.x - line.ax) * line.uz - (p.z - line.az) * line.ux)).toBeLessThan(1e-9);
      const c = hexToWorld(h.q, h.r);
      expect(Math.hypot(p.x - c.x, p.z - c.z)).toBeLessThan(1);
    }
  });

  it('builds a long bridge of each type in about three seconds, and nobody walks on a rail bridge', () => {
    const mats = makeMats();
    for (const type of ['timber', 'stone', 'steel', 'road', 'rail', 'double'] as const) {
      const links = new SeaLinks(mats);
      const bridge = { from: FROM, to: TO, sea: hexLineBetween(FROM, TO) };
      links.setBridges([bridge], flat, () => type, false, 0);
      expect(links.animating).toBe(true);
      expect(links.isBuilding(bridge)).toBe(true);
      expect(links.update(0.1, 3.01)).toBe(true);
      expect(links.isBuilding(bridge)).toBe(false);
      expect(links.update(0.1, 3.02)).toBe(false);
      expect(links.animating).toBe(false);
      const mid = bridge.sea[5];
      expect(links.deckAt(keyOf(mid.q, mid.r)) !== undefined).toBe(type !== 'rail');
      links.group.traverse((o) => {
        const m = (o as import('three').InstancedMesh).instanceMatrix;
        if (m) for (const v of m.array) expect(Number.isFinite(v)).toBe(true);
      });
      links.dispose();
    }
    expect(stepDelay(100) * 99 + 0.4).toBeLessThanOrEqual(3.001);
    mats.dispose();
  });

  it('previews the whole length', () => {
    const mats = makeMats();
    const links = new SeaLinks(mats);
    links.setPreview(FROM, TO, true, flat);
    expect(links.group.children.filter((c) => c.visible && c.children.length === 2).length).toBeGreaterThanOrEqual(13);
    links.dispose();
    mats.dispose();
  });
});

describe('traffic graph', () => {
  it('joins roads through a road or double bridge, not a rail or footbridge', () => {
    for (const [type, road, rail] of [
      ['road', 1, 2],
      ['double', 1, 1],
      ['rail', 2, 1],
      ['steel', 2, 2],
    ] as const) {
      const { ways, bridges } = crossing(type);
      expect(buildNetwork('road', ways, bridges, flat).comps.length, `${type} road`).toBe(road);
      expect(buildNetwork('rail', ways, bridges, flat).comps.length, `${type} rail`).toBe(rail);
    }
  });

  it('puts trains on the upper deck of a double bridge and gives a lone bridge traffic', () => {
    const bridges: NetBridge[] = [{ from: FROM, to: TO, type: 'double' }];
    const road = buildNetwork('road', [], bridges, flat);
    const rail = buildNetwork('rail', [], bridges, flat);
    expect(road.comps.length).toBe(1);
    expect(Math.max(...rail.nodes.map((n) => n.y)) - Math.max(...road.nodes.map((n) => n.y))).toBeGreaterThan(0.4);
  });

  it('marks nodes beside a Rail Station', () => {
    const net = buildNetwork('rail', [hex(0, 0), hex(1, 0), hex(2, 0)], [], flat, new Set([keyOf(1, -1)]));
    expect(net.nodes.filter((n) => n.station).length).toBeGreaterThan(0);
  });
});

describe('path following', () => {
  const net = buildNetwork('road', [hex(0, 0), hex(1, 0), hex(2, -1), hex(2, 0), hex(1, 1), hex(3, -1)], [], flat);
  const track = buildNetwork('rail', [hex(0, 0), hex(1, 0), hex(2, -1), hex(3, -1), hex(4, -1)], [], flat);

  it('drives for minutes without jumping or leaving the road', () => {
    const rng = mulberry32(3);
    for (const [network, lane, length] of [
      [net, 0.1, 0],
      [track, 0, 2.2],
    ] as const) {
      const r = spawnRider(network, 0, network.nodes[0].links[0], { lane, length, speed: 1 }, rng);
      const p = { x: 0, y: 0, z: 0 };
      let last = r.trail.at(r.s, { x: 0, y: 0, z: 0 });
      let turned = false;
      for (let i = 0; i < 6000; i++) {
        advance(network, r, 1 / 30, rng);
        turned ||= r.flip;
        // the engine stays the same part, so follow it rather than the leading end
        r.trail.at(r.flip ? r.s - r.length : r.s, p);
        expect(Number.isFinite(p.x + p.y + p.z)).toBe(true);
        expect(Math.hypot(p.x - last.x, p.z - last.z)).toBeLessThan(0.09);
        expect(Math.min(...network.nodes.map((n) => Math.hypot(n.x - p.x, n.z - p.z)))).toBeLessThan(1.1);
        expect(r.s - r.length).toBeGreaterThan(-0.05);
        last = { ...p };
      }
      if (!lane) expect(turned).toBe(true);
    }
  });

  it('keeps to the right of the road', () => {
    const straight = buildNetwork('road', [hex(0, 0), hex(1, 0), hex(2, 0)], [], flat);
    const r = spawnRider(straight, 0, 1, { lane: 0.1, length: 0, speed: 1 }, mulberry32(1));
    const p = r.trail.at(r.s, { x: 0, y: 0, z: 0 });
    // heading east (+x), the right-hand side is south (+z)
    expect(p.z).toBeGreaterThan(0.09);
  });
});

describe('maglev track', () => {
  it('runs level over land and sea and stops short of its end buildings', () => {
    const path = hexLineBetween(FROM, TO);
    const t = maglevTrack([FROM, ...path, TO], (k) => (k === keyOf(FROM.q, FROM.r) || k === keyOf(TO.q, TO.r) ? 0.4 : undefined), [
      { inset: 0.8, scale: 1.25 },
      { inset: 2.3, scale: 1 },
    ]);
    const p = { x: 0, y: 0, z: 0 };
    trackPoint(t, 0, p);
    expect(Math.hypot(p.x, p.z)).toBeCloseTo(0.8, 1);
    expect(p.y).toBeCloseTo(0.4 + maglevHeight(1.25), 3);
    trackPoint(t, t.length, p);
    const end = hexToWorld(TO.q, TO.r);
    expect(Math.hypot(p.x - end.x, p.z - end.z)).toBeCloseTo(2.3, 1);
    expect(p.y).toBeCloseTo(0.4 + maglevHeight(1), 3);
    trackPoint(t, t.length / 2, p);
    expect(p.y).toBeCloseTo(-0.25 + maglevHeight(1.25), 2);
    for (const v of t.pts) expect(Number.isFinite(v)).toBe(true);
  });

  it('copes with neighbouring buildings', () => {
    const t = maglevTrack([FROM, hex(1, 0)], flat, [
      { inset: 0.8, scale: 1.25 },
      { inset: 0.8, scale: 1.25 },
    ]);
    expect(t.length).toBeGreaterThan(0.2);
    for (const v of t.pts) expect(Number.isFinite(v)).toBe(true);
  });
});

describe('Transit', () => {
  const cell = (k: string): ReturnType<TransitScene['cell']> => {
    const [q, r] = k.split(',').map(Number);
    return { ...hexToWorld(q, r), topY: 0.4, lift: 0, sink: 0 };
  };
  const { ways, bridges } = crossing('double');
  const scene: TransitScene = {
    roads: ways,
    rails: [hex(-2, 1), hex(-1, 1), hex(0, 1)],
    tainted: [hex(1, -2)],
    bridges,
    maglevs: [{ id: 1, from: hex(0, -1), to: hex(6, -1), path: [0, 1, 2, 3, 4, 5, 6].map((q) => hex(q, -1)), powered: true }],
    building: (k) => (k === keyOf(-1, 2) ? 'railstation' : k === keyOf(0, -1) || k === keyOf(6, -1) ? 'habspire' : undefined),
    cell,
  };

  it('draws the network with traffic and no NaN, and is safe after disposal', () => {
    const mats = makeMats();
    const t = new Transit(mats);
    t.sync(scene);
    expect(t.traffic.cars).toBeGreaterThan(0);
    expect(t.traffic.trains).toBeGreaterThan(0);
    expect(t.traffic.maglevs).toBe(1);
    for (let i = 0; i < 400; i++) t.update(0.05, i * 0.05, i > 200 ? 1 : 0);
    let meshes = 0;
    t.group.traverse((o) => {
      const m = o as import('three').InstancedMesh;
      if (!m.isInstancedMesh) return;
      meshes++;
      for (const v of m.instanceMatrix.array.subarray(0, m.count * 16)) expect(Number.isFinite(v)).toBe(true);
    });
    expect(meshes).toBeGreaterThan(10);
    t.setGraphics({ meshDetail: 'low', shadows: 'off' });
    expect(t.traffic.cars).toBeLessThanOrEqual(10);
    // the same scene again changes nothing, a removed road does
    const before = t.group.children[0].children[0];
    t.sync(scene);
    expect(t.group.children[0].children[0]).toBe(before);
    t.sync({ ...scene, roads: [], bridges: [] });
    expect(t.traffic.cars).toBe(0);
    t.update(0.05, 30, 0);
    t.dispose();
    t.update(0.05, 31, 0);
    t.sync(scene);
    expect(t.group.children[0].children.length).toBe(0);
    mats.dispose();
  });
});

describe('both ways onto a double bridge', () => {
  const bridges: NetBridge[] = [{ from: FROM, to: TO, type: 'double' }];
  const keys = (list: Hex[]): string[] => list.map((h) => keyOf(h.q, h.r)).sort();
  const nets = (roads: Hex[], rails: Hex[], links = bridges) => {
    const over = flyoverEnds(links, roads, rails);
    return { over, road: buildNetwork('road', roads, links, flat, new Set(), over), rail: buildNetwork('rail', rails, links, flat, new Set(), over) };
  };
  const at = (net: ReturnType<typeof buildNetwork>, h: Hex) => net.nodes.find((n) => n.id === keyOf(h.q, h.r))!;
  const joined = (net: ReturnType<typeof buildNetwork>, a: Hex, b: Hex): void => {
    expect(at(net, a).comp).toBeGreaterThanOrEqual(0);
    expect(at(net, a).comp).toBe(at(net, b).comp);
  };
  const westRoad = [hex(-2, 0), hex(-1, 0)];
  const westRail = [hex(-2, 2), hex(-1, 1)];
  const eastRoad = [hex(10, 4), hex(9, 4)];
  const eastRail = [hex(8, 6), hex(8, 5)];
  /** Ground plus the upper deck: where the flyover runs. */
  const HIGH = 0.4 + 0.07 + 0.42;

  it('connects road to road and rail to rail, whatever is on the end hex', () => {
    for (const [name, onFrom, onTo] of [['road on the end', 'road', 'road'], ['rail on the end', 'rail', 'rail'], ['empty end', '', '']] as const) {
      const roads = [...westRoad, ...eastRoad, ...(onFrom === 'road' ? [FROM] : []), ...(onTo === 'road' ? [TO] : [])];
      const rails = [...westRail, ...eastRail, ...(onFrom === 'rail' ? [FROM] : []), ...(onTo === 'rail' ? [TO] : [])];
      // with rail on the end the road stops beside it, and the other way round
      const { over, road, rail } = nets(roads, rails);
      expect(keys(over), name).toEqual(keys([FROM, TO]));
      joined(road, hex(-2, 0), hex(10, 4));
      joined(rail, hex(-2, 2), hex(8, 6));
      for (const h of [FROM, TO]) {
        expect(at(road, h).y, name).toBeCloseTo(0.43);
        expect(at(rail, h).y, name).toBeCloseTo(HIGH);
      }
    }
  });

  it('leaves the single cases as they were', () => {
    for (const [roads, rails] of [
      [[...westRoad, FROM, TO, ...eastRoad], []],
      [[], [...westRail, FROM, TO, ...eastRail]],
      [[hex(-3, 0)], [hex(12, 4)]],
    ]) {
      const { over, road, rail } = nets(roads, rails);
      expect(over).toEqual([]);
      expect(road).toEqual(buildNetwork('road', roads, bridges, flat));
      expect(rail).toEqual(buildNetwork('rail', rails, bridges, flat));
    }
    // a building on the end, or another kind of bridge, changes nothing
    expect(flyoverEnds(bridges, [FROM], [hex(-1, 1)], (k) => k === keyOf(0, 0))).toEqual([]);
    expect(flyoverEnds([{ from: FROM, to: TO, type: 'road' }], [FROM], [hex(-1, 1)])).toEqual([]);
  });

  it('works where two double bridges meet on one hex', () => {
    const next = hex(16, 4);
    const chain: NetBridge[] = [...bridges, { from: TO, to: next, type: 'double' }];
    const { over, road, rail } = nets([...westRoad, FROM, TO, hex(17, 4)], [...westRail, hex(8, 5), hex(16, 5)], chain);
    expect(keys(over)).toEqual(keys([FROM, TO, next]));
    joined(road, hex(-2, 0), hex(17, 4));
    joined(rail, hex(-2, 2), hex(16, 5));
    joined(rail, hex(-2, 2), hex(8, 5));
  });

  it('sends trains and cars smoothly over, the train well above the road', () => {
    const rng = mulberry32(5);
    const { road, rail } = nets([...westRoad, FROM, ...eastRoad], [...westRail, ...eastRail, TO]);
    for (const [net, lane, length] of [[road, 0.1, 0], [rail, 0, 2]] as const) {
      const start = net.nodes.findIndex((n) => n.id === (lane ? '-2,0' : '-2,2'));
      const r = spawnRider(net, start, net.nodes[start].links[0], { lane, length, speed: 1 }, rng);
      let last = r.trail.at(r.s, { x: 0, y: 0, z: 0 });
      let crossed = 0;
      for (let i = 0; i < 4000; i++) {
        advance(net, r, 1 / 30, rng);
        const p = r.trail.at(r.flip ? r.s - r.length : r.s, { x: 0, y: 0, z: 0 });
        expect(Math.hypot(p.x - last.x, p.z - last.z)).toBeLessThan(0.09);
        expect(Math.abs(p.y - last.y)).toBeLessThan(0.03);
        expect(p.y).toBeGreaterThan(0.42);
        if (!lane) for (const h of [FROM, TO]) {
          const c = hexToWorld(h.q, h.r);
          if (Math.hypot(p.x - c.x, p.z - c.z) < 0.25) expect(p.y).toBeGreaterThan(HIGH - 0.08);
        }
        if (p.x > hexToWorld(TO.q, TO.r).x) crossed++;
        last = p;
      }
      expect(crossed).toBeGreaterThan(0);
    }
  });

  it('draws ramps with pillars and ends a lone track at the station', () => {
    const mats = makeMats();
    const t = new Transit(mats);
    const scene: TransitScene = {
      roads: [...westRoad, ...eastRoad], rails: [FROM, ...eastRail, TO], tainted: [], bridges, maglevs: [],
      building: (k) => (k === keyOf(-1, 1) ? 'railstation' : undefined),
      cell: (k) => {
        const [q, r] = k.split(',').map(Number);
        return { ...hexToWorld(q, r), topY: 0.4, lift: 0, sink: 0 };
      },
    };
    t.sync(scene);
    expect(t.traffic.trains).toBeGreaterThan(0);
    for (let i = 0; i < 200; i++) t.update(0.05, i * 0.05, 0);
    t.dispose();
    mats.dispose();
    const over = flyoverEnds(bridges, scene.roads, scene.rails);
    const rail = buildNetwork('rail', scene.rails, bridges, flat, new Set([keyOf(-1, 1)]), over);
    const end = rail.nodes.find((n) => n.id.startsWith(`${keyOf(0, 0)}|`))!;
    expect(end.y).toBeCloseTo(0.4 + 0.058);
    expect(rail.stubs.filter((s) => s.base && s.rise < -0.05).length).toBeGreaterThanOrEqual(2);
  });
});
