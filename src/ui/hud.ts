import type { BridgeType, GameState, RelicId, StormState } from '../core/types';
import {
  BLESSING_COST,
  BRIDGE_COST_PER_HEX,
  POLICIES,
  POWER_SLOTS,
  RELICS,
  STORMS,
  blessingStep,
  canBuyBlessing,
  currentSeason,
  gameMode,
  getLevel,
  hasRelic,
  isRiddle,
  objectiveProgress,
  stormStrike,
} from '../core';
import type { UIHandlers } from './api';
import { ICON, el, esc, setText, signed } from './dom';
import { BRIDGE_SPRITES, LINK_ICONS, MINIMAP_BEZEL, SEASON_ICONS, STAT_ICONS, UTIL_ICONS, spriteImg } from './frame/icons';
import { stateMinimapSvg } from './minimap';
import { bridgeAvailable, formatHudBanner, strikeLine } from './modes-logic';
import {
  BRIDGE_TYPES,
  LEAK_WARN_ICON,
  TOOL_KEYS,
  arcadeNuclearHud,
  linkCostLabel,
  powerSummary,
  type LinkTool,
} from './nuclear-ui';
import { relicIcon } from './relic-icons';
import './twists.css';
import './phone.css';

const RESTART = `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.6-5.9"/><path d="M20 4v5h-5"/></svg>`;

/** Same query as phone.css. */
const PHONE = '(max-width: 760px), (max-height: 480px)';
const CHEVRON = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9.5l6 6 6-6"/></svg>`;

/** Text that phones hide, leaving a chip's icon and count. */
const word = (text: string): string => `<span class="gt-word">${text}</span>`;

/** Rewrites a button's markup only when `key` changed. */
function setHtml(node: HTMLElement, key: string, html: string): void {
  if (node.dataset.key === key) return;
  node.dataset.key = key;
  node.innerHTML = html;
}

function countBuildings(s: GameState): number {
  let n = 0;
  for (const c of Object.values(s.cells)) if (c.building) n++;
  return n;
}

export class Hud {
  private topBar = el('header', 'gt-top fr-bar fr-bar-top');
  private modeTag = el('span', 'gt-mode-tag');
  private seasonIco = el('img', 'gt-stat-ico') as HTMLImageElement;
  private seasonName = el('span', 'gt-turn-season');
  private seasonAge = el('span', 'gt-turn-age');
  private turn = el('span', 'gt-turn-count');
  private banner = el('div', 'gt-turn');
  private dot = el('span', 'gt-turn-dot');

  // Center telemetry
  private bldStat = el('div', 'gt-stat gt-stat-bld');
  private bldVal = el('span', 'gt-stat-val');
  private divBld = el('span', 'fr-divider gt-div-bld');

  private coinStat = el('div', 'gt-stat gt-stat-coin');
  private coins = el('span', 'gt-stat-val gt-coin-n');
  private divCoin = el('span', 'fr-divider gt-div-coin');

  private goalStat = el('div', 'gt-stat gt-stat-goal');
  private goalLabel = el('span', 'gt-stat-lbl');
  private bar = el('div', 'fr-gauge gt-goal-gauge');
  private fill = el('div', 'fr-gauge-fill gt-bar-fill');
  private barText = el('span', 'gt-stat-val gt-bar-text');
  private divGoal = el('span', 'fr-divider gt-div-goal');

  private powerRow = el('div', 'gt-stat gt-power-hud');
  private powerGauge = el('div', 'fr-gauge gt-power-gauge');
  private powerFill = el('div', 'fr-gauge-fill');
  private powerVal = el('span', 'gt-stat-val gt-power-val');
  private powerSub = el('span', 'gt-stat-lbl');
  private leakPill = el('span', 'gt-leak-pill');
  private leakVal = el('span', 'gt-leak-val');
  private divPower = el('span', 'fr-divider gt-div-power');

  private scoreStat = el('div', 'gt-stat gt-stat-score');
  private score = el('span', 'gt-stat-val gt-score');
  private pipBox = el('div', 'gt-pips');
  private pips = [0, 1, 2, 3].map(() => el('span', 'gt-pip'));
  private phoneDistStat = el('button', 'gt-stat gt-phone-dist-stat') as HTMLButtonElement;
  private phoneDistVal = el('span', 'gt-stat-val');

  // Right utility buttons
  private topRight = el('div', 'gt-top-right');
  private undo = el('button', 'fr-tool-btn gt-util-btn gt-undo');
  private restartBtn = el('button', 'fr-tool-btn gt-util-btn gt-restart');
  private restartTimer = 0;
  private districtsBtn = el('button', 'fr-tool-btn gt-util-btn gt-districts-btn');
  private hazardsBtn = el('button', 'fr-tool-btn gt-util-btn gt-hazards');
  private mute = el('button', 'fr-tool-btn gt-util-btn gt-mute');
  private helpBtn = el('button', 'fr-tool-btn gt-util-btn gt-help-btn');
  private gfxBtn = el('button', 'fr-tool-btn gt-util-btn gt-gfx-btn');
  private menuBtn = el('button', 'fr-tool-btn gt-util-btn gt-menu-btn');
  private more = el('button', 'fr-tool-btn gt-util-btn gt-more');

