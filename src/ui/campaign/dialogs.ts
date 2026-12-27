// The cards that stop the game: new campaign, a leader's offer, a battle, a new age and the end.
// Buttons carry data-pick (the answer), data-digit (number key), data-esc and data-default (Escape and Enter).
import { answerable, boonOffer, islandName, nextAge, scoreOf } from '../../campaign';
import { BOONS, DIFFICULTIES, FACTION_LEADERS, LAST_TURN, LEADERS, OFFER_TITLES, STANCES } from '../../campaign/data';
import type { BattleReport, Campaign, Difficulty, FactionId, Offer, Outcome, Stance } from '../../campaign/types';
import { esc } from '../dom';
import { stanceIcon, uiIcon } from './icons';
import { renderLeader, renderLeaderFigure, type LeaderMood } from './leaders';
import { RIVAL_PLATE, rivalPlateEdge, rivalScene, temperGlyph, type RivalId, type TemperKey } from './rival-scenes';
import { leaderOf, plural, resChips } from './util';

const portrait = (c: Campaign, f: FactionId, mood: LeaderMood, cls = ''): string =>
  `<span class="gt-cp-portrait ${cls}" style="--c: ${leaderOf(c, f).css}">${renderLeader(c.factions[f].leader, mood)}</span>`;

const TEMPER_ROWS: [TemperKey, string][] = [
  ['war', 'Raids'],
  ['trade', 'Trades'],
  ['learn', 'Studies'],
];

export function setupHtml(hasSaved: string | null): string {
  const rivals = (FACTION_LEADERS.slice(1) as RivalId[])
    .map((id) => {
      const l = LEADERS[id];
      const p = RIVAL_PLATE[id];
      const meters = TEMPER_ROWS.map(([key, label]) => {
        const val = Math.max(0, Math.min(5, Math.round(l[key] * 5)));
        const notches = Array.from({ length: 5 }, (_, i) => `<i${i < val ? ' class="on"' : ''}></i>`).join('');
        return `<div class="gt-cp-rival-meter" role="meter" aria-label="${label}: ${val} of 5" aria-valuemin="0" aria-valuemax="5" aria-valuenow="${val}"><span class="gt-cp-rival-glyph">${temperGlyph(key, p.pip)}</span><span class="gt-cp-rival-mlbl">${label}</span><span class="gt-cp-rival-pips" aria-hidden="true">${notches}</span></div>`;
      }).join('');
      return (
        `<li class="gt-cp-rival gt-cp-rival-${id}" style="--c: ${l.css}; --plate: ${p.bg}; --plate-edge: ${p.edge}; --plate-sub: ${p.sub}; --plate-pip: ${p.pip}; --plate-track: ${p.track}">` +
        `<div class="gt-cp-rival-stage">` +
        `<div class="gt-cp-rival-scene" aria-hidden="true">${rivalScene(id)}</div>` +
        `<div class="gt-cp-rival-figwrap"><span class="gt-cp-rival-fig">${renderLeaderFigure(id)}</span></div>` +
        `<span class="gt-cp-rival-edge" aria-hidden="true">${rivalPlateEdge(id)}</span>` +
        `</div>` +
        `<div class="gt-cp-rival-plate">` +
        `<div class="gt-cp-rival-head"><b>${esc(l.name)}</b><em>of ${esc(l.island)}</em></div>` +
        `<p>${esc(l.text)}</p>` +
        `<div class="gt-cp-rival-temper" aria-label="Temper">${meters}</div>` +
        `</div></li>`
      );
    })
    .join('');
  const levels = (Object.keys(DIFFICULTIES) as Difficulty[])
    .map(
      (d) =>
        `<label class="gt-cp-diff"><input type="radio" name="gt-cp-diff" value="${d}"${d === 'normal' ? ' checked' : ''}><b>${esc(DIFFICULTIES[d].name)}</b><span>${esc(DIFFICULTIES[d].text)}</span></label>`,
    )
    .join('');
  const cont = hasSaved
    ? `<button type="button" class="fr-plate primary gt-cp-continue" data-pick="continue" data-default>Continue<small>${esc(hasSaved)}</small></button>`
    : '';
  return (
    `<div class="fr-dialog-head"><h1 class="fr-dialog-title">Campaign</h1><button type="button" class="fr-close" data-pick="back" data-esc aria-label="Back to the title">\u00d7</button></div>` +
    `<div class="fr-dialog-body fr-scroll">` +
    `<p class="gt-cp-pitch">Five islands share one sea. Build your town, then trade, make friends or fight.</p>` +
    `<h2 class="gt-cp-subh">Your rivals</h2><ul class="gt-cp-rivals">${rivals}</ul>` +
    `<fieldset class="gt-cp-diffs"><legend class="gt-cp-subh">How hard</legend>${levels}</fieldset>` +
    `</div>` +
    `<div class="fr-dialog-foot gt-cp-foot">` +
    `<button type="button" class="fr-plate gt-cp-back" data-pick="back" data-esc>Main menu</button>` +
    `<div class="gt-cp-startrow">${cont}<button type="button" class="fr-plate${hasSaved ? '' : ' primary'}" data-pick="start"${hasSaved ? '' : ' data-default'}>${hasSaved ? 'Start new' : 'Start'}</button></div>` +
    `</div>`
  );
}

