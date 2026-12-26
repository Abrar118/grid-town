import type { GameState, RelicId, StormState } from '../core/types';
import {
  BLESSING_COST,
  POLICIES,
  POWER_SLOTS,
  RELICS,
  STORMS,
  blessingStep,
  canBuyBlessing,
  currentSeason,
  gameMode,
  getLevel,
  isRiddle,
  objectiveProgress,
  stormStrike,
} from '../core';
import type { UIHandlers } from './api';
import { ICON, el, esc, setText, signed } from './dom';
import { bridgeAvailable, formatHudBanner, strikeLine } from './modes-logic';
import { relicIcon } from './relic-icons';
import './twists.css';
import './phone.css';

const RESTART = `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.6-5.9"/><path d="M20 4v5h-5"/></svg>`;

/** Same query as phone.css. */
const PHONE = '(max-width: 760px), (max-height: 480px)';
const CHEVRON = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9.5l6 6 6-6"/></svg>`;
const BRIDGE = `<svg class="gt-bridge-ico" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 7h20M4 7v12M20 7v12M4 17c2-9 14-9 16 0M9 7v4.6M15 7v4.6"/></svg>`;

/** Text that phones hide, leaving a chip's icon and count. */
const word = (text: string): string => `<span class="gt-word">${text}</span>`;

/** Rewrites a button's markup only when `key` changed. */
function setHtml(node: HTMLElement, key: string, html: string): void {
  if (node.dataset.key === key) return;
  node.dataset.key = key;
  node.innerHTML = html;
}

export class Hud {
  private banner = el('div', 'gt-brush gt-turn');
  private season = el('span', 'gt-turn-season');
  private seasonName = el('span');
  private seasonAge = el('span', 'gt-turn-age');
  private turn = el('span', 'gt-turn-count');
  private dot = el('span', 'gt-turn-dot');
  private score = el('div', 'gt-score');
  private goalLabel = el('div', 'gt-label');
  private fill = el('div', 'gt-bar-fill');
  private barText = el('div', 'gt-bar-text');
  private bar = el('div', 'gt-bar');
  private barWrap = el('div', 'gt-bar-wrap');
  private pipBox = el('div', 'gt-pips');
  private pips = [0, 1, 2, 3].map(() => el('span', 'gt-pip'));
  private row = el('div', 'gt-status-row');
  private reroll = el('button', 'gt-chip gt-reroll');
  private undo = el('button', 'gt-chip gt-undo');
  private bridge = el('button', 'gt-chip gt-bridge');
  private bridgeWrap = el('div', 'gt-bridge-row');
  private hazardsBtn = el('button', 'gt-chip gt-hazards');
  private coinBox = el('span', 'gt-coins');
  private coins = el('span', 'gt-coin-n');
  private open = el('span', 'gt-open');
  private hint = el('div', 'gt-score-hint');
  private mute = el('button', 'gt-chip gt-icon');
  private blessing = el('div', 'gt-blessing');
  private blessingText = el('span', 'gt-blessing-text');
  private blessingFill = el('div', 'gt-blessing-fill');
  private blessingBar = el('div', 'gt-blessing-bar');
  private buy = el('button', 'gt-chip gt-buy');
  private objBox = el('aside', 'gt-objectives gt-paper');
  private objList = el('ul', 'gt-obj-list');
  private objKey = '';
  private polBox = el('aside', 'gt-policies gt-paper');
  private polList = el('div', 'gt-pol-list');
  private polKey = '';
  private hintBtn = el('button', 'gt-chip gt-hint-btn');
  private districtsBtn = el('button', 'gt-chip gt-districts-btn');
  private storm = el('div', 'gt-storm');
  private stormName = el('div', 'gt-storm-name');
  private stormBar = el('div', 'gt-storm-bar');
  private stormFill = el('div', 'gt-storm-fill');
  private stormHp = el('div', 'gt-storm-hp');
  private stormLine = el('div', 'gt-storm-line');
  private stormKey = '';
  private relics = el('div', 'gt-relics');
  private relicKey = '';
  private leftKey = '';
  private step = 0;
  private riddle = false;
  private lastScore = -1;
  private lastMuted: boolean | null = null;
  private bridgeActive = false;

