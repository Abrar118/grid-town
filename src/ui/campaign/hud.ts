// The always-on parts: top bar, island buttons, notices, panel buttons and the build bar. HTML strings only.
import { buildable, costOf, foodNeed, homesOf, incomeOf, islandName, joyParts, nextAge, standing } from '../../campaign';
import { BUILD_TABS, FREEDOM_COST, JOBS, LAST_TURN, RESOURCES, RES_NAMES } from '../../campaign/data';
import type { Campaign, FactionId, Res } from '../../campaign/types';
import { AGES, BUILDINGS } from '../../core';
import type { BuildingKind, Hex } from '../../core/types';
import { esc } from '../dom';
import { resIcon, uiIcon } from './icons';
import { renderLeader } from './leaders';
import type { Selection } from './ui';
import { buildingName, costHtml, hexOf, idlePeople, leaderOf, num, plural, plus, resText, type Thumb } from './util';

/** Turns of stock left before a falling resource runs out, or null when it is not falling. */
export function runsOut(stock: number, perTurn: number): number | null {
  return perTurn < 0 ? Math.floor(stock / -perTurn) : null;
}
const LOW_AT = 5;

const joyFace = (joy: number): string => {
  const mouth = joy >= 60 ? 'M7 14q5 5 10 0' : joy >= 35 ? 'M7.5 15.5h9' : 'M7 17q5-5 10 0';
  const fill = joy >= 60 ? '#f6d166' : joy >= 35 ? '#f0c58a' : '#e79a7c';
  return `<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><circle cx="12" cy="12" r="10.5" fill="${fill}" stroke="#6b4a22" stroke-width="1.5"/><circle cx="8.5" cy="9.5" r="1.4" fill="#3a2a1a"/><circle cx="15.5" cy="9.5" r="1.4" fill="#3a2a1a"/><path d="${mouth}" fill="none" stroke="#3a2a1a" stroke-width="1.7" stroke-linecap="round"/></svg>`;
};

export function resourcesHtml(c: Campaign): string {
  const you = c.factions[0];
  const income = incomeOf(c, 0);
  return RESOURCES.map((r: Res) => {
    const stock = Math.floor(you.store[r]);
    const d = income[r];
    const left = runsOut(you.store[r], d);
    const low = left !== null && left <= LOW_AT;
    let tip = `${RES_NAMES[r]}: ${num(stock)}. ${plus(d)} each turn.`;
    if (r === 'food') tip += ` Your people eat ${num(foodNeed(c, 0))} a turn.`;
    if (r === 'ideas') tip += ' Ideas take you to the next age.';
    if (r === 'wood') tip += ' Used to build.';
    if (low) tip += left === 0 ? ' It runs out next turn!' : ` It runs out in ${plural(left, 'turn')}.`;
    return `<div class="gt-cp-r${low ? ' low' : ''}" data-key="res-${r}" title="${esc(tip)}" role="img" aria-label="${esc(tip)}">${resIcon(r, 24)}<span><b>${num(stock)}</b><em class="${d > 0 ? 'pos' : d < 0 ? 'neg' : 'zero'}">${plus(d)}</em></span></div>`;
  }).join('');
}

export function townHtml(c: Campaign): string {
  const you = c.factions[0];
  const homes = homesOf(c, 0);
  const n = you.people.length;
  const people = `${n} ${n === 1 ? 'person' : 'people'}, room for ${homes}. ${n >= homes ? 'Build homes so more can come.' : 'New people come when there is food and room.'}`;
  const joy = [`Joy: ${Math.round(you.joy)} of 100`, ...joyParts(c, 0).map((p) => `${p.label}: ${plus(p.value)}`)].join('\n');
  return (
    `<div class="gt-cp-r${n >= homes ? ' full' : ''}" data-key="people" title="${esc(people)}" role="img" aria-label="${esc(people)}">${uiIcon('people', 24)}<span><b>${n}/${homes}</b><em>people</em></span></div>` +
    `<div class="gt-cp-r${you.joy < 35 ? ' low' : ''}" data-key="joy" title="${esc(joy)}" role="img" aria-label="${esc(joy)}">${joyFace(you.joy)}<span><b>${Math.round(you.joy)}</b><em>joy</em></span></div>`
  );
}

export function ageHtml(c: Campaign): string {
  const you = c.factions[0];
  const name = AGES[you.age].name;
  const next = nextAge(c, 0);
  if (!next) return `<div class="gt-cp-agename" data-key="agename"><span class="gt-label">Age</span><b>${esc(name)}</b></div>`;
  const have = Math.floor(you.store.ideas);
  if (have >= next.cost) {
    return `<button type="button" class="gt-cp-ageup" data-key="ageup" data-cmd="age" aria-label="Enter the ${esc(next.name)}" title="Costs ${next.cost} ideas. Pick one lasting boon."><span>Enter the</span> <b>${esc(next.name)}</b></button>`;
  }
  const tip = `${have} of ${next.cost} ideas for the ${next.name}.`;
  return (
    `<div class="gt-cp-agename" data-key="agename" title="${esc(tip)}"><span class="gt-label">${esc(name)}</span>` +
    `<div class="gt-bar" role="progressbar" aria-label="${esc(tip)}" aria-valuemin="0" aria-valuemax="${next.cost}" aria-valuenow="${have}">` +
    `<div class="gt-bar-fill" style="transform: scaleX(${Math.min(1, have / next.cost).toFixed(3)})"></div>` +
    `<span class="gt-bar-text">${resIcon('ideas', 13)} ${have} / ${next.cost}</span></div></div>`
  );
}

