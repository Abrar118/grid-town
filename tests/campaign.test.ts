import { describe, expect, it } from 'vitest';
import {
  act, boatsView, buildingsOf, costOf, docksToward, endTurn, FACTION_LEADERS, homesOf, incomeOf, landOf, newCampaign, outputAt, peopleView, RESOURCES, slotsAt, soldiersOf, standing, view, whyNot, winChance, workersAt,
  type Campaign,
} from '../src/campaign';
import { key, neighbors } from '../src/core/hex';
import { play } from './campaign-bots';

/** Things that must hold in every campaign, every turn. */
function sane(c: Campaign): void {
  for (const f of c.factions) {
    for (const r of RESOURCES) expect(Number.isFinite(f.store[r]) && f.store[r] >= 0, `${r} of ${f.id} on turn ${c.turn}`).toBe(true);
    expect(f.people.length).toBeGreaterThanOrEqual(3);
    expect(f.joy).toBeGreaterThanOrEqual(0);
    expect(c.cells[f.hall].building).toBeTruthy();
    for (const p of f.people) {
      if (p.duty.type === 'work') expect(c.cells[p.duty.at].building && c.cells[p.duty.at].islandId === f.id, `${p.name} works somewhere real`).toBe(true);
      if (p.duty.type === 'sailor') expect(c.routes.some((r) => p.duty.type === 'sailor' && r.id === p.duty.route)).toBe(true);
      if (p.duty.type === 'away') expect(c.raids.some((r) => p.duty.type === 'away' && r.id === p.duty.raid)).toBe(true);
    }
    for (const x of buildingsOf(c, f.id)) expect(workersAt(c, key(x)).length).toBeLessThanOrEqual(slotsAt(c, key(x)));
    for (const o of f.war) expect(c.factions[o].war).toContain(f.id);
    for (const o of f.allies) {
      expect(c.factions[o].allies).toContain(f.id);
      expect(f.war).not.toContain(o);
    }
    if (f.overlord !== undefined) expect(c.factions[f.overlord].overlord).not.toBe(f.id);
  }
  const ids = c.factions.flatMap((f) => f.people.map((p) => p.id));
  expect(new Set(ids).size).toBe(ids.length);
}

describe('a new campaign', () => {
  it('gives every island a fair start, on any seed', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const c = newCampaign(seed, 'normal');
      expect(c.factions.map((f) => f.leader)).toEqual(FACTION_LEADERS);
      for (const f of c.factions) {
        const land = landOf(c, f.id);
        const free = land.filter((x) => !x.locked && !x.building && (x.terrain === 'grass' || x.terrain === 'sand'));
        expect(free.length, `free land, seed ${seed} island ${f.id}`).toBeGreaterThanOrEqual(8);
        expect(land.some((x) => x.terrain === 'forest') && land.some((x) => x.terrain === 'mountain') && land.some((x) => x.terrain === 'water')).toBe(true);
        expect(f.people).toHaveLength(6);
        for (let o = 0; o < 5; o++) if (o !== f.id) expect(docksToward(c, f.id, o).length).toBeGreaterThan(3);
      }
      // Islands never touch each other.
      for (const x of Object.values(c.cells)) for (const n of neighbors(x)) expect(c.cells[key(n)]?.islandId ?? x.islandId).toBe(x.islandId);
    }
  });

  it('is the same for the same seed', () => {
    expect(newCampaign(7, 'normal')).toEqual(newCampaign(7, 'normal'));
    expect(newCampaign(8, 'normal').cells).not.toEqual(newCampaign(7, 'normal').cells);
  });
});

