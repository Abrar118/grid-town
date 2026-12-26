import { describe, expect, it, vi } from 'vitest';
import {
  act, AGE_COST, BUILD_TABS, buildable, endTurn, guardOf, hasHospital, hasMaglevHub, hasTwinReactor, homesOf, isDamaged, isSheltered, JOBS, joyParts, landOf, newCampaign, outputAt, powerOf, routeTurns, seasonOf, unservedReactors, view, peopleView, whyNot,
  type Campaign,
} from '../src/campaign';
import { AGES } from '../src/core/data';
import { distance, key, neighbors } from '../src/core/hex';
import type { BuildingKind } from '../src/core/types';
import { resourcesHtml, noticesOf, townHtml } from '../src/ui/campaign/hud';
import { emptyForms, panelFor } from '../src/ui/campaign/panels';
import { cellTip } from '../src/ui/campaign/tip';

vi.hoisted(() => vi.stubGlobal('window', { addEventListener() {} }));

function setupNuclear(seed = 5): Campaign {
  const c = newCampaign(seed, 'normal');
  const me = c.factions[0];
  me.age = 6;
  me.store = { food: 200, wood: 500, goods: 300, coins: 400, ideas: 200 };
  for (const x of landOf(c, 0)) x.locked = false;
  return c;
}

function openLand(c: Campaign, f = 0, pred: (x: Campaign['cells'][string]) => boolean = () => true) {
  return landOf(c, f).find((x) => !x.building && (x.terrain === 'grass' || x.terrain === 'sand') && pred(x))!;
}

function put(c: Campaign, f: number, kind: BuildingKind, at: { q: number; r: number }, level: 1 | 2 | 3 = 1) {
  const k = key(at);
  c.cells[k] = { ...c.cells[k], islandId: f, locked: false, building: { kind, level, placedTurn: c.turn } };
  return k;
}

function staff(c: Campaign, f: number, at: string, count = 1): void {
  const idle = c.factions[f].people.filter((p) => p.duty.type === 'idle');
  for (let i = 0; i < count; i++) {
    const p = idle[i];
    if (p) p.duty = { type: 'work', at };
  }
}

describe('nuclear age data and tabs', () => {
  it('defines AGE_COST for all 7 ages and puts buildings in the right tabs', () => {
    expect(AGE_COST).toHaveLength(AGES.length);
    expect(AGES[6].id).toBe('nuclear');
    const tab = (id: string) => BUILD_TABS.find((t) => t.id === id)!.kinds;
    expect(tab('power')).toEqual(['coalplant', 'hydro', 'reactor', 'caskyard', 'vault', 'solar']);
    expect(tab('live')).toContain('habspire');
    expect(tab('live')).toContain('shelter');
    expect(tab('food')).toContain('skyfarm');
    expect(tab('money')).toContain('exchange');
    expect(tab('money')).toContain('maglevhub');
    expect(tab('learn')).toContain('isotopelab');
    expect(tab('learn')).not.toContain('solar');
  });

  it('never allows building megacity in Campaign', () => {
    const c = setupNuclear();
    expect(buildable(c, 0)).not.toContain('megacity');
    expect(JOBS.megacity.cost).toEqual({});
    const spot = openLand(c);
    expect(whyNot(c, 0, { type: 'build', kind: 'megacity', at: spot })).toBe('Not built in the campaign');
  });

  it('requires real costs and workers for reactor output', () => {
    expect(JOBS.reactor.cost.wood).toBeGreaterThanOrEqual(40);
    expect(JOBS.reactor.cost.goods).toBeGreaterThanOrEqual(20);
    expect(JOBS.reactor.cost.coins).toBeGreaterThanOrEqual(30);
    const c = setupNuclear();
    const coast = openLand(c, 0, (x) => neighbors(x).some((n) => !c.cells[key(n)]));
    const rk = put(c, 0, 'reactor', coast);
    expect(outputAt(c, rk)).toEqual({});
  });
});