  constructor(
    parent: HTMLElement,
    handlers: UIHandlers,
    onOpenSettings: () => void,
    onOpenHelp: () => void,
    onOpenDistricts: () => void,
  ) {
    const hud = el('div', 'gt-hud');
    parent.appendChild(hud);

    const banner = this.banner;
    const sep = el('span', 'gt-turn-sep', '\u00b7');
    this.season.append(this.seasonName, this.seasonAge);
    banner.append(this.dot, this.season, sep, this.turn);
    banner.setAttribute('aria-live', 'polite');

    const card = el('section', 'gt-paper gt-status');
    const top = el('div', 'gt-status-top');
    const left = el('div');
    left.append(el('div', 'gt-label', 'Score'), this.score);
    this.pipBox.setAttribute('aria-hidden', 'true');
    this.pipBox.append(...this.pips);
    top.append(left, this.pipBox);

    this.bar.setAttribute('role', 'progressbar');
    this.bar.append(this.fill, this.barText);
    this.barWrap.append(this.goalLabel, this.bar);

    const meta = el('div', 'gt-status-meta');
    this.coinBox.title = 'Coins: each market level earns 1 a turn; buy wild land with them';
    const coinIcon = el('span', 'gt-coin-ico');
    coinIcon.innerHTML = ICON.coin;
    this.coinBox.append(coinIcon, this.coins);
    meta.append(this.coinBox, this.open);

    this.undo.type = 'button';
    this.undo.addEventListener('click', () => handlers.onUndo());
    this.reroll.type = 'button';
    this.reroll.addEventListener('click', () => (this.riddle ? handlers.onRetryLevel() : handlers.onReroll()));
    this.hintBtn.type = 'button';
    this.hintBtn.title = 'Show a good move (T)';
    this.hintBtn.addEventListener('click', () => handlers.onHint());
    this.districtsBtn.type = 'button';
    this.districtsBtn.title = 'District Book (D)';
    this.districtsBtn.addEventListener('click', onOpenDistricts);
    this.bridge.type = 'button';
    this.bridge.innerHTML = `${BRIDGE}${word('Bridge')}<kbd>X</kbd>`;
    this.bridge.setAttribute('aria-label', 'Bridge');
    this.bridge.title = 'Build a bridge between islands (X)';
    this.bridge.setAttribute('aria-pressed', 'false');
    this.bridge.addEventListener('click', () => handlers.onToggleBridge());
    this.bridgeWrap.append(this.bridge);
    this.bridgeWrap.hidden = true;
    this.hazardsBtn.type = 'button';
    this.hazardsBtn.addEventListener('click', () => handlers.onToggleFreeHazards());
    this.hazardsBtn.hidden = true;
    this.mute.type = 'button';
    this.mute.addEventListener('click', () => handlers.onToggleMute());
    const gfx = el('button', 'gt-chip gt-icon');
    gfx.type = 'button';
    gfx.innerHTML = ICON.graphics;
    gfx.title = 'Graphics settings (G)';
    gfx.setAttribute('aria-label', 'Graphics settings');
    gfx.addEventListener('click', onOpenSettings);
    const help = el('button', 'gt-chip gt-icon');
    help.type = 'button';
    help.innerHTML = ICON.help;
    help.title = 'How to play (H)';
    help.setAttribute('aria-label', 'How to play');
    help.addEventListener('click', onOpenHelp);
    const menu = el('button', 'gt-chip gt-icon');
    menu.type = 'button';
    menu.innerHTML = ICON.menu;
    menu.title = 'Menu';
    menu.setAttribute('aria-label', 'Menu');
    menu.addEventListener('click', () => handlers.onMenu());
    this.row.append(this.reroll, this.undo);
    meta.append(this.mute, help, gfx, menu);

    this.blessingBar.append(this.blessingFill);
    this.blessingBar.setAttribute('role', 'progressbar');
    this.blessingBar.setAttribute('aria-label', 'Blessing progress');
    this.blessingBar.setAttribute('aria-valuemin', '0');
    const blessInfo = el('div', 'gt-blessing-info');
    blessInfo.append(this.blessingText, this.blessingBar);
    this.buy.type = 'button';
    this.buy.addEventListener('click', () => handlers.onBuyBlessing());
    this.blessing.append(blessInfo, this.buy);
    const tools = el('div', 'gt-status-row gt-tools-row');
    tools.append(this.hintBtn, this.districtsBtn);

    card.append(top, this.barWrap, this.hint, meta, this.blessing, this.row, tools, this.bridgeWrap, this.hazardsBtn);

    // Phones: a slim card with a "more" fold, and the turn actions in their own row (moved there, not copied).
    const more = el('button', 'gt-chip gt-more');
    more.type = 'button';
    more.innerHTML = CHEVRON;
    more.setAttribute('aria-label', 'More');
    more.setAttribute('aria-expanded', 'false');
    more.addEventListener('click', () => more.setAttribute('aria-expanded', String(card.classList.toggle('open'))));
    card.append(more);
    const quick = el('div', 'gt-quick');
    const phone = window.matchMedia(PHONE);
    const arrange = (): void => {
      if (phone.matches) {
        quick.append(this.hintBtn, this.undo, this.reroll, this.bridge, menu);
      } else {
        this.row.append(this.reroll, this.undo);
        tools.prepend(this.hintBtn);
        this.bridgeWrap.append(this.bridge);
        meta.append(menu);
      }
    };
    phone.addEventListener('change', arrange);
    arrange();

    this.objBox.hidden = true;
    this.objBox.setAttribute('aria-label', 'Level objectives');
    this.stormBar.setAttribute('role', 'progressbar');
    this.stormBar.setAttribute('aria-valuemin', '0');
    this.stormBar.append(this.stormFill);
    this.storm.append(this.stormName, this.stormBar, this.stormHp, this.stormLine);
    this.storm.hidden = true;
    this.relics.hidden = true;
    this.objBox.append(this.storm, el('div', 'gt-label gt-pol-title', 'Objectives'), this.objList, this.relics);

    this.polBox.hidden = true;
    this.polBox.append(el('div', 'gt-label gt-pol-title', 'Town policies'), this.polList);

    hud.append(banner, card, this.objBox, this.polBox, quick);
  }

