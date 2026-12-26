// The always-on parts: top strip, bottom command dock (minimap, medallion build tabs, recessed trays, lists, End turn), island rail and notices. HTML strings only.
import { buildable, costOf, foodNeed, homesOf, incomeOf, islandName, joyParts, nextAge, powerOf, seasonOf, standing } from '../../campaign';
import { BUILD_TABS, FREEDOM_COST, JOBS, LAST_TURN, RESOURCES, RES_NAMES } from '../../campaign/data';
import type { Campaign, FactionId, Res } from '../../campaign/types';
import { AGES, BUILDINGS } from '../../core';
import { STORAGE } from '../../core/power';
import type { BuildingKind, Hex, SeasonId } from '../../core/types';
import { esc } from '../dom';
import { MINIMAP_BEZEL, SEASON_ICONS, spriteImg } from '../frame/icons';
import { jobIcon, uiIcon } from './icons';
import { cpResImg, cpStatImg } from './sprites';
import { renderLeader } from './leaders';
import type { Selection } from './ui';
import { buildingName, costHtml, hexOf, idlePeople, leaderOf, num, plural, plus, resText, type Thumb } from './util';

const SEASON_IDS: SeasonId[] = ['spring', 'summer', 'monsoon', 'winter'];
const SEASON_NAMES: Record<SeasonId, string> = { spring: 'Spring', summer: 'Summer', monsoon: 'Monsoon', winter: 'Winter' };
const TAB_SHORT: Record<string, string> = {
  live: 'Homes',
  food: 'Food',
  make: 'Goods',
  money: 'Coins',
  learn: 'Ideas',
  power: 'Power',
  guard: 'Defence',
};
const TAB_ICON: Record<string, string> = {
  live: uiIcon('home', 18),
  food: cpResImg('food', 18),
  make: cpResImg('goods', 18),
  money: cpStatImg('coin', 18),
  learn: cpResImg('ideas', 18),
  power: cpStatImg('power', 18),
  guard: uiIcon('guard', 18),
};

/** Turns of stock left before a falling resource runs out, or null when it is not falling. */
export function runsOut(stock: number, perTurn: number): number | null {
  return perTurn < 0 ? Math.floor(stock / -perTurn) : null;
}
const LOW_AT = 5;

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
    const icon = cpResImg(r, 22);
    return `<div class="gt-cp-r${low ? ' low' : ''}" data-key="res-${r}" title="${esc(tip)}" role="img" aria-label="${esc(tip)}">${icon}<span><b>${num(stock)}</b><em class="${d > 0 ? 'pos' : d < 0 ? 'neg' : 'zero'}">${plus(d)}</em></span></div>`;
  }).join('');
}

export function townHtml(c: Campaign): string {
  const you = c.factions[0];
  const homes = homesOf(c, 0);
  const n = you.people.length;
  const people = `${n} ${n === 1 ? 'person' : 'people'}, room for ${homes}. ${n >= homes ? 'Build homes so more can come.' : 'New people come when there is food and room.'}`;
  const joy = [`Joy: ${Math.round(you.joy)} of 100`, ...joyParts(c, 0).map((p) => `${p.label}: ${plus(p.value)}`)].join('\n');
  const p = powerOf(c, 0);
  const powerTip = p.short
    ? `Power: ${p.made} made, ${p.used} used. Not enough power. New buildings make and house half.`
    : `Power: ${p.made} made, ${p.used} used.` + (p.unserved ? ` ${plural(p.unserved, 'reactor')} need${p.unserved === 1 ? 's' : ''} a Cask Yard or Deep Vault.` : '');
  const pct = p.made > 0 ? Math.min(1, p.used / p.made) : p.used > 0 ? 1 : 0;
  const power = p.active
    ? `<div class="gt-cp-r gt-cp-pow${p.short ? ' low' : ''}" data-key="power" title="${esc(powerTip)}" role="img" aria-label="${esc(powerTip)}">${cpStatImg('power', 20)}<div class="fr-gauge gt-cp-pow-gauge${p.short ? ' short' : ''}"><div class="fr-gauge-fill" style="transform: scaleX(${pct.toFixed(3)})"></div><div class="fr-gauge-ticks"></div><div class="fr-gauge-gloss"></div></div><span><b>${p.made}/${p.used}</b><em>${p.short ? 'Low power' : 'Power'}</em></span></div>`
    : '';
  return (
    `<div class="gt-cp-r${n >= homes ? ' full' : ''}" data-key="people" title="${esc(people)}" role="img" aria-label="${esc(people)}">${cpStatImg('people', 22)}<span><b>${n}/${homes}</b><em>People</em></span></div>` +
    `<div class="gt-cp-r${you.joy < 35 ? ' low' : ''}" data-key="joy" title="${esc(joy)}" role="img" aria-label="${esc(joy)}">${cpStatImg('joy', 22)}<span><b>${Math.round(you.joy)}</b><em>Joy</em></span></div>` +
    power
  );
}