describe('power per island', () => {
  it('computes made and used power, hides bar before any power building, and halves output and homes when short', () => {
    const c = setupNuclear();
    expect(powerOf(c, 0).active).toBe(false);
    expect(townHtml(c)).not.toContain('data-key="power"');

    const spot1 = openLand(c);
    const hab = put(c, 0, 'habspire', spot1, 1); // uses 2, homes 14
    const spot2 = openLand(c);
    const sky = put(c, 0, 'skyfarm', spot2, 1); // uses 2, food 9 per worker
    staff(c, 0, sky, 1);

    const pShort = powerOf(c, 0);
    expect(pShort.active).toBe(true);
    expect(pShort.made).toBe(0);
    expect(pShort.used).toBe(4);
    expect(pShort.short).toBe(true);

    const homesShort = homesOf(c, 0);
    const foodShort = outputAt(c, sky).food ?? 0;
    expect(townHtml(c)).toContain('Not enough power');
    expect(townHtml(c)).toContain('0/4');
    expect(noticesOf(c).some((n) => n.id === 'power')).toBe(true);
    expect(cellTip(c, hab, null)).toContain('Not enough power');
    expect(panelFor(c, { type: 'cell', key: hab }, emptyForms(), () => '')!.body).toContain('Not enough power');

    // Add a coal plant (+4 power) -> powered!
    const spot3 = openLand(c);
    put(c, 0, 'coalplant', spot3);
    const pOk = powerOf(c, 0);
    expect(pOk.made).toBe(4);
    expect(pOk.used).toBe(4);
    expect(pOk.short).toBe(false);
    expect(homesOf(c, 0) - homesShort).toBe(7); // 14 vs 7
    expect(outputAt(c, sky).food!).toBeGreaterThan(foodShort);
    expect(townHtml(c)).toContain('4/4');
    expect(townHtml(c)).not.toContain('Not enough power');

    // Hydro plant adds 1 per touching water/sea hex.
    const hydroSpot = openLand(c, 0, (x) => neighbors(x).some((n) => (c.cells[key(n)]?.terrain ?? 'water') === 'water'));
    const wet = neighbors(hydroSpot).filter((n) => (c.cells[key(n)]?.terrain ?? 'water') === 'water').length;
    put(c, 0, 'hydro', hydroSpot);
    expect(powerOf(c, 0).made).toBe(4 + wet);
  });

  it('always gives rivals enough power', () => {
    const c = setupNuclear();
    c.factions[1].age = 6;
    const spot = openLand(c, 1);
    const hab = put(c, 1, 'habspire', spot, 2); // uses 3, homes 20
    const before = homesOf(c, 1);
    expect(powerOf(c, 1).used).toBe(3);
    expect(powerOf(c, 1).made).toBe(0);
    expect(powerOf(c, 1).short).toBe(false);
    expect(before).toBeGreaterThanOrEqual(20);
    expect(c.cells[hab].building?.kind).toBe('habspire');
  });

  it('counts habspire as a home in peopleView', () => {
    const c = setupNuclear();
    put(c, 0, 'habspire', openLand(c));
    expect(peopleView(c).length).toBeGreaterThan(0);
    expect(view(c).cells).toBeTruthy();
  });
});

