// The side panel for whatever is selected. HTML strings only; lists.ts and island.ts hold the rest.
import { costOf, guardOf, isSheltered, outputAt, powerOf, slotsAt, spotBonus, unservedReactors, whyNot, workersAt } from '../../campaign';
import { BEACON_AGE, BEACON_PARTS, FACTION_LEADERS, JOBS, LEADERS, SOLDIERS_PER_SHIP, STANCES } from '../../campaign/data';
import type { Campaign, Person, Res, Stance } from '../../campaign/types';
import { AGES, BUILDINGS } from '../../core';
import { key as hexKey, neighbors } from '../../core/hex';
import { POWER, STORAGE } from '../../core/power';
import type { CellKey } from '../../core/types';
import { esc } from '../dom';
import { islandHtml } from './island';
import { faceIcon, jobIcon, stanceIcon, uiIcon } from './icons';
import { armyHtml, newsHtml, peopleHtml, tradeHtml } from './lists';
import { renderLeader } from './leaders';
import type { Selection } from './ui';
import { action, bestIdle, buildingName, button, dutyKind, dutyText, findPerson, freeSlots, hexOf, leaderOf, plus, resChips, stars, type Thumb } from './util';

/** Choices made inside a panel that have not been sent to the rules yet. */
export interface Forms {
  /** Building waiting for a second tap on Remove. */
  confirm: CellKey | null;
  give: Res;
  get: Res;
  /** Part of a rival's panel on show. */
  view: 'talk' | 'trade' | 'war' | 'about';
  /** The raid planner; 0 soldiers means as many as can go. */
  raid: { n: number; stance: Stance | null; aim: 'raid' | 'conquer' };
}
export const emptyForms = (): Forms => ({ confirm: null, give: 'wood', get: 'coins', view: 'talk', raid: { n: 0, stance: null, aim: 'raid' } });

export interface Panel {
  head: string;
  body: string;
}

export const header = (art: string, title: string, sub: string): string =>
  `<span class="gt-cp-part" data-key="art">${art}</span><div class="gt-cp-htext" data-key="text"><h2>${esc(title)}</h2><p>${sub}</p></div>` +
  `<button type="button" class="fr-close gt-cp-x" data-key="x" data-cmd="close" aria-label="Close panel">\u00d7</button>`;

export const section = (key: string, label: string, body: string): string => `<section class="gt-cp-sec" data-key="${key}">${label ? `<h3 class="gt-cp-sec-h">${esc(label)}</h3>` : ''}${body}</section>`;

export const pips = (done: number, of: number, label: string): string =>
  `<span class="gt-cp-pips" role="img" aria-label="${esc(label)}">${Array.from({ length: of }, (_, i) => `<i${i < done ? ' class="on"' : ''}></i>`).join('')}</span>`;

export function stanceRow(c: Campaign): string {
  const mine = c.factions[0].stance;
  const buttons = (Object.keys(STANCES) as Stance[])
    .map((s) => button({ label: STANCES[s].name, key: `guard-${s}`, action: { type: 'stance', stance: s }, pressed: s === mine, icon: stanceIcon(s, 22), title: STANCES[s].text, cls: 'gt-cp-stack' }))
    .join('');
  return `<div class="gt-cp-seg three">${buttons}</div><p class="gt-cp-note-text">${esc(STANCES[mine].text)}</p>`;
}