export function offerHtml(c: Campaign, o: Offer): string {
  // Events that no leader sends carry the player's own id.
  const from = o.from !== 0 && c.factions[o.from] ? o.from : null;
  const mood: LeaderMood = o.kind === 'tribute' ? 'angry' : o.kind === 'gift' || o.kind === 'alliance' || o.kind === 'festival' ? 'happy' : 'calm';
  const art = from === null ? `<span class="gt-cp-portrait event">${uiIcon(o.kind === 'settlers' ? 'ship' : 'gift', 60)}</span>` : portrait(c, from, mood);
  const options = o.options
    .map(
      (op, i) => {
        const can = answerable(c, o, i);
        return `<button type="button" class="fr-row gt-cp-option" data-pick="${i}" data-digit="${i + 1}"${can ? '' : ' disabled'}><kbd class="fr-kbd" aria-hidden="true">${i + 1}</kbd><span class="gt-cp-opt-txt"><b>${esc(op.label)}</b><span>${can ? esc(op.hint) : 'You do not have enough for this'}</span></span></button>`;
      },
    )
    .join('');
  return (
    `<div class="fr-dialog-head"><h2 class="fr-dialog-title">${esc(OFFER_TITLES[o.kind])}</h2></div>` +
    `<div class="fr-dialog-body fr-scroll">` +
    `<div class="gt-cp-speaker">${art}<div><h3>${esc(from === null ? 'News from the shore' : leaderOf(c, from).name)}</h3>${from === null ? '' : `<em>${esc(leaderOf(c, from).island)}</em>`}</div></div>` +
    `<blockquote>${esc(o.text)}</blockquote><div class="gt-cp-options">${options}</div>` +
    `</div>`
  );
}

/** Which stance had the edge, in a sentence. */
export function stanceVerdict(a: Stance, d: Stance): string {
  if (STANCES[a].beats === d) return `${STANCES[a].name} beat ${STANCES[d].name.toLowerCase()}: the attackers had the edge.`;
  if (STANCES[d].beats === a) return `${STANCES[d].name} beat ${STANCES[a].name.toLowerCase()}: the defenders had the edge.`;
  return 'Both fought the same way. No edge.';
}

export function battleHtml(c: Campaign, r: BattleReport): string {
  const mine = r.attacker === 0 ? r.won : r.defender === 0 ? !r.won : null;
  const title = mine === null ? 'Battle at sea' : mine ? 'Victory!' : 'Defeat';
  const who = (f: FactionId): string => (f === 0 ? 'You' : islandName(c, f));
  const story = r.attacker === 0 ? `You landed on ${islandName(c, r.defender)}.` : `${islandName(c, r.attacker)} landed on ${r.defender === 0 ? 'your island' : islandName(c, r.defender)}.`;
  const lost = r.rounds.reduce((n, x) => [n[0] + x.attackersLost, n[1] + x.defendersLost], [0, 0]);
  const side = (f: FactionId, won: boolean, n: number, stance: Stance, down: number, guard: number): string =>
    `<div class="gt-cp-army${won ? ' won' : ''}">${portrait(c, f, won ? 'happy' : 'angry')}<b>${esc(who(f))}</b>` +
    `<p>${plural(n, 'soldier')}${guard ? ` \u00b7 ${uiIcon('guard', 16)} ${Math.round(guard)}` : ''}</p>` +
    `<p class="gt-cp-stancechip">${stanceIcon(stance, 20)} ${esc(STANCES[stance].name)}</p><p><em>${down ? `${down} hurt or lost` : 'Nobody lost'}</em></p></div>`;
  const rounds = r.rounds.length
    ? `<ol class="gt-cp-rounds">${r.rounds.map((x, i) => `<li><span class="gt-cp-rnd-h">Round ${i + 1}</span><b>${x.attackersLost}</b> <span aria-label="attackers and defenders down">\u00b7</span> <b>${x.defendersLost}</b></li>`).join('')}</ol>`
    : '';
  const loot = resChips(r.loot);
  const extra = [
    loot ? `<p class="gt-cp-loot">${r.attacker === 0 ? 'You took' : r.defender === 0 ? 'They took' : 'Taken'} ${loot}</p>` : '',
    r.burned ? '<p>A building was set on fire.</p>' : '',
    r.conquered ? `<p><b>${esc(r.defender === 0 ? 'You now pay tribute to ' + islandName(c, r.attacker) + '.' : islandName(c, r.defender) + ' now serves ' + (r.attacker === 0 ? 'you' : islandName(c, r.attacker)) + '.')}</b></p>` : '',
  ].join('');
  return (
    `<div class="fr-dialog-head${mine === false ? ' bad' : ''}"><h2 class="fr-dialog-title">${title}</h2></div>` +
    `<div class="fr-dialog-body fr-scroll">` +
    `<p class="gt-cp-pitch">${esc(story)}</p>` +
    `<div class="gt-cp-versus">${side(r.attacker, r.won, r.attackers, r.attackerStance, lost[0], 0)}<span aria-hidden="true">${uiIcon('sword', 32)}</span>${side(r.defender, !r.won, r.defenders, r.defenderStance, lost[1], r.guard)}</div>` +
    `<p class="gt-cp-verdict">${esc(stanceVerdict(r.attackerStance, r.defenderStance))}</p>${rounds}<div class="gt-cp-spoils">${extra}</div>` +
    `</div>` +
    `<div class="fr-dialog-foot gt-cp-foot-end"><button type="button" class="fr-plate primary" data-pick="ok" data-esc data-default>Continue</button></div>`
  );
}

