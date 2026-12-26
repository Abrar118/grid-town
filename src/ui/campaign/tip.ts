// The small tooltip for the hex or the villager under the pointer.
import { homesOf, outputAt, powerOf, slotsAt, spotBonus, unservedReactors, whyNot, workersAt } from '../../campaign';
import { JOBS, RES_NAMES } from '../../campaign/data';
import type { Campaign, Person, Store } from '../../campaign/types';
import { BUILDINGS } from '../../core';
import { POWER } from '../../core/power';
import type { BuildingKind, CellKey } from '../../core/types';
import { esc } from '../dom';
import { buildingName, dutyText, findPerson, hexOf, leaderOf, resChips, stars } from './util';

const row = (text: string, cls = ''): string => `<p class="${cls}">${text}</p>`;
const title = (text: string): string => `<b class="fr-tag-title gt-cp-tiptitle">${esc(text)}</b>`;

export function cellTip(c: Campaign, key: CellKey, kind: BuildingKind | null): string {
  const cell = c.cells[key];
  if (!cell) return '';
  const isle = cell.islandId ?? 0;
  const at = hexOf(key);
  if (kind) {
    if (isle !== 0) return '';
    const name = BUILDINGS[kind].names[0];
    const why = whyNot(c, 0, { type: 'build', kind, at });
    if (why) return title(name) + row(esc(why), 'bad');
    const bonus = spotBonus(c, 0, kind, at);
    const pct = Math.round(bonus * 100);
    const info = JOBS[kind];
    const made = Object.fromEntries(Object.entries(info.makes ?? {}).map(([r, v]) => [r, v * (1 + bonus)])) as Partial<Store>;
    return (
      title(`${name} here`) +
      (info.makes ? row(pct > 0 ? `Good spot: +${pct}%` : pct < 0 ? `Poor spot: \u2212${-pct}%` : 'Ordinary spot', pct > 0 ? 'good' : pct < 0 ? 'bad' : '') : '') +
      (info.makes ? row(`Each worker: ${resChips(made, true)}`) : '') +
      (info.homes ? row(`Room for ${info.homes[0]} more. Now ${homesOf(c, 0)}.`) : '')
    );
  }
  if (cell.building) {
    let out = title(buildingName(c, key));
    if (isle !== 0) out += row(esc(leaderOf(c, isle).island), 'soft');
    if (c.damaged.includes(key)) return out + row('Damaged. It needs repair.', 'bad');
    if (isle === 0 && POWER[cell.building.kind]?.uses && powerOf(c, 0).short) out += row('Not enough power', 'bad');
    if (isle === 0 && cell.building.kind === 'reactor' && unservedReactors(c, 0).some((x) => x.q === at.q && x.r === at.r)) out += row('Needs waste storage', 'bad');
    const total = slotsAt(c, key);
    if (total) out += row(`Workers ${workersAt(c, key).length} of ${total}`);
    const made = resChips(outputAt(c, key), true);
    if (made && isle === 0) out += row(made);
    return out;
  }
  if (cell.terrain === 'water') return '';
  if (isle !== 0) return title(leaderOf(c, isle).island) + row(`${RES_NAMES[c.factions[isle].sells]} is cheap here`, 'soft');
  return title(cell.locked ? 'Wild land' : 'Open land') + (cell.locked ? row('Tap to buy it', 'soft') : '');
}

export function personTip(c: Campaign, p: Person): string {
  const home = findPerson(c, p.id)?.f ?? 0;
  return `${title(p.name)} ${stars(p)}${row(esc(dutyText(c, p)))}${home ? row(esc(leaderOf(c, home).island), 'soft') : row('Tap to give work', 'soft')}`;
}