export function shipsHtml(c: Campaign, kinds: ('trader' | 'warship')[]): string {
  const ships = kinds.map((kind) => {
    const a = { type: 'ship' as const, kind };
    return { kind, a, why: whyNot(c, 0, a) };
  });
  const same = ships.length > 1 && ships.every((s) => s.why && s.why === ships[0].why) ? ships[0].why : null;
  const buttons = ships
    .map(({ kind, a, why }) =>
      (same ? button : action)({
        label: kind === 'trader' ? 'Build trader' : 'Build warship',
        key: `ship-${kind}`,
        action: a,
        why,
        cost: costOf(c, 0, a),
        store: c.factions[0].store,
        icon: uiIcon(kind === 'trader' ? 'ship' : 'warship', 20),
        title: kind === 'trader' ? 'Carries trade to another island.' : `Carries ${SOLDIERS_PER_SHIP} soldiers on a raid.`,
      }),
    )
    .join('');
  return `<div class="gt-cp-row2">${buttons}</div>${same ? `<p class="gt-cp-why">${esc(same)}</p>` : ''}`;
}

function slotsHtml(c: Campaign, key: CellKey): string {
  const workers = workersAt(c, key);
  const total = slotsAt(c, key);
  if (!total && !workers.length) return '';
  const b = c.cells[key].building!;
  const full = workers.map(
    (p: Person) =>
      `<button type="button" class="gt-cp-slot" data-key="slot-${p.id}" data-action="${esc(JSON.stringify({ type: 'assign', person: p.id, duty: { type: 'idle' } }))}" aria-label="Send ${esc(p.name)} home" title="Send ${esc(p.name)} home">${faceIcon(p.look, 40)}<span>${esc(p.name)}</span>${stars(p)}<i aria-hidden="true">\u00d7</i></button>`,
  );
  for (let i = workers.length; i < total; i++) {
    const next = bestIdle(c, b.kind, i - workers.length);
    const a = next && { type: 'assign', person: next.id, duty: { type: 'work', at: key } };
    const why = c.damaged.includes(key) ? 'Repair it first' : next ? '' : 'Nobody is free';
    full.push(
      `<button type="button" class="gt-cp-slot empty" data-key="empty-${i}"${a && !why ? ` data-action="${esc(JSON.stringify(a))}"` : ' aria-disabled="true"'} aria-label="${esc(why || `Put ${next!.name} to work here`)}" title="${esc(why || `Put ${next!.name} to work here`)}"><b aria-hidden="true">+</b><span>${why ? 'Empty' : esc(next!.name)}</span></button>`,
    );
  }
  const hint = workers.length < total && !bestIdle(c, b.kind) ? '<p class="gt-cp-note-text">Nobody is free. Build homes to bring more people.</p>' : '';
  return section('workers', `Workers ${workers.length} of ${total}`, `<div class="gt-cp-slots">${full.join('')}</div>${hint}`);
}

const bonusText = (bonus: number): string => (bonus > 0.001 ? `Good spot: +${Math.round(bonus * 100)}%` : bonus < -0.001 ? `Poor spot: \u2212${Math.round(-bonus * 100)}%` : 'Ordinary spot');