describe('actions', () => {
  it('building costs wood, takes land and never changes the old state', () => {
    const c = newCampaign(3, 'normal');
    const at = landOf(c, 0).find((x) => !whyNot(c, 0, { type: 'build', kind: 'workshop', at: x }))!;
    const a = { type: 'build', kind: 'workshop', at: { q: at.q, r: at.r } } as const;
    const copy = structuredClone(c);
    const { c: d } = act(c, a);
    expect(c).toEqual(copy);
    expect(d.cells[key(at)].building?.kind).toBe('workshop');
    expect(d.factions[0].store.wood).toBe(c.factions[0].store.wood - costOf(c, 0, a).wood!);
    expect(whyNot(d, 0, a)).toBe('Something is already built there');
    expect(() => act(d, a)).toThrow('Something is already built there');
  });

  it('people work where they are sent, and work makes things', () => {
    const c = newCampaign(3, 'normal');
    const farm = key(buildingsOf(c, 0).find((x) => x.building!.kind === 'farm')!);
    expect(outputAt(c, farm)).toEqual({});
    const [a, b, third] = c.factions[0].people;
    let d = act(c, { type: 'assign', person: a.id, duty: { type: 'work', at: farm } }).c;
    d = act(d, { type: 'assign', person: b.id, duty: { type: 'work', at: farm } }).c;
    expect(outputAt(d, farm).food).toBeGreaterThan(2);
    expect(incomeOf(d, 0).food).toBeGreaterThan(incomeOf(c, 0).food);
    expect(whyNot(d, 0, { type: 'assign', person: third.id, duty: { type: 'work', at: farm } })).toBe('Every place there is taken');
  });

  it('offers only what can be paid for', () => {
    let c = newCampaign(5, 'normal');
    c.offers = [{ id: 99, from: 2, kind: 'tribute', amount: 500, text: '', options: [{ label: 'Pay', hint: '' }, { label: 'Refuse', hint: '' }] }];
    expect(whyNot(c, 0, { type: 'answer', offer: 99, option: 0 })).toBe('You do not have enough for that');
    c = act(c, { type: 'answer', offer: 99, option: 1 }).c;
    expect(c.offers).toHaveLength(0);
  });
});

describe('war', () => {
  /** Haven with an army and ships, next to a weak rival. */
  const armed = (): Campaign => {
    const c = newCampaign(4, 'normal');
    const me = c.factions[0];
    for (const p of me.people) p.duty = { type: 'soldier' };
    me.warships = 2;
    me.age = 3;
    return c;
  };

  it('more soldiers mean a better chance', () => {
    const c = armed();
    const p = [1, 3, 6].map((n) => winChance(c, 0, 1, n, 'shields'));
    expect(p[0]).toBeLessThan(p[2]);
    expect(p[2]).toBeGreaterThan(0.8);
    expect(winChance(c, 0, 1, 0, 'shields')).toBe(0);
  });

  it('a raid sails, fights and comes home; a taken island serves its new ruler', () => {
    let c = armed();
    const soldiers = soldiersOf(c, 0).map((p) => p.id);
    c = act(c, { type: 'raid', to: 1, aim: 'conquer', stance: 'shields', soldiers }).c;
    expect(standing(c, 0, 1)).toBe('war');
    expect(boatsView(c).some((b) => b.kind === 'warship' && b.at !== 0)).toBe(true);
    let fought = false;
    for (let i = 0; i < 8; i++) {
      const r = endTurn(c);
      c = r.c;
      sane(c);
      fought ||= r.events.some((e) => e.type === 'battle' && e.report.attacker === 0 && e.report.won);
    }
    expect(fought).toBe(true);
    expect(standing(c, 0, 1)).toBe('vassal');
    expect(c.raids.filter((r) => r.owner === 0)).toHaveLength(0);
    expect(c.factions[0].people.some((p) => p.duty.type === 'away')).toBe(false);
  });
});

describe('what the renderer gets', () => {
  it('shows everyone who is ashore exactly once', () => {
    const { c } = play(2, 'normal', 'warlord');
    const list = peopleView(c);
    const ashore = c.factions.flatMap((f) => f.people.filter((p) => p.duty.type !== 'away' && p.duty.type !== 'sailor'));
    expect(list.map((p) => p.id).sort()).toEqual(ashore.map((p) => p.id).sort());
    const v = view(c);
    for (const k of c.damaged) expect(v.cells[k].burning).toBeDefined();
    expect(v.connectedIslands).toHaveLength(5);
  });
});

describe('whole campaigns', () => {
  it('never break, whatever the player does', () => {
    for (const plan of ['idle', 'builder', 'friend', 'warlord'] as const) for (const seed of [1, 2]) {
      const p = play(seed, seed === 1 ? 'normal' : 'fierce', plan, sane);
      expect(p.c.phase).not.toBe('playing');
      expect(p.low).toBeGreaterThanOrEqual(3);
      expect(homesOf(p.c, 0)).toBeGreaterThan(0);
    }
  });

  it('go on the same way after saving and loading', () => {
    let c = newCampaign(9, 'normal');
    for (let i = 0; i < 25; i++) c = endTurn(c).c;
    const loaded = JSON.parse(JSON.stringify(c)) as Campaign;
    expect(JSON.parse(JSON.stringify(endTurn(loaded).c))).toEqual(JSON.parse(JSON.stringify(endTurn(c).c)));
  });

  it('are lost by doing nothing', () => {
    for (const s of [1, 2, 3]) expect(play(s, 'normal', 'idle').c.phase).toBe('lost');
  });
});