export function boonHtml(c: Campaign, cancelable: boolean): string {
  const next = nextAge(c, 0);
  const cards = boonOffer(c, 0)
    .map(
      (id, i) =>
        `<button type="button" class="fr-row gt-cp-boon" data-pick="${id}" data-digit="${i + 1}"><span aria-hidden="true">${uiIcon('age', 40)}</span><b>${esc(BOONS[id].name)}</b><span>${esc(BOONS[id].text)}</span><kbd class="fr-kbd" aria-hidden="true">${i + 1}</kbd></button>`,
    )
    .join('');
  return (
    `<div class="fr-dialog-head"><h2 class="fr-dialog-title">${esc(next ? `Welcome to the ${next.name}` : 'A new age')}</h2>${cancelable ? '<button type="button" class="fr-close" data-pick="" data-esc aria-label="Not yet">\u00d7</button>' : ''}</div>` +
    `<div class="fr-dialog-body fr-scroll">` +
    `<p class="gt-cp-pitch">Pick one boon. It lasts for the whole campaign.</p><div class="gt-cp-boons">${cards}</div>` +
    `</div>` +
    (cancelable ? '<div class="fr-dialog-foot gt-cp-foot-end"><button type="button" class="fr-plate" data-pick="" data-esc>Not yet</button></div>' : '')
  );
}

const OUTCOMES: Record<Outcome, [string, string]> = {
  united: ['One sea, one family', 'Every island stands with you.'],
  beacon: ['The Beacon shines', 'You lit the Great Beacon.'],
  points: ['You win!', `Turn ${LAST_TURN} came and your island leads.`],
  'lost-beacon': ['Another light burns', 'A rival lit the Great Beacon first.'],
  'lost-points': ['Time is up', `Turn ${LAST_TURN} came and another island leads.`],
};

export const ranking = (c: Campaign): { f: FactionId; points: number }[] =>
  c.factions.map((f) => ({ f: f.id, points: Math.round(scoreOf(c, f.id)) })).sort((a, b) => b.points - a.points);

export function overHtml(c: Campaign): string {
  const won = c.phase === 'won';
  const [title, text] = OUTCOMES[c.outcome ?? (won ? 'points' : 'lost-points')];
  const rows = ranking(c)
    .map(
      ({ f, points }, i) =>
        `<li class="fr-row${f === 0 ? ' active you' : ''}"><span class="gt-cp-rank">${i + 1}</span>${portrait(c, f, i === 0 ? 'happy' : 'calm', 'small')}<b>${esc(leaderOf(c, f).island)}</b><small>${esc(f === 0 ? 'You' : leaderOf(c, f).name)}</small><em>${points}</em></li>`,
    )
    .join('');
  return (
    `<div class="fr-dialog-head${won ? '' : ' bad'}"><h2 class="fr-dialog-title">${esc(title)}</h2></div>` +
    `<div class="fr-dialog-body fr-scroll">` +
    `<p class="gt-cp-pitch">${esc(text)}</p>` +
    `<ol class="gt-cp-ranking" aria-label="Points">${rows}</ol>` +
    `</div>` +
    `<div class="fr-dialog-foot gt-cp-foot-end"><button type="button" class="fr-plate" data-pick="menu" data-esc>Main menu</button><button type="button" class="fr-plate primary" data-pick="again" data-default>Play again</button></div>`
  );
}