function buildingPanel(c: Campaign, key: CellKey, forms: Forms, thumb: Thumb): Panel {
  const b = c.cells[key].building!;
  const at = hexOf(key);
  const you = c.factions[0];
  const info = JOBS[b.kind];
  const level = b.level - 1;
  const damaged = c.damaged.includes(key);
  const art = thumb(b.kind, b.level);
  const head = header(
    `<span class="gt-cp-art">${art ? `<img src="${esc(art)}" alt="">` : ''}</span>`,
    buildingName(c, key),
    `Level ${b.level} \u00b7 ${bonusText(spotBonus(c, 0, b.kind, at))}`,
  );

  let body = '';
  if (damaged) {
    const a = { type: 'repair' as const, at };
    body += section('fire', '', `<p class="gt-cp-warn">Burnt or damaged. Nobody can work here until it is repaired.</p>${action({ label: 'Repair', key: 'repair', action: a, why: whyNot(c, 0, a), cost: costOf(c, 0, a), store: you.store })}`);
  }
  const power = powerOf(c, 0);
  const pInfo = POWER[b.kind];
  if (pInfo?.uses && power.short) {
    const what = info.homes && info.makes ? 'Makes and houses half' : info.homes ? 'Houses half' : 'Makes half';
    body += section('power', '', `<p class="gt-cp-warn">Not enough power. ${what} until you build more power.</p>`);
  }
  if (b.kind === 'reactor' && !damaged && unservedReactors(c, 0).some((x) => x.q === at.q && x.r === at.r)) {
    const safe = isSheltered(c, 0, at);
    const msg = safe
      ? 'No place for waste. Costs 6 joy. The Shelter nearby stops leaks.'
      : 'No place for waste. Costs 6 joy and can leak each turn. Build a Cask Yard, Deep Vault or Shelter.';
    body += section('waste', '', `<p class="gt-cp-warn">${msg}</p>`);
  }
  const facts: string[] = [];
  if (info.homes) facts.push(`Room for <b>${info.homes[level] ?? info.homes.at(-1)}</b> people`);
  if (info.joy) facts.push(`Joy <b>${plus(info.joy[level] ?? info.joy.at(-1)!)}</b>`);
  if (info.guard) facts.push(info.slots ? `Each guard adds <b>${info.guard}</b> defence` : `Adds <b>${info.guard}</b> defence with no worker`);
  if (pInfo?.makes) {
    const base = pInfo.makes[Math.min(b.level, pInfo.makes.length) - 1];
    const madePower = b.kind === 'hydro' ? base * neighbors(at).filter((n) => (c.cells[hexKey(n)]?.terrain ?? 'water') === 'water').length : base;
    facts.push(`Makes <b>${madePower}</b> power`);
  }
  if (pInfo?.uses) facts.push(`Uses <b>${pInfo.uses[Math.min(b.level, pInfo.uses.length) - 1]}</b> power`);
  if (STORAGE[b.kind]) facts.push(`Holds waste for <b>${STORAGE[b.kind]}</b> reactors`);
  if (b.kind === 'reactor' && b.level >= 2) facts.push('Stops Winter joy loss when staffed');
  if (b.kind === 'shelter') facts.push('Stops leaks within 2 steps');
  if (b.kind === 'isotopelab') facts.push('Wounds heal twice as fast when staffed');
  if (b.kind === 'maglevhub') facts.push('Trade trips take 1 less turn when staffed');
  const made = resChips(outputAt(c, key), true);
  if (info.makes) facts.unshift(made ? `<span class="gt-cp-made">Now: ${made}</span>` : 'Makes nothing until someone works here');
  body += section('now', '', `${facts.map((f) => `<p class="gt-cp-fact">${f}</p>`).join('')}<p class="gt-cp-note-text">${esc(info.text)}</p>`);
  body += slotsHtml(c, key);

  let row = '';
  if (b.level < BUILDINGS[b.kind].maxLevel) {
    const a = { type: 'improve' as const, at };
    row += action({ label: 'Improve', key: 'improve', action: a, why: whyNot(c, 0, a), cost: costOf(c, 0, a), store: you.store });
  }
  const remove = { type: 'remove' as const, at };
  const why = whyNot(c, 0, remove);
  const sure = forms.confirm === key;
  row += action({ label: sure ? 'Tap again to remove' : 'Remove', key: 'remove', cmd: 'remove', arg: key, why, cls: sure ? 'danger' : 'quiet' });
  body += section('acts', '', `<div class="gt-cp-row2">${row}</div>`);
  return { head, body };
}

function landPanel(c: Campaign, key: CellKey): Panel {
  const cell = c.cells[key];
  const names = { grass: 'Meadow', sand: 'Beach', forest: 'Forest', mountain: 'Hills', water: 'Water' };
  const head = header(uiIcon('home', 40), cell.locked ? 'Wild land' : 'Open land', names[cell.terrain]);
  if (cell.locked) {
    const a = { type: 'claim' as const, at: hexOf(key) };
    const why = whyNot(c, 0, a);
    return { head, body: section('claim', '', `<p class="gt-cp-note-text">Buy this land to build on it.</p>${action({ label: 'Buy land', key: 'claim', action: a, why, cost: costOf(c, 0, a), store: c.factions[0].store })}`) };
  }
  return { head, body: section('hint', '', '<p class="gt-cp-note-text">Pick a building below, then tap this hex.</p>') };
}