export function ageHtml(c: Campaign): string {
  const you = c.factions[0];
  const name = AGES[you.age].name.replace(/ Age$/, '');
  const next = nextAge(c, 0);
  if (!next) return `<div class="gt-cp-agename" data-key="agename"><span>Age</span><b>${esc(name)}</b></div>`;
  const have = Math.floor(you.store.ideas);
  if (have >= next.cost) {
    return `<button type="button" class="fr-plate primary gt-cp-ageup" data-key="ageup" data-cmd="age" aria-label="Enter the ${esc(next.name)}" title="Costs ${next.cost} ideas. Pick one lasting boon."><span>Enter</span> <b>${esc(next.name.replace(/ Age$/, ''))}</b></button>`;
  }
  const tip = `${have} of ${next.cost} ideas for the ${next.name}.`;
  return (
    `<div class="gt-cp-agename" data-key="agename" title="${esc(tip)}">` +
    `<div class="gt-cp-ageline"><b>${esc(name)}</b><em>${have}/${next.cost}</em></div>` +
    `<div class="fr-gauge gt-cp-agegauge" role="progressbar" aria-label="${esc(tip)}" aria-valuemin="0" aria-valuemax="${next.cost}" aria-valuenow="${have}">` +
    `<div class="fr-gauge-fill" style="transform: scaleX(${Math.min(1, have / next.cost).toFixed(3)})"></div>` +
    `<div class="fr-gauge-ticks"></div><div class="fr-gauge-gloss"></div></div></div>`
  );
}

export function turnHtml(c: Campaign): string {
  const s = SEASON_IDS[seasonOf(c.turn)];
  return (
    `${spriteImg(SEASON_ICONS[s], 22, 'gt-cp-sico')}` +
    `<span class="gt-cp-turn-txt"><b>${SEASON_NAMES[s]}</b><em>Turn ${Math.min(c.turn, LAST_TURN)}/${LAST_TURN}</em></span>`
  );
}