export const turnHtml = (c: Campaign): string => `<span class="gt-label">Turn</span><b>${Math.min(c.turn, LAST_TURN)}/${LAST_TURN}</b>`;

// ---------- Islands ----------

export type Standing = ReturnType<typeof standing>;
export const STANDING_TEXT: Record<Standing, string> = { war: 'At war', peace: 'At peace', ally: 'Your ally', vassal: 'Serves you', overlord: 'Rules you' };

const CROWN = '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="M3 18L2 7l6 4.5L12 4l4 7.5L22 7l-1 11z" fill="#f6d77a" stroke="#5a3d10" stroke-width="1.6" stroke-linejoin="round"/></svg>';

export function standingIcon(s: Standing): string {
  if (s === 'war') return uiIcon('sword', 15);
  if (s === 'ally') return uiIcon('handshake', 15);
  if (s === 'vassal' || s === 'overlord') return CROWN;
  return '';
}

export const standingOf = (c: Campaign, f: FactionId): Standing | 'you' => (f === 0 ? 'you' : standing(c, 0, f));

export function railHtml(c: Campaign, sel: Selection): string {
  return c.factions
    .map((f) => {
      const st = standingOf(c, f.id);
      const who = leaderOf(c, f.id);
      const label = st === 'you' ? `${who.island}, your island` : `${who.island}, ${who.name}, ${STANDING_TEXT[st].toLowerCase()}`;
      const on = sel?.type === 'island' && sel.id === f.id;
      return `<button type="button" class="gt-cp-isle st-${st}" data-key="isle${f.id}" data-cmd="island" data-arg="${f.id}" style="--c: ${who.css}" aria-pressed="${on}" aria-label="${esc(label)}" title="${esc(label)}"><span class="gt-cp-face">${renderLeader(who.id, st === 'war' ? 'angry' : st === 'ally' ? 'happy' : 'calm')}</span>${st === 'you' || st === 'peace' ? '' : `<span class="gt-cp-badge">${standingIcon(st)}</span>`}</button>`;
    })
    .join('');
}

// ---------- Notices above End turn ----------

export interface Notice {
  id: string;
  text: string;
  tone: 'bad' | 'good' | 'info';
  icon: string;
  /** Where the fix is. */
  select?: Selection;
  focus?: Hex;
  kind?: BuildingKind;
  age?: boolean;
}

export function noticesOf(c: Campaign): Notice[] {
  const you = c.factions[0];
  const out: Notice[] = [];
  const fire = c.damaged.find((k) => c.cells[k]?.islandId === 0);
  if (fire) out.push({ id: 'fire', tone: 'bad', icon: FLAME, text: `The ${buildingName(c, fire).toLowerCase()} is burnt`, select: { type: 'cell', key: fire }, focus: hexOf(fire) });
  const foe = c.raids.filter((r) => r.to === 0 && r.owner !== 0 && !r.returning).sort((a, b) => a.left - b.left)[0];
  if (foe) out.push({ id: 'raid', tone: 'bad', icon: uiIcon('warship', 20), text: `${islandName(c, foe.owner)} ships: ${plural(foe.left, 'turn')} away`, select: { type: 'panel', id: 'army' } });
  const left = runsOut(you.store.food, incomeOf(c, 0).food);
  const idle = idlePeople(c).length;
  if (left !== null && left <= LOW_AT) {
    const text = left === 0 ? 'Food is running out!' : `Food runs out in ${plural(left, 'turn')}`;
    out.push({ id: 'food', tone: 'bad', icon: resIcon('food', 20), text, ...(idle ? { select: { type: 'panel', id: 'people' } as Selection } : { kind: 'farm' as const }) });
  }
  if (idle) out.push({ id: 'idle', tone: 'info', icon: uiIcon('people', 20), text: `${plural(idle, 'person', 'people')} without work`, select: { type: 'panel', id: 'people' } });
  const next = nextAge(c, 0);
  if (next && you.store.ideas >= next.cost) out.push({ id: 'age', tone: 'good', icon: uiIcon('age', 20), text: `Ready for the ${next.name}`, age: true });
  if (you.overlord !== undefined && you.store.coins >= FREEDOM_COST) {
    out.push({ id: 'free', tone: 'good', icon: CROWN, text: 'You can buy your freedom', select: { type: 'island', id: 0 }, focus: hexOf(you.hall) });
  }
  return out;
}