  setBridgeActive(active: boolean): void {
    this.bridgeActive = active;
    this.bridge.classList.toggle('on', active);
    this.bridge.setAttribute('aria-pressed', String(active));
  }

  update(s: GameState, muted: boolean, freeUndos = 0): void {
    const mode = gameMode(s);
    const isFree = mode === 'free';
    const isArcade = mode === 'arcade';
    const season = currentSeason(s);
    const banner = formatHudBanner(s);
    const riddle = (this.riddle = isRiddle(s));
    this.banner.classList.toggle('overtime', (s.overtime ?? 0) > 0);

    // The "season · age" tail is its own span so narrow screens can drop it.
    const cut = banner.primary.lastIndexOf(` \u00b7 ${season.name}`);
    setText(this.seasonName, cut < 0 ? banner.primary : banner.primary.slice(0, cut));
    setText(this.seasonAge, cut < 0 ? '' : banner.primary.slice(cut));
    setText(this.turn, banner.secondary);
    this.dot.dataset.season = season.id;

    setText(this.score, String(s.score));
    if (this.lastScore >= 0 && s.score !== this.lastScore) {
      this.score.classList.remove('bump');
      void this.score.offsetWidth;
      this.score.classList.add('bump');
    }
    this.lastScore = s.score;

    this.barWrap.hidden = isFree;
    if (!isFree) {
      const target = banner.target;
      const ratio = target > 0 ? Math.min(1, s.score / target) : 1;
      this.fill.style.transform = `scaleX(${ratio})`;
      this.bar.classList.toggle('met', s.score >= target);
      this.bar.setAttribute('aria-valuenow', String(s.score));
      this.bar.setAttribute('aria-valuemax', String(target));
      setText(this.barText, `${s.score} / ${target}`);
      setText(this.goalLabel, banner.goalLabel);
    }

    this.pipBox.hidden = !banner.showPips;
    this.pips.forEach((p, i) => {
      p.hidden = i >= banner.totalSeasons;
      p.classList.toggle('done', i < banner.seasonIndex);
      p.classList.toggle('now', i === banner.seasonIndex);
    });

    this.coinBox.title = isFree
      ? 'Coins: markets and harbors earn some with every building you place, and so do granted wishes. Spend them on upgrades and putting out fires'
      : 'Coins: each market level earns 1 a turn; buy wild land with them';
    this.coinBox.hidden = riddle;
    this.blessing.hidden = isFree || riddle;
    this.reroll.hidden = isFree;
    this.hint.hidden = isFree;
    this.hazardsBtn.hidden = !isFree;
    if (isFree) {
      const on = s.freeHazards !== false;
      setText(this.hazardsBtn, `Disasters: ${on ? 'On' : 'Off'}`);
      this.hazardsBtn.classList.toggle('on', on);
      this.hazardsBtn.setAttribute('aria-pressed', String(on));
    }

    const canBridge = bridgeAvailable(s);
    this.bridgeWrap.hidden = this.bridge.hidden = !canBridge;
    if (canBridge) {
      this.bridge.disabled = s.phase !== 'placing';
      this.bridge.classList.toggle('on', this.bridgeActive);
      this.bridge.setAttribute('aria-pressed', String(this.bridgeActive));
    }

    this.reroll.disabled = !riddle && !(s.phase === 'placing' && s.rerolls > 0);
    if (riddle) setHtml(this.reroll, 'restart', `${RESTART}${word('Restart')}`);
    else setHtml(this.reroll, `${s.rerolls}`, `${ICON.dice}<span>${word('Reroll (')}${s.rerolls}${word(')')}</span><kbd>R</kbd>`);
    this.reroll.setAttribute('aria-label', riddle ? 'Restart' : `Reroll, ${s.rerolls} left`);
    const undos = isFree ? freeUndos : s.undos;
    this.undo.disabled = riddle ? freeUndos <= 0 : !(s.phase === 'placing' && undos > 0);
    const undoText = riddle ? word('Undo') : `<span>${word('Undo (')}${undos}${word(')')}</span>`;
    setHtml(this.undo, undoText, `${ICON.undo}${undoText}<kbd>U</kbd>`);
    this.undo.setAttribute('aria-label', riddle ? 'Undo' : `Undo, ${undos} left`);

    this.hintBtn.hidden = !isArcade;
    const hints = s.hints ?? 0;
    this.hintBtn.disabled = s.phase !== 'placing' || (!riddle && hints <= 0);
    const hintText = riddle ? word('Hint') : `<span>${word('Hint (')}${hints}${word(')')}</span>`;
    setHtml(this.hintBtn, hintText, `${ICON.bulb}${hintText}<kbd>T</kbd>`);
    this.hintBtn.setAttribute('aria-label', riddle ? 'Hint' : `Hint, ${hints} left`);
    this.districtsBtn.hidden = riddle && !getLevel(s.levelId!)!.objective.some((c) => c.type === 'districts');
    const formed = s.districts?.length ?? 0;
    setHtml(this.districtsBtn, `${formed}`, `<span>Districts ${formed}</span><kbd>D</kbd>`);
    setText(this.coins, String(s.coins));
    setText(this.open, s.requests.length === 1 ? '1 request' : `${s.requests.length} requests`);
    this.open.classList.toggle('some', s.requests.length > 0);
    const extra = s.extraBonus ?? 0;
    setText(this.hint, `Growth ${signed(s.growthBonus)} \u00b7 Requests ${signed(s.requestBonus)}${extra ? ` \u00b7 Extras ${signed(extra)}` : ''}`);
    this.hint.title = extra
      ? 'Score also counts growth, resident request bonuses, and extras from districts, moonstones and calmed storms'
      : 'Score also counts growth and resident request bonuses';
    if (this.lastMuted !== muted) {
      this.lastMuted = muted;
      this.mute.innerHTML = muted ? ICON.muted : ICON.sound;
      const label = muted ? 'Sound off (M)' : 'Sound on (M)';
      this.mute.title = label;
      this.mute.setAttribute('aria-label', label);
      this.mute.setAttribute('aria-pressed', String(muted));
    }

    const progress = s.blessingProgress ?? 0;
    const waiting = s.blessings ?? 0;
    const step = blessingStep(s);
    if (step !== this.step) {
      this.step = step;
      this.blessingBar.setAttribute('aria-valuemax', String(step));
      this.blessing.title = `Every ${step} points you gain earns a Blessing: a choice of 3 power cards`;
    }
    setText(this.blessingText, `Blessing ${progress}/${step}${waiting > 0 ? ` \u00b7 ${waiting} waiting` : ''}`);
    this.blessingFill.style.transform = `scaleX(${progress / step})`;
    this.blessingBar.setAttribute('aria-valuenow', String(progress));
    this.blessing.classList.toggle('glow', waiting > 0 || (s.powerOffer ?? []).length > 0);
    const canBuy = canBuyBlessing(s);
    this.buy.disabled = !canBuy;
    this.buy.innerHTML = `<span>Buy (${BLESSING_COST} coins)</span><kbd>B</kbd>`;
    this.buy.title = canBuy
      ? 'Buy a Blessing: choose a power card (B)'
      : s.coins < BLESSING_COST
        ? `Need ${BLESSING_COST} coins`
        : (s.powerOffer ?? []).length > 0
          ? 'Choose a power card first'
          : `Both power slots are full (${POWER_SLOTS})`;

    if (isArcade) {
      const objs = objectiveProgress(s);
      const okey = objs.map((o) => `${o.done ? 1 : 0}:${o.current}/${o.needed}:${o.label}`).join('|');
      if (okey !== this.objKey) {
        this.objKey = okey;
        this.objList.innerHTML = objs
          .map((o) => {
            const prog = o.needed > 1 ? ` <span class="gt-obj-prog">${o.current}/${o.needed}</span>` : '';
            return `<li class="${o.done ? 'done' : ''}"><span class="gt-obj-mark" aria-hidden="true">${o.done ? '\u2713' : ''}</span><span class="gt-obj-label">${esc(o.label)}${prog}</span></li>`;
          })
          .join('');
      }
      this.updateStorm(s.storm);
      this.updateRelics(s.relics ?? []);
      this.objBox.hidden = objs.length === 0 && !s.storm && !s.relics?.length;
    } else {
      this.objBox.hidden = true;
    }

    const key = s.policies.join('|');
    if (key !== this.polKey) {
      this.polKey = key;
      this.polBox.hidden = s.policies.length === 0;
      this.polList.innerHTML = s.policies
        .map((id) => {
          const p = POLICIES[id];
          return `<div class="gt-pol"><div class="gt-pol-name">${esc(p?.name ?? id)}</div><div class="gt-pol-text">${esc(p?.text ?? '')}</div></div>`;
        })
        .join('');
    }
    this.placePolicies();
  }

