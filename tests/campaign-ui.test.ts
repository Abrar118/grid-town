import { describe, expect, it, vi } from 'vitest';
import { act, newCampaign } from '../src/campaign';
import type { Campaign } from '../src/campaign/types';
import { battleHtml, overHtml, ranking, setupHtml, stanceVerdict } from '../src/ui/campaign/dialogs';
import { buildCards, cardsHtml, noticesOf, resourcesHtml, runsOut, tabOf } from '../src/ui/campaign/hud';
import { groupPeople } from '../src/ui/campaign/lists';
import { emptyForms, panelFor } from '../src/ui/campaign/panels';
import { pinsOf } from '../src/ui/campaign/pins';
import { cellTip } from '../src/ui/campaign/tip';

// No DOM here: dom.ts only needs window.addEventListener when it loads.
vi.hoisted(() => vi.stubGlobal('window', { addEventListener() {} }));

const fresh = (): Campaign => newCampaign(7, 'normal');
const thumb = (): string => '';
const farmOf = (c: Campaign): string => Object.keys(c.cells).find((k) => c.cells[k].islandId === 0 && c.cells[k].building?.kind === 'farm')!;

describe('campaign screens', () => {
  it('marks a stock that will run out', () => {
    expect([runsOut(10, -2), runsOut(3, -5), runsOut(10, 1)]).toEqual([5, 0, null]);
    const c = fresh();
    c.factions[0].store.food = 2;
    expect(resourcesHtml(c)).toContain('gt-cp-r low" data-key="res-food"');
    expect(noticesOf(c).map((n) => n.id)).toContain('food');
  });

  it('points each notice at its fix', () => {
    const c = fresh();
    c.damaged = [farmOf(c)];
    c.factions[0].store.ideas = 99;
    c.raids.push({ id: 90, owner: 2, to: 0, aim: 'raid', stance: 'charge', soldiers: [], ships: 1, left: 2, turns: 2 });
    const notes = noticesOf(c);
    expect(notes.find((n) => n.id === 'fire')!.select).toEqual({ type: 'cell', key: farmOf(c) });
    expect(notes.find((n) => n.id === 'raid')!.text).toBe('Ironhold ships: 2 turns away');
    expect(notes.find((n) => n.id === 'age')!.age).toBe(true);
    expect(notes.find((n) => n.id === 'idle')!.select).toEqual({ type: 'panel', id: 'people' });
  });

  it('greys build cards that cost too much and says why', () => {
    const c = fresh();
    c.factions[0].store.wood = 0;
    const tab = tabOf('farm');
    expect(buildCards(c, tab)).toContain('farm');
    expect(cardsHtml(c, tab, null, thumb)).toMatch(/data-arg="farm" aria-pressed="false" aria-disabled="true".*Need 6 wood more/);
  });

  it('escapes names and offers actions the rules accept', () => {
    const c = fresh();
    const p = c.factions[0].people[0];
    p.name = '<img onerror=x>';
    const view = panelFor(c, { type: 'person', id: p.id }, emptyForms(), thumb)!;
    expect(view.head + view.body).not.toContain('<img onerror');
    const sent = [...view.body.matchAll(/data-action="([^"]+)"/g)].map((m) => JSON.parse(m[1].replace(/&quot;/g, '"')));
    expect(sent.length).toBeGreaterThan(0);
    for (const a of sent) expect(act(c, a).c).not.toBe(c);
  });

  it('fills empty worker places with an idle person, and pins them on the map', () => {
    const c = fresh();
    const key = farmOf(c);
    const view = panelFor(c, { type: 'cell', key }, emptyForms(), thumb)!;
    expect(view.body).toContain('Workers 0 of 2');
    expect(view.body).toContain(`&quot;at&quot;:&quot;${key}&quot;`);
    expect(pinsOf(c).map((x) => x.key)).toContain(`job-${key}`);
    expect(pinsOf(c).filter((x) => x.cmd === 'island')).toHaveLength(5);
  });

  it('shows one part of a rival at a time and hides their army until counted', () => {
    const c = fresh();
    const forms = emptyForms();
    const at = () => panelFor(c, { type: 'island', id: 2 }, forms, thumb)!.body;
    expect(at()).toContain('Send a gift');
    forms.view = 'war';
    expect(at()).toContain('You have no soldiers at home');
    forms.view = 'about';
    expect(at()).toContain('Unknown');
    c.factions[0].people.slice(0, 4).forEach((p) => (p.duty = { type: 'soldier' }));
    c.factions[0].warships = 1;
    forms.view = 'war';
    expect(at()).toContain('chance to win');
    expect(at()).toContain('max="4"');
  });

  it('lists people without work first', () => {
    const c = fresh();
    c.factions[0].people[5].duty = { type: 'soldier' };
    expect(groupPeople(c).map((g) => g.name)).toEqual(['No work', 'Soldiers']);
  });

  it('writes the setup, battle and end cards', () => {
    expect(setupHtml(null)).not.toContain('data-pick="continue"');
    expect(setupHtml('Turn <3')).toContain('Turn &lt;3');
    expect(stanceVerdict('archers', 'shields')).toContain('attackers had the edge');
    expect(stanceVerdict('archers', 'charge')).toContain('defenders had the edge');
    const c = fresh();
    const report = { attacker: 2, defender: 0, aim: 'raid' as const, at: { q: 0, r: 0 }, attackers: 3, defenders: 0, guard: 3, attackerStance: 'charge' as const, defenderStance: 'shields' as const, rounds: [], won: true, loot: { wood: 4 } };
    expect(battleHtml(c, report)).toContain('Defeat');
    c.phase = 'won';
    c.outcome = 'points';
    expect(ranking(c)).toHaveLength(5);
    expect(overHtml(c)).toContain('data-pick="again"');
  });

  it('says on the map whether a building fits a hex', () => {
    const c = fresh();
    expect(cellTip(c, farmOf(c), null)).toContain('Workers 0 of 2');
    expect(cellTip(c, farmOf(c), 'cottage')).toContain('already built');
  });
});
