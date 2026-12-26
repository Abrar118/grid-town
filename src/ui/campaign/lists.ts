// The four list panels: People, Trade, Army and News.
import { costOf, freeTraders, freeWarships, guardOf, homesOf, price, shipSlots, soldiersOf, whyNot } from '../../campaign';
import { FACTION_LEADERS, JOBS, LEADERS, RES_NAMES } from '../../campaign/data';
import type { Action, Campaign, Person } from '../../campaign/types';
import { esc } from '../dom';
import { faceIcon, jobIcon, resIcon, uiIcon } from './icons';
import { renderLeader } from './leaders';
import { header, section, shipsHtml, stanceRow, type Panel } from './panels';
import { action, bestIdle, button, dutyKind, dutyText, idlePeople, leaderOf, plural, resText, stars } from './util';

const personRow = (c: Campaign, p: Person): string =>
  `<button type="button" class="gt-cp-item" data-key="p${p.id}" data-cmd="person" data-arg="${p.id}">${faceIcon(p.look, 30)}<span><b>${esc(p.name)}</b><small>${esc(dutyText(c, p))}</small></span><em>${jobIcon(dutyKind(c, p), 18)}${stars(p)}</em></button>`;

/** Idle first, then workers by job, then everyone else. */
export function groupPeople(c: Campaign): { name: string; people: Person[] }[] {
  const groups = new Map<string, { rank: number; people: Person[] }>();
  for (const p of c.factions[0].people) {
    let name = 'No work';
    let rank = 0;
    const d = p.duty;
    if (p.hurt) [name, rank] = ['Hurt', 7];
    else if (d.type === 'work') {
      const b = c.cells[d.at]?.building;
      [name, rank] = [`${(b && JOBS[b.kind].job) || 'Worker'}s`, 1];
    } else if (d.type === 'soldier') [name, rank] = ['Soldiers', 2];
    else if (d.type === 'sailor') [name, rank] = ['Sailors', 3];
    else if (d.type === 'envoy') [name, rank] = ['Envoys', 4];
    else if (d.type === 'away') [name, rank] = ['At sea', 5];
    const g = groups.get(name) ?? { rank, people: [] };
    g.people.push(p);
    groups.set(name, g);
  }
  return [...groups].sort((a, b) => a[1].rank - b[1].rank || a[0].localeCompare(b[0])).map(([name, g]) => ({ name, people: g.people }));
}

export function peopleHtml(c: Campaign): Panel {
  const you = c.factions[0];
  const idle = idlePeople(c).length;
  const auto: Action = { type: 'autoAssign' };
  const head = header(uiIcon('people', 40), 'Your people', `${plural(you.people.length, 'person', 'people')}, room for ${homesOf(c, 0)}`);
  let body = section('auto', '', action({ label: 'Let them choose', key: 'auto', action: auto, why: idle ? whyNot(c, 0, auto) : 'Everyone has work', icon: jobIcon('idle', 20), cls: 'go' }));
  for (const g of groupPeople(c)) body += section(`g-${g.name}`, `${g.name} \u00b7 ${g.people.length}`, `<div class="gt-cp-list">${g.people.map((p) => personRow(c, p)).join('')}</div>`);
  return { head, body };
}

const islandRows = (key: string, text: (f: number) => string): string =>
  `<div class="gt-cp-list">${FACTION_LEADERS.map((l, f) => ({ l, f }))
    .filter(({ f }) => f !== 0)
    .map(
      ({ l, f }) =>
        `<button type="button" class="gt-cp-item" data-key="${key}-${f}" data-cmd="${key}" data-arg="${f}"><span class="gt-cp-mini" style="--c: ${LEADERS[l].css}">${renderLeader(l)}</span><span><b>${esc(LEADERS[l].island)}</b><small>${text(f)}</small></span><em aria-hidden="true">\u203a</em></button>`,
    )
    .join('')}</div>`;

