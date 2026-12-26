// Small shared helpers for the campaign screens: HTML pieces, names and an in-place DOM patcher.
import { slotsAt, skillOf, soldiersOf, workersAt } from '../../campaign';
import { JOBS, LEADERS, RESOURCES, RES_NAMES } from '../../campaign/data';
import type { Action, Campaign, FactionId, Person, Res, Store } from '../../campaign/types';
import { BUILDINGS, parseKey } from '../../core';
import type { BuildingKind, CellKey, Hex, Level } from '../../core/types';
import { esc } from '../dom';
import { jobIcon } from './icons';
import { cpResImg } from './sprites';

export type Thumb = (kind: BuildingKind, level: Level) => string;

/** One decimal at most, with a real minus sign. */
export const num = (v: number): string => `${Math.round(v * 10) / 10}`.replace('-', '\u2212');
export const plus = (v: number): string => (Math.round(v * 10) > 0 ? `+${num(v)}` : num(v));
export const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
/** "2 wood", "3 coins", "1 idea". */
export const resText = (res: Res, n: number): string => `${num(n)} ${res === 'coins' && n === 1 ? 'coin' : res === 'ideas' && n === 1 ? 'idea' : res === 'goods' && n === 1 ? 'good' : RES_NAMES[res].toLowerCase()}`;

export const hexOf = (key: CellKey): Hex => parseKey(key);
export const leaderOf = (c: Campaign, f: FactionId) => LEADERS[c.factions[f].leader];
export const stars = (p: Person): string => {
  const n = skillOf(p);
  return `<span class="gt-cp-stars" role="img" aria-label="${n} of 3 stars">${'\u2605'.repeat(n)}<i>${'\u2605'.repeat(3 - n)}</i></span>`;
};

export function buildingName(c: Campaign, key: CellKey): string {
  if (c.factions.some((f) => f.hall === key)) return 'Town Hall';
  const b = c.cells[key]?.building;
  return b ? BUILDINGS[b.kind].names[b.level - 1] ?? BUILDINGS[b.kind].names[0] : 'Open land';
}

export function findPerson(c: Campaign, id: number): { p: Person; f: FactionId } | null {
  for (const f of c.factions) {
    const p = f.people.find((x) => x.id === id);
    if (p) return { p, f: f.id };
  }
  return null;
}

/** What a person is doing now, in plain words. */
export function dutyText(c: Campaign, p: Person): string {
  if (p.hurt) return `Hurt, rests ${plural(p.hurt, 'turn')}`;
  const d = p.duty;
  switch (d.type) {
    case 'idle':
      return 'No work yet';
    case 'work': {
      const b = c.cells[d.at]?.building;
      const job = (b && JOBS[b.kind].job) ?? 'Worker';
      return `${job} at the ${buildingName(c, d.at).toLowerCase()}`;
    }
    case 'soldier':
      return 'Soldier';
    case 'sailor':
      return 'Sailor';
    case 'envoy':
      return `Envoy in ${leaderOf(c, d.to).island}`;
    case 'away':
      return 'Away on a raid';
  }
}

export function dutyKind(c: Campaign, p: Person): Parameters<typeof jobIcon>[0] {
  const d = p.duty;
  if (d.type === 'work') return c.cells[d.at]?.building?.kind ?? 'idle';
  return d.type === 'away' ? 'soldier' : d.type;
}

/** The idle person who is best at this trade. */
export function bestIdle(c: Campaign, trade: string, nth = 0): Person | null {
  const score = (p: Person): number => (p.trade === trade ? p.xp + 1 : 0);
  return c.factions[0].people.filter((p) => p.duty.type === 'idle' && !p.hurt).sort((a, b) => score(b) - score(a))[nth] ?? null;
}

/** Home soldiers, the most practised first, so a raid takes the best. */
export const raiders = (c: Campaign): Person[] => [...soldiersOf(c, 0)].sort((a, b) => b.xp - a.xp);

export const freeSlots = (c: Campaign, key: CellKey): number => Math.max(0, slotsAt(c, key) - workersAt(c, key).length);

export const idlePeople = (c: Campaign): Person[] => c.factions[0].people.filter((p) => p.duty.type === 'idle' && !p.hurt);

/** Cost chips; the ones the store cannot cover turn red. */
export function costHtml(cost: Partial<Store>, store?: Store): string {
  return RESOURCES.filter((r) => cost[r])
    .map((r) => `<span class="gt-cp-cost${store && store[r] < cost[r]! ? ' no' : ''}" title="${esc(resText(r, cost[r]!))}">${cpResImg(r, 15)}<b>${num(cost[r]!)}</b></span>`)
    .join('');
}

