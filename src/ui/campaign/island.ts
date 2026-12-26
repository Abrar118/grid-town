// A rival island: who they are, how they feel, and everything you can do to them.
import { guardOf, knows, price, raidTurns, routeTurns, scoreOf, soldiersOf, freeWarships, whyNot, winChance } from '../../campaign';
import { giftSize } from '../../campaign/rules';
import { BEACON_PARTS, CARGO, RES_NAMES, SOLDIERS_PER_SHIP, STANCES } from '../../campaign/data';
import type { Action, Campaign, FactionId, Res, Stance } from '../../campaign/types';
import { AGES } from '../../core';
import { esc } from '../dom';
import { STANDING_TEXT, standingIcon, standingOf, type Standing } from './hud';
import { jobIcon, resIcon, stanceIcon, uiIcon } from './icons';
import { renderLeader } from './leaders';
import { header, pips, section, type Forms, type Panel } from './panels';
import { action, bestIdle, button, leaderOf, plural, raiders, resText } from './util';

/** A rough word for an army you cannot count. */
export const roughArmy = (n: number): string => (n <= 0 ? 'No soldiers seen' : n <= 2 ? 'A few soldiers' : n <= 6 ? 'Some soldiers' : 'Many soldiers');

function talkHtml(c: Campaign, f: FactionId, st: Standing): string {
  const gifts = CARGO.map((res) => {
    const a: Action = { type: 'gift', to: f, res };
    return { res, a, why: whyNot(c, 0, a) };
  });
  const same = gifts.every((g) => g.why && g.why === gifts[0].why) ? gifts[0].why : null;
  const giftRow = gifts
    .map(({ res, a, why }) =>
      button({ label: `${giftSize(res)}`, key: `gift-${res}`, action: a, why, icon: resIcon(res, 20), aria: `Send ${resText(res, giftSize(res))} as a gift`, title: `Send ${resText(res, giftSize(res))}`, cls: 'gt-cp-stack' }),
    )
    .join('');
  const talk = (type: 'ally' | 'demand' | 'war' | 'peace', label: string, cls = ''): string => {
    const a: Action = { type, to: f };
    return action({ label, key: type, action: a, why: whyNot(c, 0, a), cls });
  };
  return section(
    'talk',
    'Send a gift',
    `<div class="gt-cp-seg four">${giftRow}</div>${same ? `<p class="gt-cp-why">${esc(same)}</p>` : ''}` +
      `<div class="gt-cp-col">${st === 'ally' ? '' : talk('ally', 'Offer alliance')}${talk('demand', 'Demand tribute')}${st === 'war' ? talk('peace', 'Offer peace') : talk('war', 'Declare war', 'quiet')}</div>`,
  );
}

function tradeForm(c: Campaign, f: FactionId, forms: Forms): string {
  const { give, get } = forms;
  const picker = (which: 'give' | 'get', on: Res): string =>
    `<div class="gt-cp-pick" data-key="${which}"><span>${which === 'give' ? 'Give' : 'Get'}</span><div class="gt-cp-seg four">${CARGO.map((r) =>
      button({ label: RES_NAMES[r], key: `${which}-${r}`, cmd: which, arg: r, pressed: r === on, icon: resIcon(r, 20), cls: 'gt-cp-stack' }),
    ).join('')}</div></div>`;
  const a: Action = { type: 'route', to: f, give, get };
  const why = give === get ? 'Pick two different things' : whyNot(c, 0, a);
  const deal = give === get ? null : price(c, 0, f, give, get);
  const line = deal ? `<p class="gt-cp-deal" data-key="deal">${resIcon(give, 20)} <b>${resText(give, deal.give)}</b> <span aria-label="for">\u2192</span> ${resIcon(get, 20)} <b>${resText(get, deal.get)}</b><small>every ${plural(routeTurns(c, 0, f), 'turn')}, until you call the ship home</small></p>` : '';
  return section('trade', 'Trade', picker('give', give) + picker('get', get) + line + action({ label: 'Set up trade', key: 'route', action: a, why, icon: uiIcon('ship', 20) }));
}

function raidForm(c: Campaign, f: FactionId, forms: Forms): string {
  const form = forms.raid;
  const stance = form.stance ?? c.factions[0].stance;
  const all = raiders(c);
  const ships = freeWarships(c, 0);
  const max = Math.min(all.length, ships * SOLDIERS_PER_SHIP);
  if (!max) {
    const why = !all.length ? 'You have no soldiers at home. Pick a person and make them a soldier.' : 'You need a free warship.';
    return section('raid', 'Plan a raid', `<p class="gt-cp-warn">${why}</p>${button({ label: 'Open Army', key: 'toarmy', cmd: 'panel', arg: 'army', icon: jobIcon('soldier', 20) })}`);
  }
  const n = Math.max(1, Math.min(max, form.n || max));
  const soldiers = all.slice(0, n).map((p) => p.id);
  const a: Action = { type: 'raid', to: f, aim: form.aim, stance, soldiers };
  const chance = Math.round(winChance(c, 0, f, n, stance) * 100);
  const stanceButtons = (Object.keys(STANCES) as Stance[])
    .map((s) => button({ label: STANCES[s].name, key: `stance-${s}`, cmd: 'stance', arg: s, pressed: s === stance, icon: stanceIcon(s, 22), title: STANCES[s].text, cls: 'gt-cp-stack' }))
    .join('');
  const aims = (['raid', 'conquer'] as const)
    .map((aim) => button({ label: aim === 'raid' ? 'Raid' : 'Conquer', key: `aim-${aim}`, cmd: 'aim', arg: aim, pressed: aim === form.aim, title: aim === 'raid' ? 'Grab goods and sail home.' : 'Beat them and they pay you tribute.' }))
    .join('');
  return section(
    'raid',
    'Plan a raid',
    `<label class="gt-cp-range" data-key="range"><span>Soldiers <b>${n}</b> of ${max}</span><input type="range" class="fr-slider" min="1" max="${max}" step="1" value="${n}" data-key="count" data-input="count" style="--fill:${Math.round(((n - 1) / Math.max(1, max - 1)) * 100)}%"></label>` +
      `<div class="gt-cp-seg three" data-key="stances">${stanceButtons}</div><p class="gt-cp-note-text" data-key="stext">${esc(STANCES[stance].text)}</p>` +
      `<div class="gt-cp-seg two" data-key="aims">${aims}</div>` +
      `<p class="gt-cp-chance ${chance >= 60 ? 'good' : chance >= 40 ? '' : 'bad'}" data-key="chance"><b>${chance}%</b> chance to win<small>There in ${plural(raidTurns(c, 0, f), 'turn')}</small></p>` +
      action({ label: 'Launch', key: 'launch', action: a, why: whyNot(c, 0, a), icon: uiIcon('warship', 20), cls: 'go gt-cp-launch' }),
  );
}