export function tradeHtml(c: Campaign): Panel {
  const you = c.factions[0];
  const head = header(uiIcon('ship', 40), 'Trade', `${freeTraders(c, 0)} of ${plural(you.traders, 'trader')} free \u00b7 ${plural(shipSlots(c, 0), 'ship berth')}`);
  const routes = c.routes
    .filter((r) => r.owner === 0)
    .map((r) => {
      const deal = price(c, 0, r.to, r.give, r.get);
      return (
        `<div class="gt-cp-route" data-key="route-${r.id}"><div><b>${esc(leaderOf(c, r.to).island)}</b>` +
        `<p>${resIcon(r.give, 18)} ${resText(r.give, deal.give)} \u2192 ${resIcon(r.get, 18)} ${resText(r.get, deal.get)}</p>` +
        `<small>Next cargo in ${plural(r.due, 'turn')} \u00b7 ${plural(r.trips, 'trip')}</small></div>` +
        button({ label: 'Call home', key: `end-${r.id}`, action: { type: 'endRoute', id: r.id }, cls: 'quiet' }) +
        '</div>'
      );
    })
    .join('');
  const body =
    section('routes', 'Ships out', routes || '<p class="gt-cp-note-text">No ships are out. Pick an island below to trade with.</p>') +
    section('build', '', shipsHtml(c, ['trader'])) +
    section('isles', 'Islands', islandRows('island', (f) => `Wants ${RES_NAMES[c.factions[f].wants].toLowerCase()} \u00b7 sells ${RES_NAMES[c.factions[f].sells].toLowerCase()}`));
  return { head, body };
}

export function armyHtml(c: Campaign): Panel {
  const you = c.factions[0];
  const soldiers = soldiersOf(c, 0);
  const head = header(uiIcon('sword', 40), 'Army', `${plural(soldiers.length, 'soldier')} ready \u00b7 guard ${Math.round(guardOf(c, 0))}`);
  const sea = c.raids
    .filter((r) => r.owner === 0 || r.to === 0)
    .map((r) => {
      const mine = r.owner === 0;
      const text = mine
        ? r.returning
          ? `Coming home from ${esc(leaderOf(c, r.to).island)}`
          : `Sailing to ${esc(leaderOf(c, r.to).island)}`
        : r.returning
          ? `${esc(leaderOf(c, r.owner).island)} ships are leaving`
          : `${esc(leaderOf(c, r.owner).island)} attacks you`;
      return `<div class="gt-cp-route${!mine && !r.returning ? ' foe' : ''}" data-key="raid-${r.id}"><div><b>${text}</b><small>${plural(r.soldiers.length, 'soldier')} \u00b7 ${plural(r.left, 'turn')} left</small></div>${uiIcon('warship', 24)}</div>`;
    })
    .join('');
  const next = bestIdle(c, 'soldier');
  const train: Action = { type: 'assign', person: next?.id ?? -1, duty: { type: 'soldier' } };
  let body = sea ? section('sea', 'At sea', sea) : '';
  body += section(
    'soldiers',
    'Soldiers',
    `${soldiers.length ? `<div class="gt-cp-list">${soldiers.map((p) => personRow(c, p)).join('')}</div>` : '<p class="gt-cp-note-text">No soldiers at home.</p>'}` +
      action({ label: next ? `Make ${next.name} a soldier` : 'Train a soldier', key: 'train', action: train, why: next ? whyNot(c, 0, train) : 'Nobody is free', cost: costOf(c, 0, train), store: you.store, icon: jobIcon('soldier', 20) }),
  );
  body += section('ships', 'Warships', `<p class="gt-cp-fact">${uiIcon('warship', 18)} <b>${freeWarships(c, 0)}</b> of ${you.warships} free. Each carries 4 soldiers.</p>${shipsHtml(c, ['warship'])}`);
  body += section('guard', 'Home guard', stanceRow(c));
  body += section('targets', 'Raid an island', islandRows('target', (f) => `Plan a raid on ${esc(leaderOf(c, f).name)}`));
  return { head, body };
}

export function newsHtml(c: Campaign): Panel {
  const head = header(uiIcon('news', 40), 'News', 'What happened on the sea');
  const items = [...c.log]
    .reverse()
    .map(
      (e, i) =>
        `<li class="${e.tone}" data-key="n${c.log.length - i}"><i style="background: ${e.about === undefined ? '#8a7a60' : leaderOf(c, e.about).css}"></i><span class="gt-label">Turn ${e.turn}</span><p>${esc(e.text)}</p></li>`,
    )
    .join('');
  return { head, body: section('log', '', items ? `<ul class="gt-cp-news">${items}</ul>` : '<p class="gt-cp-note-text">Nothing has happened yet.</p>') };
}