  private updateStorm(storm: StormState | undefined): void {
    this.storm.hidden = !storm;
    if (!storm) {
      this.stormKey = '';
      return;
    }
    const { id, hp, maxHp, strikeIn } = storm;
    const strike = stormStrike(storm);
    const key = `${id}:${hp}/${maxHp}:${strikeIn}:${strike}`;
    if (key === this.stormKey) return;
    this.stormKey = key;
    const info = STORMS[id];
    setText(this.stormName, info.name);
    this.storm.title = `${info.text} Calm it with growth, districts and granted wishes. A strike on an empty hex weakens it too.`;
    this.stormBar.setAttribute('aria-label', `${info.name} strength`);
    this.stormBar.setAttribute('aria-valuemax', String(maxHp));
    this.stormBar.setAttribute('aria-valuenow', String(hp));
    this.stormFill.style.transform = `scaleX(${maxHp > 0 ? hp / maxHp : 0})`;
    setText(this.stormHp, hp > 0 ? `${hp} / ${maxHp} strength` : 'Calm');
    this.stormLine.hidden = hp <= 0;
    this.stormLine.className = `gt-storm-line ${strike}`;
    setText(this.stormLine, strikeLine(strike, strikeIn));
  }

  private updateRelics(ids: RelicId[]): void {
    const key = ids.join('|');
    if (key === this.relicKey) return;
    this.relicKey = key;
    this.relics.hidden = ids.length === 0;
    this.relics.innerHTML = ids
      .map((id) => {
        const label = esc(`${RELICS[id].name}: ${RELICS[id].text}`);
        return `<span class="gt-relic" role="img" title="${label}" aria-label="${label}">${relicIcon(id, 20)}</span>`;
      })
      .join('');
  }

  /** The objectives box changes height (storm, relics), so the policies box is placed under it by measuring. */
  private placePolicies(): void {
    const below = !this.objBox.hidden;
    const key = below ? `${this.objKey}/${this.stormKey}/${this.relicKey}/${window.innerWidth}` : '';
    if (key === this.leftKey) return;
    const top = below ? this.objBox.offsetTop + this.objBox.offsetHeight + 14 : 0;
    // Not laid out yet: try again on the next update.
    if (below && !this.objBox.offsetHeight) return;
    this.leftKey = key;
    this.polBox.classList.toggle('below-obj', below);
    this.polBox.style.top = below ? `${top}px` : '';
    this.polBox.style.maxHeight = below ? `calc(100vh - ${top + 300}px)` : '';
  }
}