function hallPanel(c: Campaign): Panel {
  const you = c.factions[0];
  const head = header(`<span class="gt-cp-portrait" style="--c: ${LEADERS.you.css}">${renderLeader('you')}</span>`, 'Town Hall', `${esc(LEADERS.you.island)} \u00b7 ${esc(AGES[you.age].name)}`);
  let body = '';
  if (you.overlord !== undefined) {
    const a = { type: 'free' as const };
    body += section(
      'serve',
      '',
      `<p class="gt-cp-warn">You serve ${esc(leaderOf(c, you.overlord).name)} and pay tribute.</p>${action({ label: 'Buy freedom', key: 'free', action: a, why: whyNot(c, 0, a), cost: costOf(c, 0, a), store: you.store })}`,
    );
  }
  const made = resChips(outputAt(c, you.hall), true);
  if (made) body += section('now', '', `<p class="gt-cp-fact"><span class="gt-cp-made">Makes each turn: ${made}</span></p>`);
  body += slotsHtml(c, you.hall);
  body += section('ships', 'Ships', `<p class="gt-cp-fact">${uiIcon('ship', 18)} Traders <b>${you.traders}</b> ${uiIcon('warship', 18)} Warships <b>${you.warships}</b></p>${shipsHtml(c, ['trader', 'warship'])}`);
  body += section('guard', `Home guard \u00b7 strength ${Math.round(guardOf(c, 0))}`, stanceRow(c));
  const beacon = { type: 'beacon' as const };
  const parts = pips(you.beacon, BEACON_PARTS, `${you.beacon} of ${BEACON_PARTS} parts built`);
  body += section(
    'beacon',
    'The Great Beacon',
    `<p class="gt-cp-fact">${uiIcon('beacon', 22)} ${parts}</p>` +
      (you.age < BEACON_AGE
        ? `<p class="gt-cp-note-text">From the ${esc(AGES[BEACON_AGE].name)}. Finish all ${BEACON_PARTS} parts to win.</p>`
        : action({ label: 'Build a part', key: 'beacon', action: beacon, why: whyNot(c, 0, beacon), cost: costOf(c, 0, beacon), store: you.store })),
  );
  return { head, body };
}

