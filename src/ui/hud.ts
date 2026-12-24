import type { GameState } from '../core/types';
import {
  BLESSING_COST,
  BLESSING_STEP,
  POLICIES,
  POWER_SLOTS,
  canBuyBlessing,
  currentSeason,
  gameMode,
  objectiveProgress,
} from '../core';
import type { UIHandlers } from './api';
import { ICON, el, esc, setText, signed } from './dom';
import { bridgeAvailable, formatHudBanner } from './modes-logic';

export class Hud {
  private season = el('span', 'gt-turn-season');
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
  private lastScore = -1;
  private lastMuted: boolean | null = null;
  private bridgeActive = false;

  constructor(parent: HTMLElement, handlers: UIHandlers, onOpenSettings: () => void, onOpenHelp: () => void) {
    const hud = el('div', 'gt-hud');
    parent.appendChild(hud);

    const banner = el('div', 'gt-brush gt-turn');
    const sep = el('span', 'gt-turn-sep', '\u00b7');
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
    this.reroll.addEventListener('click', () => handlers.onReroll());
    this.bridge.type = 'button';
    this.bridge.innerHTML = `<span>Bridge</span><kbd>X</kbd>`;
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
    this.blessingBar.setAttribute('aria-valuemax', String(BLESSING_STEP));
    const blessInfo = el('div', 'gt-blessing-info');
    blessInfo.append(this.blessingText, this.blessingBar);
    this.buy.type = 'button';
    this.buy.addEventListener('click', () => handlers.onBuyBlessing());
    this.blessing.append(blessInfo, this.buy);
    this.blessing.title = `Every ${BLESSING_STEP} points you gain earns a Blessing: a choice of 3 power cards`;

    card.append(top, this.barWrap, this.hint, meta, this.blessing, this.row, this.bridgeWrap, this.hazardsBtn);

    this.objBox.hidden = true;
    this.objBox.setAttribute('aria-label', 'Level objectives');
    this.objBox.append(el('div', 'gt-label gt-pol-title', 'Objectives'), this.objList);

    this.polBox.hidden = true;
    this.polBox.append(el('div', 'gt-label gt-pol-title', 'Town policies'), this.polList);

    hud.append(banner, card, this.objBox, this.polBox);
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

    setText(this.season, banner.primary);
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
    this.blessing.hidden = isFree;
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
    this.bridgeWrap.hidden = !canBridge;
    if (canBridge) {
      this.bridge.disabled = s.phase !== 'placing';
      this.bridge.classList.toggle('on', this.bridgeActive);
      this.bridge.setAttribute('aria-pressed', String(this.bridgeActive));
    }

    const canReroll = s.phase === 'placing' && s.rerolls > 0;
    this.reroll.disabled = !canReroll;
    this.reroll.innerHTML = `${ICON.dice}<span>Reroll (${s.rerolls})</span><kbd>R</kbd>`;
    const undos = isFree ? freeUndos : s.undos;
    this.undo.disabled = !(s.phase === 'placing' && undos > 0);
    this.undo.innerHTML = `${ICON.undo}<span>Undo (${undos})</span><kbd>U</kbd>`;
    setText(this.coins, String(s.coins));
    setText(this.open, s.requests.length === 1 ? '1 request' : `${s.requests.length} requests`);
    this.open.classList.toggle('some', s.requests.length > 0);
    setText(this.hint, `Growth ${signed(s.growthBonus)} \u00b7 Requests ${signed(s.requestBonus)}`);
    this.hint.title = 'Score also counts growth and resident request bonuses';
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
    setText(this.blessingText, `Blessing ${progress}/${BLESSING_STEP}${waiting > 0 ? ` \u00b7 ${waiting} waiting` : ''}`);
    this.blessingFill.style.transform = `scaleX(${progress / BLESSING_STEP})`;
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
      this.objBox.hidden = objs.length === 0;
    } else {
      this.objBox.hidden = true;
    }
    this.polBox.classList.toggle('below-obj', isArcade && !this.objBox.hidden);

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
  }
}