export const resChips = (s: Partial<Store>, signed = false): string =>
  RESOURCES.filter((r) => s[r])
    .map((r) => `<span class="gt-cp-cost" title="${RES_NAMES[r]}">${cpResImg(r, 15)}<b>${signed ? plus(s[r]!) : num(s[r]!)}</b><span class="gt-cp-sr"> ${RES_NAMES[r]}</span></span>`)
    .join('');

export interface ButtonOpts {
  label: string;
  /** Stable id, so focus stays put when the panel is redrawn. */
  key: string;
  /** Sent to onAction. */
  action?: Action;
  /** Or a UI command with an optional argument. */
  cmd?: string;
  arg?: string;
  /** Why it cannot be done now: greys the button and prints the reason. */
  why?: string | null;
  icon?: string;
  cost?: Partial<Store>;
  store?: Store;
  cls?: string;
  pressed?: boolean;
  /** Hover text. */
  title?: string;
  /** Accessible name when the visible one is not enough. */
  aria?: string;
}

export function button(o: ButtonOpts): string {
  const isPlate = o.cls?.includes('go') || o.cls?.includes('danger');
  const baseCls = isPlate ? 'fr-plate' : 'fr-tool-btn';
  const attrs =
    `type="button" class="${baseCls} gt-cp-act${o.cls ? ` ${o.cls}` : ''}" data-key="${esc(o.key)}"` +
    (o.action ? ` data-action="${esc(JSON.stringify(o.action))}"` : '') +
    (o.cmd ? ` data-cmd="${o.cmd}"` : '') +
    (o.arg !== undefined ? ` data-arg="${esc(o.arg)}"` : '') +
    (o.pressed !== undefined ? ` aria-pressed="${o.pressed}"` : '') +
    (o.why ? ' aria-disabled="true"' : '') +
    (o.why || o.title ? ` title="${esc(o.why || o.title!)}"` : '') +
    (o.aria ? ` aria-label="${esc(o.aria)}"` : '');
  const cost = o.cost ? costHtml(o.cost, o.store) : '';
  return `<button ${attrs}>${o.icon ?? ''}<span class="gt-cp-btext">${esc(o.label)}</span>${cost ? `<span class="gt-cp-costs">${cost}</span>` : ''}</button>`;
}

/** A button with its reason written under it, so it can be read without hovering. */
export const action = (o: ButtonOpts): string => `<div class="gt-cp-actwrap">${button(o)}${o.why ? `<small class="gt-cp-why">${esc(o.why)}</small>` : ''}</div>`;

// ---------- In-place patching: keeps focus, scroll position and a dragged slider ----------

const drawn = new WeakMap<Element, string>();

/** Make `host` show `html`, touching only what changed. Children with data-key are matched by it. */
export function paint(host: Element, html: string): void {
  if (drawn.get(host) === html) return;
  drawn.set(host, html);
  const t = document.createElement('template');
  t.innerHTML = html;
  syncChildren(host, t.content);
}

const keyOf = (n: Node): string | null => (n.nodeType === 1 ? (n as Element).getAttribute('data-key') : null);

function syncChildren(from: Node, to: Node): void {
  const keyed = new Map<string, Node>();
  for (const n of from.childNodes) {
    const k = keyOf(n);
    if (k) keyed.set(k, n);
  }
  let at: Node | null = from.firstChild;
  for (const want of [...to.childNodes]) {
    const k = keyOf(want);
    let have: Node | null = null;
    if (k) have = keyed.get(k) ?? null;
    else if (at && !keyOf(at)) have = at;
    if (have && have.nodeName === want.nodeName) {
      if (k) keyed.delete(k);
      if (have === at) at = at.nextSibling;
      else from.insertBefore(have, at);
      sync(have, want);
    } else from.insertBefore(want, at);
  }
  while (at) {
    const next: Node | null = at.nextSibling;
    from.removeChild(at);
    at = next;
  }
}

function sync(have: Node, want: Node): void {
  if (have.nodeType !== 1) {
    if (have.nodeValue !== want.nodeValue) have.nodeValue = want.nodeValue;
    return;
  }
  const a = have as Element;
  const b = want as Element;
  for (const { name } of [...a.attributes]) if (!b.hasAttribute(name)) a.removeAttribute(name);
  for (const { name, value } of [...b.attributes]) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
  syncChildren(a, b);
  // An input keeps its own value once touched, so set the property too.
  if (a instanceof HTMLInputElement) {
    const v = b.getAttribute('value') ?? '';
    if (a.value !== v) a.value = v;
  }
}