/** Round brass-bezel island chart in the left end of the bottom dock. */
export function chartHtml(c: Campaign, sel: Selection): string {
  const spots: { f: FactionId; cx: number; cy: number; land: string; hall: string }[] = [];
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  const toXY = (h: Hex): [number, number] => [Math.sqrt(3) * (h.q + h.r / 2), 1.5 * h.r];
  for (const f of c.factions) {
    const [hx, hy] = toXY(hexOf(f.hall));
    if (hx < minX) minX = hx;
    if (hx > maxX) maxX = hx;
    if (hy < minY) minY = hy;
    if (hy > maxY) maxY = hy;
  }
  const pad = 7;
  const span = Math.max(maxX - minX + pad * 2, maxY - minY + pad * 2, 16);
  const midX = (minX + maxX) / 2;
  const midY = (minY + maxY) / 2;
  const mapX = (x: number): number => 50 + ((x - midX) / span) * 78;
  const mapY = (y: number): number => 50 + ((y - midY) / span) * 78;
  const byIsle = new Map<number, [number, number][]>();
  for (const cell of Object.values(c.cells)) {
    if (cell.islandId === undefined || cell.terrain === 'water') continue;
    const list = byIsle.get(cell.islandId) ?? [];
    const [x, y] = toXY(cell);
    list.push([mapX(x), mapY(y)]);
    byIsle.set(cell.islandId, list);
  }
  for (const f of c.factions) {
    const pts = byIsle.get(f.id) ?? [];
    const [hx, hy] = toXY(hexOf(f.hall));
    const cx = mapX(hx);
    const cy = mapY(hy);
    const land = pts.map(([x, y]) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.7" fill="${f.id === 0 ? '#7f9a4b' : '#6b7a4a'}"/>`).join('');
    const active = sel?.type === 'island' && sel.id === f.id;
    const hall = `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${active ? 4.8 : 3.8}" fill="${leaderOf(c, f.id).css}" stroke="${active ? '#f4e8ca' : '#1b1108'}" stroke-width="${active ? 1.8 : 1.1}"/>`;
    spots.push({ f: f.id, cx, cy, land, hall });
  }
  const dots = spots.map((s) => `${s.land}${s.hall}`).join('');
  const hits = spots
    .map((s) => {
      const who = leaderOf(c, s.f);
      const st = standingOf(c, s.f);
      const label = st === 'you' ? `${who.island}, your island` : `${who.island}, ${who.name}`;
      return `<button type="button" class="gt-cp-chart-hit" data-key="chart-${s.f}" data-cmd="island" data-arg="${s.f}" style="left:${s.cx.toFixed(1)}%;top:${s.cy.toFixed(1)}%" aria-label="${esc(label)}" title="${esc(label)}"></button>`;
    })
    .join('');
  return (
    `<img class="gt-cp-chart-bezel" src="${MINIMAP_BEZEL}" alt="" draggable="false" aria-hidden="true">` +
    `<div class="gt-cp-chart-face"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="49" fill="#1b3a47"/>${dots}</svg>${hits}</div>` +
    `<span class="gt-cp-chart-lbl">Chart</span>`
  );
}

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
  const p = powerOf(c, 0);
  if (p.short) out.push({ id: 'power', tone: 'bad', icon: cpStatImg('power', 20), text: 'Not enough power', kind: 'coalplant' });
  if (p.unserved > 0) out.push({ id: 'waste', tone: 'bad', icon: jobIcon('caskyard', 20), text: 'Reactor waste needs storage', kind: 'caskyard' });
  const foe = c.raids.filter((r) => r.to === 0 && r.owner !== 0 && !r.returning).sort((a, b) => a.left - b.left)[0];
  if (foe) out.push({ id: 'raid', tone: 'bad', icon: uiIcon('warship', 20), text: `${islandName(c, foe.owner)} ships: ${plural(foe.left, 'turn')} away`, select: { type: 'panel', id: 'army' } });
  const left = runsOut(you.store.food, incomeOf(c, 0).food);
  const idle = idlePeople(c).length;
  if (left !== null && left <= LOW_AT) {
    const text = left === 0 ? 'Food is running out!' : `Food runs out in ${plural(left, 'turn')}`;
    out.push({ id: 'food', tone: 'bad', icon: cpResImg('food', 20), text, ...(idle ? { select: { type: 'panel', id: 'people' } as Selection } : { kind: 'farm' as const }) });
  }
  if (idle) out.push({ id: 'idle', tone: 'info', icon: cpStatImg('people', 20), text: `${plural(idle, 'person', 'people')} without work`, select: { type: 'panel', id: 'people' } });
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
  { id: 'people', name: 'People', key: 'P', icon: cpStatImg('people', 20) },
  { id: 'trade', name: 'Trade', key: 'T', icon: uiIcon('ship', 20) },
  { id: 'army', name: 'Army', key: 'R', icon: uiIcon('sword', 20) },
  { id: 'news', name: 'News', key: 'N', icon: uiIcon('news', 20) },
] as const;