const FLAME = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 2-4 2-7 2 1 3 2 3 4 2-2 2-5 1-9z" fill="#ee7a2b" stroke="#8a2c10" stroke-width="1.6" stroke-linejoin="round"/><path d="M12 13c1 2 3 2.5 3 5a3 3 0 0 1-6 0c0-2 2-3 3-5z" fill="#ffd34d"/></svg>';
export { FLAME };

export const noticesHtml = (list: Notice[]): string =>
  list
    .slice(0, 4)
    .map((n) => `<button type="button" class="gt-cp-note ${n.tone}" data-key="note-${n.id}" data-cmd="notice" data-arg="${n.id}">${n.icon}<span>${esc(n.text)}</span></button>`)
    .join('');

const NAV = [
  { id: 'people', name: 'People', key: 'P', icon: 'people' },
  { id: 'trade', name: 'Trade', key: 'T', icon: 'ship' },
  { id: 'army', name: 'Army', key: 'R', icon: 'sword' },
  { id: 'news', name: 'News', key: 'N', icon: 'news' },
] as const;

export function navHtml(c: Campaign, sel: Selection): string {
  const idle = idlePeople(c).length;
  return NAV.map((n) => {
    const on = sel?.type === 'panel' && sel.id === n.id;
    const badge = n.id === 'people' && idle ? `<i class="gt-cp-count">${idle}</i>` : '';
    return `<button type="button" class="gt-cp-tabbtn" data-key="nav-${n.id}" data-cmd="panel" data-arg="${n.id}" aria-pressed="${on}" title="${n.name} (${n.key})" aria-label="${n.name}${badge ? `, ${idle} without work` : ''}">${uiIcon(n.icon, 22)}<span>${n.name}</span>${badge}</button>`;
  }).join('');
}

// ---------- Build bar ----------

export const tabOf = (kind: BuildingKind): string => BUILD_TABS.find((t) => t.kinds.includes(kind))?.id ?? BUILD_TABS[0].id;

/** What one worker or the building itself gives, in a few words. */
export function yieldText(kind: BuildingKind): string {
  const j = JOBS[kind];
  const makes = j.makes ? RESOURCES.filter((r) => j.makes![r]).map((r) => resText(r, j.makes![r]!)).join(', ') : '';
  if (j.job && makes) return `${j.job}: ${makes}`;
  if (j.homes) return `Room for ${j.homes[0]}`;
  if (j.guard) return `${j.job}: +${j.guard} defence`;
  if (j.joy) return `Joy ${plus(j.joy[0])}`;
  return j.job ?? j.text;
}

export function buildCards(c: Campaign, tab: string): BuildingKind[] {
  const can = new Set(buildable(c, 0));
  return (BUILD_TABS.find((t) => t.id === tab) ?? BUILD_TABS[0]).kinds.filter((k) => can.has(k));
}

export function tabsHtml(tab: string): string {
  return BUILD_TABS.map((t) => `<button type="button" class="gt-cp-tab" data-key="tab-${t.id}" data-cmd="tab" data-arg="${t.id}" aria-pressed="${t.id === tab}">${esc(t.name)}</button>`).join('');
}

export function cardsHtml(c: Campaign, tab: string, picked: BuildingKind | null, thumb: Thumb): string {
  const you = c.factions[0];
  const cards = buildCards(c, tab).map((kind, i) => {
    const cost = costOf(c, 0, { type: 'build', kind, at: hexOf(you.hall) });
    const short = RESOURCES.filter((r) => (cost[r] ?? 0) > you.store[r]).map((r) => resText(r, Math.ceil(cost[r]! - you.store[r])));
    const name = BUILDINGS[kind].names[0];
    const why = short.length ? `Need ${short.join(', ')} more` : '';
    const art = thumb(kind, 1);
    return (
      `<button type="button" class="gt-cp-card" data-key="card-${kind}" data-cmd="kind" data-arg="${kind}" aria-pressed="${picked === kind}"${why && picked !== kind ? ' aria-disabled="true"' : ''} title="${esc(`${name}. ${JOBS[kind].text}`)}">` +
      `<span class="gt-cp-art">${art ? `<img src="${esc(art)}" alt="" draggable="false">` : ''}</span>` +
      `<b>${esc(name)}</b><span class="gt-cp-costs">${costHtml(cost, you.store)}</span>` +
      `<small class="${why ? 'why' : ''}">${esc(why || yieldText(kind))}</small>` +
      `<kbd aria-hidden="true">${i + 1}</kbd></button>`
    );
  });
  const tabKinds = (BUILD_TABS.find((t) => t.id === tab) ?? BUILD_TABS[0]).kinds;
  const later = tabKinds.filter((k) => AGES.findIndex((a) => a.id === BUILDINGS[k].age) === you.age + 1 && !buildable(c, 0).includes(k));
  if (later.length) cards.push(`<p class="gt-cp-locked" data-key="locked"><span class="gt-label">${esc(AGES[you.age + 1].name)}</span>${esc(later.map((k) => BUILDINGS[k].names[0]).join(', '))}</p>`);
  if (!cards.length) cards.push('<p class="gt-cp-locked" data-key="none">Nothing here yet. It comes in a later age.</p>');
  return cards.join('');
}