const seasonLine = (c: Campaign, f: FactionId): string => {
  const { wants, sells } = c.factions[f];
  return `<p class="gt-cp-fact">Wants ${resIcon(wants, 18)} <b>${RES_NAMES[wants]}</b> <span class="gt-cp-sep"></span> Sells ${resIcon(sells, 18)} <b>${RES_NAMES[sells]}</b> cheaply</p>`;
};

const VIEWS = [
  ['talk', 'Talk'],
  ['trade', 'Trade'],
  ['war', 'War'],
  ['about', 'About'],
] as const;

function aboutHtml(c: Campaign, f: FactionId): string {
  const them = c.factions[f];
  const open = knows(c, f);
  const count = soldiersOf(c, f).length;
  const envoy = !open ? bestIdle(c, 'envoy') : null;
  const send: Action | null = envoy ? { type: 'assign', person: envoy.id, duty: { type: 'envoy', to: f } } : null;
  const fact = (icon: string, label: string, value: string): string => `<div><dt>${icon}${label}</dt><dd>${value}</dd></div>`;
  return section(
    'strength',
    'Their island',
    `<p class="gt-cp-note-text">${esc(leaderOf(c, f).text)}</p>` +
      (them.overlord !== undefined && them.overlord !== 0 ? `<p class="gt-cp-note-text">Serves ${esc(leaderOf(c, them.overlord).name)}.</p>` : '') +
      '<dl class="gt-cp-facts">' +
      fact(uiIcon('sword', 16), 'Army', open ? plural(count, 'soldier') : roughArmy(count)) +
      fact(uiIcon('guard', 16), 'Guard', open ? `${Math.round(guardOf(c, f))}` : 'Unknown') +
      fact(uiIcon('people', 16), 'People', `${them.people.length}`) +
      fact(uiIcon('age', 16), 'Age', esc(AGES[them.age].name)) +
      fact(uiIcon('turn', 16), 'Points', `${Math.round(scoreOf(c, f))}`) +
      fact(uiIcon('beacon', 16), 'Beacon', pips(them.beacon, BEACON_PARTS, `${them.beacon} of ${BEACON_PARTS} parts built`)) +
      '</dl>' +
      (send ? action({ label: `Send ${envoy!.name} as envoy`, key: 'sendenvoy', action: send, why: whyNot(c, 0, send), icon: jobIcon('envoy', 20) }) : ''),
  );
}

export function islandHtml(c: Campaign, f: FactionId, forms: Forms): Panel {
  const them = c.factions[f];
  const who = leaderOf(c, f);
  const st = standingOf(c, f) as Standing;
  const rel = Math.round(them.relations[0] ?? 0);
  const mood = st === 'war' || rel < -40 ? 'angry' : st === 'ally' || rel >= 40 ? 'happy' : 'calm';
  const head = header(
    `<span class="gt-cp-portrait" style="--c: ${who.css}">${renderLeader(who.id, mood)}</span>`,
    who.name,
    `${esc(who.island)} <span class="gt-cp-standing st-${st}">${standingIcon(st)} ${STANDING_TEXT[st]}</span>`,
  );
  const feel = rel >= 60 ? 'They love you' : rel >= 20 ? 'They like you' : rel > -20 ? 'They are unsure of you' : rel > -60 ? 'They dislike you' : 'They hate you';
  const tabs = VIEWS.map(([id, name]) => button({ label: name, key: `view-${id}`, cmd: 'view', arg: id, pressed: forms.view === id })).join('');
  let body = section(
    'mood',
    '',
    `<div class="gt-cp-rel" role="meter" aria-label="How they feel about you" aria-valuemin="-100" aria-valuemax="100" aria-valuenow="${rel}"><i style="left: ${(rel + 100) / 2}%"></i></div>` +
      `<p class="gt-cp-fact">${feel} <b>${rel > 0 ? '+' : ''}${rel}</b></p>` +
      (forms.view === 'trade' || forms.view === 'talk' ? seasonLine(c, f) : '') +
      `<div class="gt-cp-seg four" role="group" aria-label="Show">${tabs}</div>`,
  );
  if (forms.view === 'trade') body += tradeForm(c, f, forms);
  else if (forms.view === 'war') body += raidForm(c, f, forms);
  else if (forms.view === 'about') body += aboutHtml(c, f);
  else body += talkHtml(c, f, st);
  return { head, body };
}