export function navHtml(c: Campaign, sel: Selection): string {
  const idle = idlePeople(c).length;
  return NAV.map((n) => {
    const on = sel?.type === 'panel' && sel.id === n.id;
    const badge = n.id === 'people' && idle ? `<i class="gt-cp-count">${idle}</i>` : '';
    return `<button type="button" class="fr-tool-btn gt-cp-tabbtn${on ? ' active' : ''}" data-key="nav-${n.id}" data-cmd="panel" data-arg="${n.id}" aria-pressed="${on}" title="${n.name} (${n.key})" aria-label="${n.name}${badge ? `, ${idle} without work` : ''}">${n.icon}<span>${n.name}</span>${badge}</button>`;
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
  if (j.guard) return j.slots ? `${j.job}: +${j.guard} defence` : `Guard +${j.guard} (no worker)`;
  if (STORAGE[kind]) return `Waste for ${STORAGE[kind]} reactors`;
  if (j.joy) return `Joy ${plus(j.joy[0])}`;
  return j.job ?? j.text;
}

export function buildCards(c: Campaign, tab: string): BuildingKind[] {
  const can = new Set(buildable(c, 0));
  return (BUILD_TABS.find((t) => t.id === tab) ?? BUILD_TABS[0]).kinds.filter((k) => can.has(k));
}

export function tabsHtml(tab: string): string {
  return BUILD_TABS.map((t) => {
    const on = t.id === tab;
    const short = TAB_SHORT[t.id] ?? t.name;
    return `<button type="button" class="fr-medallion gt-cp-tab${on ? ' active' : ''}" data-key="tab-${t.id}" data-cmd="tab" data-arg="${t.id}" aria-pressed="${on}" aria-label="${esc(t.name)}" title="${esc(t.name)}"><span class="fr-medallion-disk">${TAB_ICON[t.id] ?? ''}</span><span class="gt-cp-tab-lbl">${esc(short)}</span></button>`;
  }).join('');
}

export function cardsHtml(c: Campaign, tab: string, picked: BuildingKind | null, thumb: Thumb): string {
  const you = c.factions[0];
  const cards = buildCards(c, tab).map((kind, i) => {
    const cost = costOf(c, 0, { type: 'build', kind, at: hexOf(you.hall) });
    const short = RESOURCES.filter((r) => (cost[r] ?? 0) > you.store[r]).map((r) => resText(r, Math.ceil(cost[r]! - you.store[r])));
    const name = BUILDINGS[kind].names[0];
    const why = short.length ? `Need ${short.join(', ')} more` : '';
    const art = thumb(kind, 1);
    const on = picked === kind;
    return (
      `<button type="button" class="fr-tray gt-cp-card${on ? ' selected' : ''}" data-key="card-${kind}" data-cmd="kind" data-arg="${kind}" aria-pressed="${on}"${why && !on ? ' aria-disabled="true"' : ''} title="${esc(`${name}. ${JOBS[kind].text}${why ? ` ${why}.` : ` ${yieldText(kind)}.`}`)}">` +
      `<span class="gt-cp-art">${art ? `<img src="${esc(art)}" alt="" draggable="false">` : ''}</span>` +
      `<span class="gt-cp-costs">${costHtml(cost, you.store)}</span>` +
      `<span class="fr-strip gt-cp-cname">${esc(name)}</span>` +
      `<small class="gt-cp-sr ${why ? 'why' : ''}">${esc(why || yieldText(kind))}</small>` +
      `<kbd class="fr-kbd" aria-hidden="true">${i + 1}</kbd></button>`
    );
  });
  const tabKinds = (BUILD_TABS.find((t) => t.id === tab) ?? BUILD_TABS[0]).kinds;
  const later = tabKinds.filter((k) => AGES.findIndex((a) => a.id === BUILDINGS[k].age) === you.age + 1 && !buildable(c, 0).includes(k));
  if (later.length) cards.push(`<p class="gt-cp-locked" data-key="locked"><b>${esc(AGES[you.age + 1].name.replace(/ Age$/, ''))}</b><span>${esc(later.map((k) => BUILDINGS[k].names[0]).join(', '))}</span></p>`);
  if (!cards.length) cards.push('<p class="gt-cp-locked" data-key="none"><span>Later age</span></p>');
  return cards.join('');
}