  // Run-mode bottom command bar (Chart + Blessing left, Hand middle, square Tools right)
  private runDock = el('div', 'gt-run-dock fr-bar fr-bar-bottom');
  private runChartView = el('div', 'gt-chart-viewport');
  private runChartKey = '';
  private sideCard = el('section', 'gt-status');
  private row = el('div', 'gt-status-row');
  private reroll = el('button', 'fr-tool-btn gt-chip gt-reroll');
  private hintBtn = el('button', 'fr-tool-btn gt-chip gt-hint-btn');
  private bridge = el('button', 'fr-tool-btn gt-chip gt-bridge');
  private bridgeWrap = el('div', 'gt-bridge-row');
  private bridgeTypesBox = el('div', 'gt-hud-bridge-types');
  private nuclearLinks = el('div', 'gt-hud-links');
  private nuclearLinksQuick = el('div', 'gt-quick-links');
  private open = el('span', 'gt-open');
  private hint = el('div', 'gt-score-hint');
  private blessing = el('div', 'gt-blessing');
  private blessingText = el('span', 'gt-blessing-text');
  private blessingFill = el('div', 'fr-gauge-fill gt-blessing-fill');
  private blessingBar = el('div', 'fr-gauge gt-blessing-bar');
  private buy = el('button', 'fr-tool-btn gt-chip gt-buy');
  private runUndo = el('button', 'fr-tool-btn gt-chip gt-run-undo');
  private runDist = el('button', 'fr-tool-btn gt-chip gt-run-dist');

  private objBox = el('aside', 'gt-objectives fr-panel');
  private objList = el('ul', 'gt-obj-list');
  private objKey = '';
  private polBox = el('aside', 'gt-policies fr-panel');
  private polList = el('div', 'gt-pol-list');
  private polKey = '';
  private storm = el('div', 'gt-storm');
  private stormName = el('div', 'gt-storm-name');
  private stormBar = el('div', 'fr-gauge gt-storm-bar');
  private stormFill = el('div', 'fr-gauge-fill gt-storm-fill');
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
  private lastSeasonId = '';
  private bridgeActive = false;
  private activeLinkTool: LinkTool | null = null;
  private activeBridgeType: BridgeType = 'timber';
  private bridgeTypeKey = '';
  private linksKey = '';
  private lastState: GameState | null = null;