function personPanel(c: Campaign, id: number): Panel | null {
  const found = findPerson(c, id);
  if (!found) return null;
  const { p, f } = found;
  const head = header(`<span class="gt-cp-portrait">${faceIcon(p.look, 56)}</span>`, p.name, `${jobIcon(dutyKind(c, p), 16)} ${esc(dutyText(c, p))}`);
  const trade = p.trade ? (p.trade === 'soldier' || p.trade === 'envoy' || p.trade === 'sailor' ? p.trade : (JOBS[p.trade].job ?? '').toLowerCase()) : '';
  let body = section('skill', '', `<p class="gt-cp-fact">Skill ${stars(p)}</p><p class="gt-cp-note-text">${trade ? `Practised as a ${esc(trade)}. A new trade starts from zero.` : 'No trade yet. Work makes people better.'}</p>`);
  if (f !== 0) return { head, body: body + section('their', '', `<p class="gt-cp-note-text">Lives in ${esc(leaderOf(c, f).island)}.</p>`) };
  if (p.duty.type === 'away') return { head, body: body + section('away', '', '<p class="gt-cp-note-text">At sea. Back when the raid is over.</p>') };

  const here = p.duty.type === 'work' ? p.duty.at : '';
  const jobs = Object.keys(c.cells)
    .filter((k) => {
      const cell = c.cells[k];
      return cell.islandId === 0 && cell.building && k !== here && !c.damaged.includes(k) && JOBS[cell.building.kind].job && freeSlots(c, k) > 0;
    })
    .map((k) => ({ k, kind: c.cells[k].building!.kind, bonus: spotBonus(c, 0, c.cells[k].building!.kind, hexOf(k)) }))
    .sort((a, b) => Number(b.kind === p.trade) - Number(a.kind === p.trade) || b.bonus - a.bonus)
    .map(({ k, kind, bonus }) => {
      const info = JOBS[kind];
      const made = Object.fromEntries(Object.entries(info.makes ?? {}).map(([r, v]) => [r, v * (1 + bonus)]));
      const gain = resChips(made, true) || (info.guard ? `+${info.guard} defence` : '');
      const a = { type: 'assign' as const, person: p.id, duty: { type: 'work' as const, at: k } };
      const why = whyNot(c, 0, a);
      return `<button type="button" class="gt-cp-item" data-key="job-${k}"${why ? ' aria-disabled="true"' : ` data-action="${esc(JSON.stringify(a))}"`} title="${esc(why ?? '')}">${jobIcon(kind, 26)}<span><b>${esc(info.job!)}</b><small>${esc(buildingName(c, k))}${kind === p.trade ? ' \u00b7 knows this work' : ''}</small></span><em>${gain}</em></button>`;
    });
  body += section('jobs', 'Work at', jobs.length ? `<div class="gt-cp-list">${jobs.join('')}</div>` : '<p class="gt-cp-note-text">No free jobs. Build something new.</p>');

  let other = '';
  if (p.duty.type !== 'soldier') {
    const a = { type: 'assign' as const, person: p.id, duty: { type: 'soldier' as const } };
    other += action({ label: 'Become a soldier', key: 'soldier', action: a, why: whyNot(c, 0, a), cost: costOf(c, 0, a), store: c.factions[0].store, icon: jobIcon('soldier', 20) });
  }
  if (p.duty.type !== 'idle') other += action({ label: 'Rest', key: 'rest', action: { type: 'assign', person: p.id, duty: { type: 'idle' } }, icon: jobIcon('idle', 20) });
  body += section('other', 'Or', `<div class="gt-cp-col">${other}</div>`);

  const envoys = FACTION_LEADERS.map((l, to) => ({ l, to }))
    .filter(({ to }) => to !== 0 && !(p.duty.type === 'envoy' && p.duty.to === to))
    .map(({ l, to }) => {
      const a = { type: 'assign' as const, person: p.id, duty: { type: 'envoy' as const, to } };
      return action({ label: LEADERS[l].island, key: `envoy-${to}`, action: a, why: whyNot(c, 0, a), cls: 'gt-cp-envoy', aria: `Send as envoy to ${LEADERS[l].island}`, icon: `<i style="background:${LEADERS[l].css}"></i>` });
    })
    .join('');
  body += section('envoy', 'Go as envoy to', `<div class="gt-cp-grid2">${envoys}</div><p class="gt-cp-note-text">An envoy makes friends and counts their army.</p>`);
  return { head, body };
}

export function panelFor(c: Campaign, sel: Selection, forms: Forms, thumb: Thumb): Panel | null {
  if (!sel) return null;
  switch (sel.type) {
    case 'cell': {
      const cell = c.cells[sel.key];
      if (!cell) return null;
      const isle = cell.islandId ?? 0;
      if (isle !== 0) return islandHtml(c, isle, forms);
      if (sel.key === c.factions[0].hall) return hallPanel(c);
      return cell.building ? buildingPanel(c, sel.key, forms, thumb) : landPanel(c, sel.key);
    }
    case 'person':
      return personPanel(c, sel.id);
    case 'island':
      return sel.id === 0 ? hallPanel(c) : islandHtml(c, sel.id, forms);
    case 'panel':
      return { people: peopleHtml, trade: tradeHtml, army: armyHtml, news: newsHtml }[sel.id](c);
  }
}