describe('waste, leaks, and shelters', () => {
  it('blocks removing storage while reactors need it, warns before a leak, and deducts joy', () => {
    const c = setupNuclear();
    const coast = openLand(c, 0, (x) => neighbors(x).some((n) => !c.cells[key(n)]));
    let r = act(c, { type: 'build', kind: 'reactor', at: coast });
    expect(r.c.log.some((e) => e.text.includes('no place for its waste'))).toBe(true);
    expect(powerOf(r.c, 0).unserved).toBe(1);
    expect(joyParts(r.c, 0).find((p) => p.label === 'Reactor waste')?.value).toBe(-6);
    expect(noticesOf(r.c).some((n) => n.id === 'waste')).toBe(true);

    const yardSpot = openLand(r.c);
    r = act(r.c, { type: 'build', kind: 'caskyard', at: yardSpot });
    expect(powerOf(r.c, 0).unserved).toBe(0);
    expect(whyNot(r.c, 0, { type: 'remove', at: yardSpot })).toBe('Your reactors need this for their waste');
    expect(joyParts(r.c, 0).find((p) => p.label === 'Reactor waste')).toBeUndefined();
  });

  it('leaks damage the reactor and touching buildings, emit news, and a Shelter protects', () => {
    const c = setupNuclear(12);
    const coast = openLand(c, 0, (x) => neighbors(x).some((n) => !c.cells[key(n)]));
    const rk = put(c, 0, 'reactor', coast);
    const adj = neighbors(coast).find((n) => c.cells[key(n)]?.islandId === 0 && !c.cells[key(n)].building && (c.cells[key(n)].terrain === 'grass' || c.cells[key(n)].terrain === 'sand'))!;
    const ak = put(c, 0, 'market', adj);
    staff(c, 0, ak, 1);

    // Run turns until a leak occurs (10% chance per turn). Keep turn = 1 so no rival raids burn the island.
    let d = c;
    let leaked = false;
    for (let i = 0; i < 120 && !leaked; i++) {
      d.turn = 1;
      const next = endTurn(d).c;
      if (isDamaged(next, rk)) {
        leaked = true;
        expect(isDamaged(next, ak)).toBe(true);
        expect(next.log.some((e) => e.text.includes('leaked'))).toBe(true);
      }
      d = next;
    }
    expect(leaked).toBe(true);

    // With a Shelter within 2 steps, no leak damage happens.
    const safe = setupNuclear(12);
    const coast2 = openLand(safe, 0, (x) => neighbors(x).some((n) => !safe.cells[key(n)]));
    const rk2 = put(safe, 0, 'reactor', coast2);
    const near = landOf(safe, 0).find((x) => !x.building && (x.terrain === 'grass' || x.terrain === 'sand') && distance(x, coast2) <= 2 && key(x) !== rk2)!;
    put(safe, 0, 'shelter', near);
    expect(isSheltered(safe, 0, coast2)).toBe(true);
    let s = safe;
    let stopped = false;
    for (let i = 0; i < 120; i++) {
      s.turn = 1;
      const next = endTurn(s).c;
      expect(isDamaged(next, rk2)).toBe(false);
      expect(next.log.some((e) => e.text.includes('leaked'))).toBe(false);
      if (next.log.some((e) => e.text.includes('stopped by the shelter'))) stopped = true;
      s = next;
    }
    expect(stopped).toBe(true);
    expect(unservedReactors(safe, 0)).toHaveLength(1);
  });

  it('gives +4 defence from a Shelter without workers', () => {
    const c = setupNuclear();
    const before = guardOf(c, 0);
    const sk = put(c, 0, 'shelter', openLand(c));
    expect(guardOf(c, 0) - before).toBe(Math.round(4 * (1 + 0.15 * c.factions[0].age)));
    expect(panelFor(c, { type: 'cell', key: sk }, emptyForms(), () => '')!.body).toContain('with no worker');
  });
});

describe('special nuclear building effects and saves', () => {
  it('cancels Winter joy loss only when a Twin Reactor is staffed', () => {
    const c = setupNuclear();
    c.turn = 16; // season 3 = Winter
    expect(seasonOf(c.turn)).toBe(3);
    expect(joyParts(c, 0).find((p) => p.label === 'Winter')?.value).toBe(-4);

    const coast = openLand(c, 0, (x) => neighbors(x).some((n) => !c.cells[key(n)]));
    const rk = put(c, 0, 'reactor', coast, 2);
    expect(hasTwinReactor(c, 0)).toBe(false);
    expect(joyParts(c, 0).find((p) => p.label === 'Winter')?.value).toBe(-4);

    staff(c, 0, rk, 1);
    expect(hasTwinReactor(c, 0)).toBe(true);
    expect(joyParts(c, 0).find((p) => p.label === 'Winter')).toBeUndefined();
  });

  it('lets a staffed Isotope Lab heal like a Hospital and a staffed Maglev Hub shorten trade trips', () => {
    const c = setupNuclear();
    expect(hasHospital(c, 0)).toBe(false);
    const lk = put(c, 0, 'isotopelab', openLand(c));
    expect(hasHospital(c, 0)).toBe(false);
    staff(c, 0, lk, 1);
    expect(hasHospital(c, 0)).toBe(true);

    const baseTurns = routeTurns(c, 0, 1);
    expect(hasMaglevHub(c, 0)).toBe(false);
    const mk = put(c, 0, 'maglevhub', openLand(c));
    expect(hasMaglevHub(c, 0)).toBe(false);
    staff(c, 0, mk, 1);
    expect(hasMaglevHub(c, 0)).toBe(true);
    expect(routeTurns(c, 0, 1)).toBe(Math.max(1, baseTurns - 1));
  });

  it('loads and advances old campaign saves cleanly', () => {
    let c = newCampaign(11, 'normal');
    for (let i = 0; i < 10; i++) c = endTurn(c).c;
    const saved = JSON.parse(JSON.stringify(c)) as Campaign;
    expect(resourcesHtml(saved)).toContain('res-food');
    expect(townHtml(saved)).not.toContain('data-key="power"');
    const a = endTurn(c).c;
    const b = endTurn(saved).c;
    expect(JSON.parse(JSON.stringify(a))).toEqual(JSON.parse(JSON.stringify(b)));
  });
});