  constructor(
    parent: HTMLElement,
    handlers: UIHandlers,
    onOpenSettings: () => void,
    onOpenHelp: () => void,
    onOpenDistricts: () => void,
  ) {
    const hud = el('div', 'gt-hud');
    parent.appendChild(hud);

    // Top left: mode + season (+ turn count for run modes)
    const topLeft = el('div', 'gt-top-left');
    this.seasonIco.alt = '';
    this.seasonIco.draggable = false;
    this.banner.setAttribute('aria-live', 'polite');
    this.banner.append(this.dot, this.seasonIco, this.seasonName, this.seasonAge, this.turn);
    topLeft.append(this.modeTag, this.banner);

    // Top center: Buildings | Coins | Goal / Power | Score
    const topCenter = el('div', 'gt-top-center');

    const bldStack = el('div', 'gt-stat-stack');
    bldStack.append(this.bldVal, el('span', 'gt-stat-lbl', 'Buildings'));
    this.bldStat.innerHTML = spriteImg(STAT_ICONS.buildings, 24, 'gt-stat-ico');
    this.bldStat.append(bldStack);

    const coinStack = el('div', 'gt-stat-stack');
    coinStack.append(this.coins, el('span', 'gt-stat-lbl', 'Coins'));
    this.coinStat.innerHTML = spriteImg(STAT_ICONS.coin, 24, 'gt-stat-ico');
    this.coinStat.append(coinStack);

    this.bar.setAttribute('role', 'progressbar');
    this.bar.append(this.fill, el('div', 'fr-gauge-ticks'), el('div', 'fr-gauge-gloss'));
    const goalStack = el('div', 'gt-stat-stack');
    goalStack.append(this.barText, this.goalLabel);
    this.goalStat.append(this.bar, goalStack);

    this.powerGauge.setAttribute('role', 'meter');
    this.powerGauge.setAttribute('aria-label', 'Power used');
    this.powerGauge.append(this.powerFill, el('div', 'fr-gauge-ticks'), el('div', 'fr-gauge-gloss'));
    const pwrStack = el('div', 'gt-stat-stack');
    pwrStack.append(this.powerVal, this.powerSub);
    this.powerRow.innerHTML = spriteImg(STAT_ICONS.power, 24, 'gt-stat-ico');
    this.powerRow.append(this.powerGauge, pwrStack, this.leakPill);
    this.powerRow.setAttribute('role', 'status');
    this.powerRow.setAttribute('aria-live', 'polite');
    this.leakPill.innerHTML = LEAK_WARN_ICON;
    this.leakPill.append(this.leakVal);
    this.leakPill.hidden = true;

    const scoreStack = el('div', 'gt-stat-stack');
    scoreStack.append(this.score, el('span', 'gt-stat-lbl', 'Score'));
    this.scoreStat.innerHTML = spriteImg(STAT_ICONS.score, 24, 'gt-stat-ico');
    this.pipBox.setAttribute('aria-hidden', 'true');
    this.pipBox.append(...this.pips);
    this.scoreStat.append(scoreStack, this.pipBox);

    this.phoneDistStat.type = 'button';
    this.phoneDistStat.innerHTML = spriteImg(UTIL_ICONS.districts, 18, 'gt-stat-ico');
    this.phoneDistStat.append(this.phoneDistVal);
    this.phoneDistStat.addEventListener('click', onOpenDistricts);

    topCenter.append(
      this.bldStat,
      this.divBld,
      this.coinStat,
      this.divCoin,
      this.goalStat,
      this.divGoal,
      this.powerRow,
      this.divPower,
      this.scoreStat,
      this.phoneDistStat,
    );

    // Top right: square brass-and-leather utility buttons
    this.undo.type = 'button';
    this.undo.innerHTML = spriteImg(UTIL_ICONS.undo, 20);
    this.undo.addEventListener('click', () => handlers.onUndo());

    // Free build start-over deletes the town, so it takes a second press.
    this.restartBtn.type = 'button';
    this.armRestart(false);
    this.restartBtn.addEventListener('click', () => {
      const sure = this.restartBtn.classList.contains('armed');
      this.armRestart(!sure);
      if (sure) handlers.onStart('free-new');
    });

    this.districtsBtn.type = 'button';
    this.districtsBtn.innerHTML = spriteImg(UTIL_ICONS.districts, 20);
    this.districtsBtn.title = 'District Book (F)';
    this.districtsBtn.setAttribute('aria-label', 'District Book');
    this.districtsBtn.addEventListener('click', onOpenDistricts);

    this.hazardsBtn.type = 'button';
    this.hazardsBtn.innerHTML = spriteImg(UTIL_ICONS.disasters, 20);
    this.hazardsBtn.addEventListener('click', () => handlers.onToggleFreeHazards());

    this.mute.type = 'button';
    this.mute.innerHTML = spriteImg(UTIL_ICONS.sound, 20);
    this.mute.addEventListener('click', () => handlers.onToggleMute());

    this.helpBtn.type = 'button';
    this.helpBtn.innerHTML = spriteImg(UTIL_ICONS.help, 20);
    this.helpBtn.title = 'How to play (H)';
    this.helpBtn.setAttribute('aria-label', 'How to play');
    this.helpBtn.addEventListener('click', onOpenHelp);

    this.gfxBtn.type = 'button';
    this.gfxBtn.innerHTML = spriteImg(UTIL_ICONS.settings, 20);
    this.gfxBtn.title = 'Settings (G)';
    this.gfxBtn.setAttribute('aria-label', 'Settings');
    this.gfxBtn.addEventListener('click', onOpenSettings);

    this.menuBtn.type = 'button';
    this.menuBtn.innerHTML = spriteImg(UTIL_ICONS.menu, 20);
    this.menuBtn.title = 'Menu';
    this.menuBtn.setAttribute('aria-label', 'Menu');
    this.menuBtn.addEventListener('click', () => handlers.onMenu());

    this.more.type = 'button';
    this.more.innerHTML = CHEVRON;
    this.more.setAttribute('aria-label', 'More');
    this.more.title = 'Show or hide wishes, blessing and undo';
    this.more.setAttribute('aria-expanded', 'false');
    this.more.addEventListener('click', () => moreToggle());
    const moreToggle = (): void => {
      const open = this.sideCard.classList.toggle('open');
      this.more.setAttribute('aria-expanded', String(open));
    };

    this.topRight.append(this.undo, this.restartBtn, this.districtsBtn, this.hazardsBtn, this.mute, this.helpBtn, this.gfxBtn, this.menuBtn, this.more);
    this.topBar.append(topLeft, topCenter, this.topRight);

    // Run-mode side control box (hidden in Free build)
    this.reroll.type = 'button';
    this.reroll.addEventListener('click', () => (this.riddle ? handlers.onRetryLevel() : handlers.onReroll()));
    this.hintBtn.type = 'button';
    this.hintBtn.title = 'Show a good move (T)';
    this.hintBtn.addEventListener('click', () => handlers.onHint());
    this.bridge.type = 'button';
    this.bridge.innerHTML = `${spriteImg(LINK_ICONS.bridge, 18)}${word('Bridge')}<kbd class="fr-kbd">X</kbd>`;
    this.bridge.setAttribute('aria-label', 'Bridge');
    this.bridge.title = 'Build a bridge between islands (X)';
    this.bridge.setAttribute('aria-pressed', 'false');
    this.bridge.addEventListener('click', () => handlers.onToggleBridge());
    this.bridgeWrap.append(this.bridge);
    this.bridgeWrap.hidden = true;

    this.bridgeTypesBox.hidden = true;
    this.bridgeTypesBox.setAttribute('role', 'group');
    this.bridgeTypesBox.setAttribute('aria-label', 'Bridge type');
    this.bridgeTypesBox.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-hud-btype]');
      if (b) handlers.onSelectBridgeType(b.dataset.hudBtype as BridgeType);
    });

    this.nuclearLinks.hidden = true;
    this.nuclearLinks.setAttribute('role', 'group');
    this.nuclearLinks.setAttribute('aria-label', 'Links');
    this.nuclearLinksQuick.hidden = true;
    this.nuclearLinksQuick.setAttribute('role', 'group');
    this.nuclearLinksQuick.setAttribute('aria-label', 'Links');
    const onLinkClick = (e: Event): void => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-hud-link]');
      if (!b || b.disabled) return;
      const tool = b.dataset.hudLink as LinkTool;
      handlers.onSelectLinkTool(this.activeLinkTool === tool ? null : tool);
    };
    this.nuclearLinks.addEventListener('click', onLinkClick);
    this.nuclearLinksQuick.addEventListener('click', onLinkClick);

    this.blessingBar.append(this.blessingFill, el('div', 'fr-gauge-ticks'), el('div', 'fr-gauge-gloss'));
    this.blessingBar.setAttribute('role', 'progressbar');
    this.blessingBar.setAttribute('aria-label', 'Blessing progress');
    this.blessingBar.setAttribute('aria-valuemin', '0');
    const blessInfo = el('div', 'gt-blessing-info');
    blessInfo.append(this.blessingText, this.blessingBar);
    this.buy.type = 'button';
    this.buy.addEventListener('click', () => handlers.onBuyBlessing());
    this.blessing.append(blessInfo, this.buy);

    // Run-mode bottom bar left bay: brass compass chart + Growth/Wishes/Blessing
    const runLeft = el('div', 'gt-run-left');
    const runChartWrap = el('div', 'gt-chart-wrap gt-run-chart-wrap');
    const runGlass = el('div', 'gt-chart-glass');
    const runBezel = document.createElement('img');
    runBezel.className = 'gt-chart-bezel';
    runBezel.src = MINIMAP_BEZEL;
    runBezel.alt = '';
    runBezel.draggable = false;
    runChartWrap.append(this.runChartView, runGlass, runBezel);
    const runMeta = el('div', 'gt-run-meta');
    runMeta.append(this.hint, this.open, this.blessing);
    runLeft.append(runChartWrap, runMeta);

    this.runUndo.type = 'button';
    this.runUndo.addEventListener('click', () => handlers.onUndo());
    this.runDist.type = 'button';
    this.runDist.title = 'District Book (F)';
    this.runDist.addEventListener('click', onOpenDistricts);

    this.row.append(this.reroll, this.hintBtn, this.runUndo, this.buy, this.runDist);
    this.sideCard.append(this.row, this.bridgeWrap, this.nuclearLinks, this.bridgeTypesBox);
    this.runDock.append(runLeft, el('div', 'gt-run-spacer'), this.sideCard);
    this.runDock.hidden = true;

    // Phone quick row for run actions
    const quick = el('div', 'gt-quick');
    const phone = window.matchMedia(PHONE);
    const arrange = (): void => {
      if (phone.matches) {
        quick.append(this.hintBtn, this.reroll, this.bridge);
        this.nuclearLinksQuick.append(this.bridgeTypesBox);
        // The bottom dock is hidden on phones: its panel becomes the drawer under the top bar (the arrow button).
        this.sideCard.prepend(runMeta);
        hud.append(this.sideCard);
      } else {
        runLeft.append(runMeta);
        this.runDock.append(this.sideCard);
        this.row.append(this.reroll, this.hintBtn, this.runUndo, this.buy, this.runDist);
        this.bridgeWrap.append(this.bridge);
        this.sideCard.append(this.bridgeTypesBox);
      }
      if (this.lastState) this.updateLinks(this.lastState);
    };
    phone.addEventListener('change', arrange);
    arrange();

    // Objectives & storm board (top-left under top bar)
    this.objBox.hidden = true;
    this.objBox.setAttribute('aria-label', 'Level objectives');
    this.stormBar.setAttribute('role', 'progressbar');
    this.stormBar.setAttribute('aria-valuemin', '0');
    this.stormBar.append(this.stormFill, el('div', 'fr-gauge-gloss'));
    this.storm.append(this.stormName, this.stormBar, this.stormHp, this.stormLine);
    this.storm.hidden = true;
    this.relics.hidden = true;
    this.objBox.append(this.storm, el('div', 'fr-panel-head gt-pol-title', 'Objectives'), this.objList, this.relics);

    this.polBox.hidden = true;
    this.polBox.append(el('div', 'fr-panel-head gt-pol-title', 'Policies'), this.polList);

    hud.append(this.topBar, this.runDock, this.objBox, this.polBox, quick, this.nuclearLinksQuick);
  }

  private armRestart(on: boolean): void {
    window.clearTimeout(this.restartTimer);
    this.restartBtn.classList.toggle('armed', on);
    this.restartBtn.innerHTML = on ? '<span>Sure?</span>' : RESTART;
    const label = on ? 'Press again to start a new free town' : 'Start a new free town';
    this.restartBtn.title = label;
    this.restartBtn.setAttribute('aria-label', label);
    if (on) this.restartTimer = window.setTimeout(() => this.armRestart(false), 3000);
  }

  setBridgeActive(active: boolean): void {
    this.bridgeActive = active;
    this.bridge.classList.toggle('on', active);
    this.bridge.setAttribute('aria-pressed', String(active));
    if (this.lastState) this.updateLinks(this.lastState);
  }

  setLinkState(tool: LinkTool | null, bridgeType: BridgeType): void {
    this.activeLinkTool = tool;
    this.activeBridgeType = bridgeType;
    if (this.lastState) this.updateLinks(this.lastState);
  }

  update(s: GameState, muted: boolean, freeUndos = 0, linkTool: LinkTool | null = this.activeLinkTool, bridgeType: BridgeType = this.activeBridgeType): void {
    this.lastState = s;
    this.activeLinkTool = linkTool;
    this.activeBridgeType = bridgeType;
    const mode = gameMode(s);
    const isFree = mode === 'free';
    const isArcade = mode === 'arcade';
    const season = currentSeason(s);
    const banner = formatHudBanner(s);
    const riddle = (this.riddle = isRiddle(s));

    this.topBar.classList.toggle('free', isFree);
    this.banner.classList.toggle('overtime', (s.overtime ?? 0) > 0);

    // Mode tag
    setText(this.modeTag, isFree ? 'Free build' : isArcade ? (riddle ? 'Riddle' : `Lv ${s.levelId}`) : mode === 'endless' ? 'Endless' : s.daily ? 'Daily' : 'Island');

    // Season icon + name + turn
    if (season.id !== this.lastSeasonId) {
      this.lastSeasonId = season.id;
      this.seasonIco.src = SEASON_ICONS[season.id] ?? SEASON_ICONS.spring;
    }
    this.dot.dataset.season = season.id;
    const cut = banner.primary.lastIndexOf(` \u00b7 ${season.name}`);
    setText(this.seasonName, isFree ? season.name : cut < 0 ? banner.primary : banner.primary.slice(0, cut));
    setText(this.seasonAge, isFree ? '' : cut < 0 ? '' : banner.primary.slice(cut));
    setText(this.turn, isFree ? '' : banner.secondary);

    // Buildings count (free build)
    this.bldStat.hidden = !isFree;
    this.divBld.hidden = !isFree;
    this.bldStat.title = 'Buildings you have placed';
    if (isFree) setText(this.bldVal, String(countBuildings(s)));
    this.banner.title = isFree ? `Season: ${season.name}` : `${banner.primary}, ${banner.secondary}`;
    this.scoreStat.title = 'Score';

    // Coins
    this.coinStat.hidden = riddle;
    this.divCoin.hidden = riddle;
    setText(this.coins, String(s.coins));
    this.coinStat.title = isFree
      ? 'Coins: markets and harbors earn some when you place. Spend them on upgrades and fires'
      : 'Coins: markets earn 1 a turn; buy land or blessings';

    // Goal tube gauge (run modes)
    this.goalStat.hidden = isFree;
    this.divGoal.hidden = isFree;
    if (!isFree) {
      const target = banner.target;
      const ratio = target > 0 ? Math.min(1, s.score / target) : 1;
      this.fill.style.transform = `scaleX(${ratio})`;
      this.bar.classList.toggle('met', s.score >= target);
      this.bar.setAttribute('aria-valuenow', String(s.score));
      this.bar.setAttribute('aria-valuemax', String(target));
      setText(this.barText, `${s.score} / ${target}`);
      setText(this.goalLabel, banner.goalLabel);
      this.goalStat.title = `Score ${s.score}. Reach ${target} before the season ends`;
    }

    // Power tube gauge & leak countdown
    this.updatePower(s);

    // Score
    setText(this.score, String(s.score));
    if (this.lastScore >= 0 && s.score !== this.lastScore) {
      this.score.classList.remove('bump');
      void this.score.offsetWidth;
      this.score.classList.add('bump');
    }
    this.lastScore = s.score;

    this.pipBox.hidden = !banner.showPips;
    this.pips.forEach((p, i) => {
      p.hidden = i >= banner.totalSeasons;
      p.classList.toggle('done', i < banner.seasonIndex);
      p.classList.toggle('now', i === banner.seasonIndex);
    });

    // Utility buttons
    const undos = isFree ? freeUndos : s.undos;
    this.undo.disabled = riddle ? freeUndos <= 0 : !(s.phase === 'placing' && undos > 0);
    const undoAria = riddle ? 'Undo' : `Undo, ${undos} left`;
    this.undo.setAttribute('aria-label', undoAria);
    this.undo.title = `${undoAria} (U)`;

    this.restartBtn.hidden = !isFree;
    this.hazardsBtn.hidden = !isFree;
    if (isFree) {
      const on = s.freeHazards !== false;
      this.hazardsBtn.classList.toggle('on', on);
      this.hazardsBtn.setAttribute('aria-pressed', String(on));
      this.hazardsBtn.setAttribute('aria-label', `Disasters: ${on ? 'On' : 'Off'}`);
      this.hazardsBtn.title = `Disasters: ${on ? 'On' : 'Off'}`;
    }

    this.districtsBtn.hidden = riddle && !getLevel(s.levelId!)!.objective.some((c) => c.type === 'districts');
    const formed = s.districts?.length ?? 0;
    this.districtsBtn.title = `District Book: ${formed} formed (F)`;
    this.districtsBtn.setAttribute('aria-label', `District Book, ${formed} formed`);
    this.phoneDistStat.hidden = isFree || this.districtsBtn.hidden;
    setText(this.phoneDistVal, String(formed));
    this.phoneDistStat.title = `District Book: ${formed} formed (F)`;
    this.phoneDistStat.setAttribute('aria-label', `District Book, ${formed} formed`);

    if (this.lastMuted !== muted) {
      this.lastMuted = muted;
      this.mute.classList.toggle('on', muted);
      const label = muted ? 'Sound off (M)' : 'Sound on (M)';
      this.mute.title = label;
      this.mute.setAttribute('aria-label', label);
      this.mute.setAttribute('aria-pressed', String(muted));
    }

    // Run-mode bottom command bar (hidden in Free build)
    this.runDock.hidden = isFree;
    this.sideCard.hidden = isFree;
    this.more.hidden = isFree;
    this.blessing.hidden = isFree || riddle;
    this.reroll.hidden = isFree;
    this.hint.hidden = isFree;

    if (!isFree) {
      const ck = `${s.turn}:${s.score}:${s.bridges?.length ?? 0}:${s.maglevs?.length ?? 0}:${Object.keys(s.cells).length}`;
      if (ck !== this.runChartKey) {
        this.runChartKey = ck;
        this.runChartView.innerHTML = stateMinimapSvg(s);
      }
    }

    const canBridge = bridgeAvailable(s) && !isFree;
    const showNuclear = arcadeNuclearHud(s);
    this.bridgeWrap.hidden = this.bridge.hidden = !canBridge || showNuclear;
    if (canBridge && !showNuclear) {
      this.bridge.disabled = s.phase !== 'placing';
      this.bridge.classList.toggle('on', this.bridgeActive);
      this.bridge.setAttribute('aria-pressed', String(this.bridgeActive));
    }
    this.updateLinks(s);

    this.reroll.disabled = !riddle && !(s.phase === 'placing' && s.rerolls > 0);
    if (riddle) setHtml(this.reroll, 'restart', `${RESTART}<span>${word('Restart')}</span>`);
    else setHtml(this.reroll, `${s.rerolls}`, `${ICON.dice}<span>${word('Reroll ')}${s.rerolls}</span><kbd class="fr-kbd">R</kbd>`);
    this.reroll.setAttribute('aria-label', riddle ? 'Restart' : `Reroll, ${s.rerolls} left`);
    this.reroll.title = riddle ? 'Start this riddle again' : `Reroll: swap your cards for new ones, ${s.rerolls} left (R)`;

    this.hintBtn.hidden = !isArcade;
    const hints = s.hints ?? 0;
    this.hintBtn.disabled = s.phase !== 'placing' || (!riddle && hints <= 0);
    const hintText = riddle ? word('Hint') : `<span>${word('Hint ')}${hints}</span>`;
    setHtml(this.hintBtn, hintText, `${ICON.bulb}${hintText}<kbd class="fr-kbd">T</kbd>`);
    this.hintBtn.setAttribute('aria-label', riddle ? 'Hint' : `Hint, ${hints} left`);

    this.runUndo.disabled = riddle ? freeUndos <= 0 : !(s.phase === 'placing' && undos > 0);
    setHtml(this.runUndo, `ru:${undos}`, `${spriteImg(UTIL_ICONS.undo, 18)}<span>Undo ${riddle ? '' : undos}</span><kbd class="fr-kbd">U</kbd>`);
    this.runUndo.setAttribute('aria-label', undoAria);

    this.runDist.hidden = this.districtsBtn.hidden;
    setHtml(this.runDist, `rd:${formed}`, `${spriteImg(UTIL_ICONS.districts, 18)}<span>Districts ${formed}</span><kbd class="fr-kbd">F</kbd>`);
    this.runDist.setAttribute('aria-label', `District Book, ${formed} formed`);

    setText(this.open, s.requests.length === 1 ? '1 wish' : `${s.requests.length} wishes`);
    this.open.classList.toggle('some', s.requests.length > 0);
    this.open.hidden = isFree || s.requests.length === 0;
    const extra = s.extraBonus ?? 0;
    setText(this.hint, `Growth ${signed(s.growthBonus)} \u00b7 Wishes ${signed(s.requestBonus)}${extra ? ` \u00b7 Extra ${signed(extra)}` : ''}`);

    const progress = s.blessingProgress ?? 0;
    const waiting = s.blessings ?? 0;
    const step = blessingStep(s);
    if (step !== this.step) {
      this.step = step;
      this.blessingBar.setAttribute('aria-valuemax', String(step));
      this.blessing.title = `Every ${step} points earns a Blessing`;
    }
    setText(this.blessingText, `Blessing ${progress}/${step}${waiting > 0 ? ` (${waiting})` : ''}`);
    this.blessingFill.style.transform = `scaleX(${progress / step})`;
    this.blessingBar.setAttribute('aria-valuenow', String(progress));
    this.blessing.classList.toggle('glow', waiting > 0 || (s.powerOffer ?? []).length > 0);
    const canBuy = canBuyBlessing(s);
    this.buy.disabled = !canBuy;
    this.buy.innerHTML = `<span>Buy ${BLESSING_COST}</span><kbd class="fr-kbd">B</kbd>`;
    this.buy.title = canBuy
      ? 'Buy a Blessing (B)'
      : s.coins < BLESSING_COST
        ? `Need ${BLESSING_COST} coins`
        : (s.powerOffer ?? []).length > 0
          ? 'Choose a power card first'
          : `All ${POWER_SLOTS} slots full`;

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
      this.polBox.hidden = isFree || s.policies.length === 0;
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
    this.storm.title = info.text;
    this.stormBar.setAttribute('aria-label', `${info.name} strength`);
    this.stormBar.setAttribute('aria-valuemax', String(maxHp));
    this.stormBar.setAttribute('aria-valuenow', String(hp));
    this.stormFill.style.transform = `scaleX(${maxHp > 0 ? hp / maxHp : 0})`;
    setText(this.stormHp, hp > 0 ? `${hp} / ${maxHp}` : 'Calm');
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
    const top = below ? this.objBox.offsetTop + this.objBox.offsetHeight + 10 : 0;
    if (below && !this.objBox.offsetHeight) return;
    this.leftKey = key;
    this.polBox.classList.toggle('below-obj', below);
    this.polBox.style.top = below ? `${top}px` : '';
    this.polBox.style.maxHeight = below ? `calc(100vh - ${top + 260}px)` : '';
  }

  private updatePower(s: GameState): void {
    const p = powerSummary(s);
    this.powerRow.hidden = !p;
    this.divPower.hidden = !p;
    if (!p) return;
    const ratio = p.made > 0 ? Math.min(1, p.used / p.made) : p.used > 0 ? 1 : 0;
    this.powerFill.style.transform = `scaleX(${ratio})`;
    this.powerGauge.classList.toggle('short', p.short);
    this.powerGauge.setAttribute('aria-valuenow', String(p.used));
    this.powerGauge.setAttribute('aria-valuemax', String(Math.max(p.made, p.used, 1)));
    this.powerRow.title = p.title;
    this.powerRow.setAttribute('aria-label', `Power: ${p.used} of ${p.made}${p.short ? ', short of power' : ''}`);
    const powerHtml = `${p.used}<span class="gt-word"> of </span><span class="gt-phone-slash">/</span>${p.made}`;
    if (this.powerVal.dataset.k !== powerHtml) {
      this.powerVal.dataset.k = powerHtml;
      this.powerVal.innerHTML = powerHtml;
    }
    setText(this.powerSub, p.short ? 'Short' : 'Power');
    const hasLeak = p.leakIn !== undefined;
    this.leakPill.hidden = !hasLeak;
    if (hasLeak) {
      setText(this.leakVal, `Leak ${p.leakIn}`);
      this.leakPill.title = `Waste leaks in ${p.leakIn} turn${p.leakIn === 1 ? '' : 's'}`;
      this.leakPill.setAttribute('aria-label', this.leakPill.title);
    }
  }

  private updateLinks(s: GameState): void {
    const show = arcadeNuclearHud(s);
    this.nuclearLinks.hidden = !show;
    this.nuclearLinksQuick.hidden = !show;
    if (!show) {
      this.bridgeTypesBox.hidden = true;
      this.linksKey = '';
      this.bridgeTypeKey = '';
      return;
    }
    const perHex = BRIDGE_COST_PER_HEX - (hasRelic(s, 'ferry-token') ? 1 : 0);
    const disabled = s.phase !== 'placing';
    const tool = this.activeLinkTool;
    const key = `${perHex}:${disabled ? 1 : 0}:${tool ?? ''}`;
    if (key !== this.linksKey) {
      this.linksKey = key;
      const items: { id: 'bridge' | 'road' | 'rail' | 'maglev'; label: string; cost: string; tip: string; icon: string; k: string }[] = [
        { id: 'bridge', label: 'Bridge', cost: `${perHex}/hex`, tip: `Bridge (${perHex} coins/hex)`, icon: LINK_ICONS.bridge, k: TOOL_KEYS.bridge.toUpperCase() },
        { id: 'road', label: 'Road', cost: linkCostLabel(s, 'road'), tip: `Road (${linkCostLabel(s, 'road')} coin/hex)`, icon: LINK_ICONS.road, k: TOOL_KEYS.road.toUpperCase() },
        { id: 'rail', label: 'Rail', cost: linkCostLabel(s, 'rail'), tip: `Railway (${linkCostLabel(s, 'rail')} coin/hex)`, icon: LINK_ICONS.rail, k: TOOL_KEYS.rail.toUpperCase() },
        { id: 'maglev', label: 'Maglev', cost: linkCostLabel(s, 'maglev'), tip: `Maglev (4+ coins)`, icon: LINK_ICONS.maglev, k: TOOL_KEYS.maglev.toUpperCase() },
      ];
      const desktopHtml = items
        .map((it) => {
          const on = tool === it.id;
          return (
            `<button type="button" class="fr-tool-btn gt-hud-link${on ? ' on' : ''}" data-hud-link="${it.id}" aria-pressed="${on}" aria-label="${esc(it.label)}" title="${esc(`${it.tip} (${it.k})`)}"${disabled ? ' disabled' : ''}>` +
            `${spriteImg(it.icon, 18)}<span class="gt-link-label">${esc(it.label)}</span>` +
            `<span class="gt-link-cost">${esc(it.cost)}</span><kbd class="fr-kbd">${esc(it.k)}</kbd>` +
            `</button>`
          );
        })
        .join('');
      this.nuclearLinks.innerHTML = desktopHtml;
      const box = this.bridgeTypesBox.parentElement === this.nuclearLinksQuick ? this.bridgeTypesBox : null;
      const row = this.nuclearLinksQuick.querySelector<HTMLElement>('.gt-quick-links-row') ?? el('div', 'gt-quick-links-row');
      row.innerHTML = desktopHtml;
      this.nuclearLinksQuick.replaceChildren(row);
      if (box) this.nuclearLinksQuick.append(box);
    }

    const showTypes = tool === 'bridge' && !disabled;
    this.bridgeTypesBox.hidden = !showTypes;
    if (!showTypes) {
      this.bridgeTypeKey = '';
      return;
    }
    const tkey = this.activeBridgeType;
    if (tkey !== this.bridgeTypeKey) {
      this.bridgeTypeKey = tkey;
      this.bridgeTypesBox.innerHTML = BRIDGE_TYPES.map((t) => {
        const on = t.id === this.activeBridgeType;
        return (
          `<button type="button" class="fr-tray gt-hud-btype${on ? ' selected on' : ''}" data-hud-btype="${esc(t.id)}" aria-pressed="${on}" aria-label="${esc(`${t.label}: ${t.desc}`)}" title="${esc(`${t.label}: ${t.desc}`)}">` +
          `<img src="${BRIDGE_SPRITES[t.id]}" alt="" draggable="false"><span class="fr-strip">${esc(t.label)}</span>` +
          `</button>`
        );
      }).join('');
      this.bridgeTypesBox.querySelector<HTMLElement>('.selected')?.scrollIntoView?.({ block: 'nearest', inline: 'center' });
    }
  }
}
