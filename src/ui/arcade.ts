import { MARVELS, RELICS, STORMS, getChapter, getLevel, type DialogueLine, type Mood, type SpeakerId } from '../core';
import type { RelicId } from '../core/types';
import type { ArcadeProgress } from '../storage';
import { el, esc, fitToScreen } from './dom';
import { HELP_AFTER, MAX_EQUIPPED, islandSeed, ownedRelics } from './journey';
import { minimapSvg } from './minimap';
import { ageName, describeLevelObjective, levelSeasons, starText } from './modes-logic';
import { renderPortrait, SPEAKERS } from './portraits';
import { relicIcon } from './relic-icons';
import { CHEST_CLOSED_SVG, CHEST_OPEN_SVG } from './campaign/sprites';
import './rewards.css';

export interface StoryScene {
  label: string;
  title: string;
  lines: DialogueLine[];
}

function show(l: HTMLElement, on: boolean): void {
  l.classList.toggle('show', on);
  l.setAttribute('aria-hidden', String(!on));
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

const CHAR_MS = 22;
const COMMA_MS = 85;
const STOP_MS = 160;

interface SlotState {
  speaker: SpeakerId | null;
  mood: Mood;
}

/**
 * Full-screen click-through character dialogue overlay for chapter openings/closings,
 * level intros/outros, and the finale. Keeps two portrait slots (left/right) and a
 * full-width dialogue bar with a typewriter effect.
 */
export class StoryModal {
  private layer = el('div', 'gt-layer gt-story-layer');
  private stage = el('div', 'gt-dlg-stage');
  private topLabel = el('span', 'gt-dlg-scene-label');
  private topTitle = el('span', 'gt-dlg-scene-title');
  private logBtn = el('button', 'fr-tool-btn gt-dlg-util-btn', 'Log') as HTMLButtonElement;
  private skipBtn = el('button', 'fr-plate gt-dlg-util-btn gt-dlg-skip', 'Skip') as HTMLButtonElement;
  private portraitsEl = el('div', 'gt-dlg-portraits');
  private slotLeftEl = el('div', 'gt-dlg-slot left');
  private slotRightEl = el('div', 'gt-dlg-slot right');
  private boxEl = el('div', 'gt-dlg-box');
  private innerEl = el('div', 'gt-dlg-inner');
  private nameplateEl = el('div', 'gt-dlg-nameplate');
  private nameEl = el('span', 'gt-dlg-name');
  private roleEl = el('span', 'gt-dlg-role');
  private textEl = el('p', 'gt-dlg-text');
  private footerEl = el('div', 'gt-dlg-footer');
  private hintEl = el('span', 'gt-dlg-hint', window.matchMedia?.('(hover: none)')?.matches ? 'Tap to go on' : 'Click, Space or Enter');
  private arrowEl = el('span', 'gt-dlg-arrow', '\u25bc');
  private logLayer = el('div', 'gt-dlg-log');
  private logCard = el('div', 'gt-dlg-log-card fr-dialog');
  private logBody = el('div', 'gt-dlg-log-body fr-dialog-body fr-scroll');

  private queue: StoryScene[] = [];
  private lineIndex = 0;
  private leftSlot: SlotState = { speaker: null, mood: 'neutral' };
  private rightSlot: SlotState = { speaker: null, mood: 'neutral' };
  private lastSpeaker: SpeakerId | null = null;
  private history: { speaker: SpeakerId; text: string }[] = [];

  private fullText = '';
  private charPos = 0;
  private typing = false;
  private typeTimer: number | null = null;
  private onDone: (() => void) | null = null;
  private opener: HTMLElement | null = null;
  private open = false;
  private logOpen = false;

  constructor(parent: HTMLElement) {
    this.layer.setAttribute('aria-hidden', 'true');
    this.stage.setAttribute('role', 'dialog');
    this.stage.setAttribute('aria-label', 'Story dialogue');
    this.stage.tabIndex = -1;

    // Top bar: scene tag on left, Log + Skip on right
    const topBar = el('div', 'gt-dlg-top');
    const sceneMeta = el('div', 'gt-dlg-scene-meta');
    sceneMeta.append(this.topLabel, this.topTitle);

    const actions = el('div', 'gt-dlg-actions');
    this.logBtn.type = 'button';
    this.logBtn.dataset.story = 'log';
    this.logBtn.setAttribute('aria-expanded', 'false');

    this.skipBtn.type = 'button';
    this.skipBtn.dataset.story = 'skip';
    this.skipBtn.innerHTML = `Skip <kbd class="fr-kbd">Esc</kbd>`;
    actions.append(this.logBtn, this.skipBtn);
    topBar.append(sceneMeta, actions);

    // Portrait stage
    this.slotLeftEl.setAttribute('aria-hidden', 'true');
    this.slotRightEl.setAttribute('aria-hidden', 'true');
    this.portraitsEl.append(this.slotLeftEl, this.slotRightEl);

    // Full-width bottom dialogue box
    this.nameplateEl.append(this.nameEl, this.roleEl);
    this.arrowEl.setAttribute('aria-hidden', 'true');
    this.footerEl.append(this.hintEl, this.arrowEl);
    this.textEl.setAttribute('aria-live', 'polite');
    this.innerEl.append(this.nameplateEl, this.textEl, this.footerEl);
    this.boxEl.appendChild(this.innerEl);

    // Transcript log drawer
    this.logLayer.setAttribute('aria-hidden', 'true');
    const logHead = el('div', 'fr-dialog-head gt-dlg-log-head');
    const logTitle = el('span', 'fr-dialog-title gt-dlg-log-title', 'Dialogue Log');
    const logClose = el('button', 'fr-close', '\u00d7') as HTMLButtonElement;
    logClose.type = 'button';
    logClose.dataset.story = 'log-close';
    logClose.setAttribute('aria-label', 'Close dialogue log');
    logHead.append(logTitle, logClose);
    this.logCard.append(logHead, this.logBody);
    this.logLayer.appendChild(this.logCard);

    this.stage.append(topBar, this.portraitsEl, this.boxEl, this.logLayer);
    this.layer.appendChild(this.stage);
    parent.appendChild(this.layer);

    this.layer.addEventListener('click', (e) => {
      const t = e.target as HTMLElement | null;
      if (!t) return;
      if (t.closest('[data-story="skip"]')) {
        this.skip();
        return;
      }
      if (t.closest('[data-story="log"]')) {
        this.toggleLog();
        return;
      }
      if (t.closest('[data-story="log-close"]')) {
        this.setLogOpen(false);
        return;
      }
      if (this.logOpen) {
        if (t === this.logLayer) this.setLogOpen(false);
        return;
      }
      this.next();
    });
  }

  get isOpen(): boolean {
    return this.open;
  }

  get isLogOpen(): boolean {
    return this.logOpen;
  }

  get isTyping(): boolean {
    return this.typing;
  }

  /** Play one or more scripted dialogue scenes in order, then call `onDone`. */
  showScenes(scenes: StoryScene[], onDone?: () => void): void {
    const playable = scenes.filter((s) => s.lines.length > 0);
    if (playable.length === 0) {
      onDone?.();
      return;
    }
    this.clearTimer();
    this.opener = document.activeElement as HTMLElement | null;
    this.queue = playable.map((s) => ({ ...s, lines: [...s.lines] }));
    this.lineIndex = 0;
    this.history = [];
    this.resetSlots();
    this.setLogOpen(false);
    this.onDone = onDone ?? null;
    this.open = true;
    show(this.layer, true);
    this.renderCurrentLine();
    this.stage.focus({ preventScroll: true });
  }

  skip(): void {
    if (!this.open) return;
    if (this.logOpen) {
      this.setLogOpen(false);
      return;
    }
    this.finish();
  }

  next(): void {
    if (!this.open || this.logOpen) return;
    if (this.typing) {
      this.revealAll();
      return;
    }
    const scene = this.queue[0];
    if (!scene) {
      this.finish();
      return;
    }
    this.lineIndex += 1;
    if (this.lineIndex >= scene.lines.length) {
      this.queue.shift();
      this.lineIndex = 0;
      if (this.queue.length === 0) {
        this.finish();
        return;
      }
      this.resetSlots();
    }
    this.renderCurrentLine();
  }

  toggleLog(): void {
    if (!this.open) return;
    this.setLogOpen(!this.logOpen);
  }

  private setLogOpen(on: boolean): void {
    this.logOpen = on;
    this.logLayer.classList.toggle('show', on);
    this.logLayer.setAttribute('aria-hidden', String(!on));
    this.logBtn.setAttribute('aria-expanded', String(on));
    if (on) {
      this.logBody.innerHTML = this.history
        .map((entry) => {
          const meta = SPEAKERS[entry.speaker];
          return (
            `<div class="gt-dlg-log-entry">` +
            `<div class="gt-dlg-log-speaker" style="color:${meta.accent}">${esc(meta.name)}</div>` +
            `<div class="gt-dlg-log-text">${esc(entry.text)}</div>` +
            `</div>`
          );
        })
        .join('');
      this.logBody.scrollTop = this.logBody.scrollHeight;
    }
  }

  private resetSlots(): void {
    this.leftSlot = { speaker: null, mood: 'neutral' };
    this.rightSlot = { speaker: null, mood: 'neutral' };
    this.lastSpeaker = null;
    this.slotLeftEl.innerHTML = '';
    this.slotRightEl.innerHTML = '';
    this.slotLeftEl.className = 'gt-dlg-slot left';
    this.slotRightEl.className = 'gt-dlg-slot right';
  }

  private assignSlot(speaker: SpeakerId, mood: Mood): 'left' | 'right' {
    let side: 'left' | 'right';
    if (this.leftSlot.speaker === speaker) {
      side = 'left';
    } else if (this.rightSlot.speaker === speaker) {
      side = 'right';
    } else if (this.leftSlot.speaker === null) {
      side = 'left';
    } else if (this.rightSlot.speaker === null) {
      side = 'right';
    } else {
      side = this.lastSpeaker === this.leftSlot.speaker ? 'right' : 'left';
    }

    const slot = side === 'left' ? this.leftSlot : this.rightSlot;
    const node = side === 'left' ? this.slotLeftEl : this.slotRightEl;
    const changedPortrait = slot.speaker !== speaker || slot.mood !== mood;
    const entering = slot.speaker !== speaker;
    slot.speaker = speaker;
    slot.mood = mood;
    this.lastSpeaker = speaker;

    if (changedPortrait) {
      node.innerHTML = `<div class="gt-dlg-portrait-wrap">${renderPortrait(speaker, mood)}</div>`;
      node.dataset.speaker = speaker;
    }
    if (entering) {
      node.classList.remove('present');
      // Force reflow so the slide-up animation fires cleanly when a new character enters
      if (!prefersReducedMotion()) void node.offsetWidth;
      node.classList.add('present');
    }

    const leftActive = side === 'left';
    this.slotLeftEl.classList.toggle('active', leftActive && this.leftSlot.speaker !== null);
    this.slotLeftEl.classList.toggle('inactive', !leftActive && this.leftSlot.speaker !== null);
    this.slotRightEl.classList.toggle('active', !leftActive && this.rightSlot.speaker !== null);
    this.slotRightEl.classList.toggle('inactive', leftActive && this.rightSlot.speaker !== null);

    return side;
  }

  private renderCurrentLine(): void {
    const scene = this.queue[0];
    const line = scene?.lines[this.lineIndex];
    if (!scene || !line) {
      this.finish();
      return;
    }

    this.topLabel.textContent = scene.label;
    this.topTitle.textContent = scene.title;

    const mood: Mood = line.mood ?? 'neutral';
    const side = this.assignSlot(line.speaker, mood);
    const meta = SPEAKERS[line.speaker];

    this.nameEl.textContent = meta.name;
    this.roleEl.textContent = meta.role;
    this.nameplateEl.dataset.side = side;
    this.nameplateEl.style.setProperty('--speaker-accent', meta.accent);
    this.nameplateEl.style.setProperty('--speaker-accent-dark', meta.accentDark);
    this.boxEl.style.setProperty('--speaker-accent', meta.accent);

    this.history.push({ speaker: line.speaker, text: line.text });
    this.startTyping(line.text);
  }

  private startTyping(text: string): void {
    this.clearTimer();
    this.fullText = text;
    if (prefersReducedMotion()) {
      this.revealAll();
      return;
    }
    this.charPos = 0;
    this.typing = true;
    this.textEl.textContent = '';
    this.boxEl.classList.remove('line-done');
    this.arrowEl.classList.remove('visible');
    this.scheduleNextChar();
  }

  private scheduleNextChar(): void {
    if (!this.typing) return;
    if (this.charPos >= this.fullText.length) {
      this.revealAll();
      return;
    }
    this.charPos += 1;
    const shown = this.fullText.slice(0, this.charPos);
    this.textEl.textContent = shown;
    if (this.charPos >= this.fullText.length) {
      this.revealAll();
      return;
    }
    const ch = shown[shown.length - 1];
    let delay = CHAR_MS;
    if (ch === '.' || ch === '!' || ch === '?' || ch === '\u2014' || ch === '\u2026') delay = STOP_MS;
    else if (ch === ',' || ch === ';' || ch === ':') delay = COMMA_MS;
    this.typeTimer = window.setTimeout(() => this.scheduleNextChar(), delay);
  }

  private revealAll(): void {
    this.clearTimer();
    this.typing = false;
    this.charPos = this.fullText.length;
    this.textEl.textContent = this.fullText;
    this.boxEl.classList.add('line-done');
    this.arrowEl.classList.add('visible');
  }

  private clearTimer(): void {
    if (this.typeTimer !== null) {
      window.clearTimeout(this.typeTimer);
      this.typeTimer = null;
    }
  }

  private finish(): void {
    this.clearTimer();
    this.typing = false;
    this.setLogOpen(false);
    const cb = this.onDone;
    this.queue = [];
    this.lineIndex = 0;
    this.history = [];
    this.onDone = null;
    this.open = false;
    this.resetSlots();
    show(this.layer, false);
    if (this.opener?.isConnected) this.opener.focus({ preventScroll: true });
    this.opener = null;
    cb?.();
  }
}

/** Taking a relic: a second tap puts it back, and a third one replaces the oldest. */
export function pickRelic(equipped: RelicId[], id: RelicId): RelicId[] {
  return equipped.includes(id) ? equipped.filter((r) => r !== id) : [...equipped, id].slice(-MAX_EQUIPPED);
}

/** Pre-level briefing card: the island, objectives, special hexes, storm, star thresholds, relics and Play. */
export class LevelCardModal {
  private layer = el('div', 'gt-layer gt-level-layer');
  private card = el('div', 'gt-level-card fr-dialog');
  private levelId = 1;
  private equipped: RelicId[] = [];
  private helped = false;
  private opener: HTMLElement | null = null;
  private open = false;

  constructor(
    parent: HTMLElement,
    private handlers: {
      onPlay(levelId: number, helped: boolean): void;
      onContinue(levelId: number): void;
      onEquip(relics: RelicId[]): void;
      onClose(): void;
    },
  ) {
    this.layer.setAttribute('aria-hidden', 'true');
    this.card.setAttribute('role', 'dialog');
    this.card.setAttribute('aria-label', 'Level details');
    this.card.tabIndex = -1;
    this.layer.appendChild(this.card);
    parent.appendChild(this.layer);

    this.layer.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t === this.layer || t.closest('[data-lv="close"]')) {
        this.close();
        this.handlers.onClose();
        return;
      }
      const relic = t.closest<HTMLElement>('[data-relic]');
      if (relic) {
        this.equipped = pickRelic(this.equipped, relic.dataset.relic as RelicId);
        for (const b of this.card.querySelectorAll<HTMLElement>('[data-relic]')) {
          b.setAttribute('aria-pressed', String(this.equipped.includes(b.dataset.relic as RelicId)));
        }
        this.handlers.onEquip([...this.equipped]);
        return;
      }
      const help = t.closest<HTMLElement>('[data-lv="help"]');
      if (help) {
        this.helped = !this.helped;
        help.setAttribute('aria-pressed', String(this.helped));
        return;
      }
      if (t.closest('[data-lv="play"]')) {
        const id = this.levelId;
        this.close();
        this.handlers.onPlay(id, this.helped);
        return;
      }
      if (t.closest('[data-lv="continue"]')) {
        const id = this.levelId;
        this.close();
        this.handlers.onContinue(id);
      }
    });
  }

  get isOpen(): boolean {
    return this.open;
  }

  openLevel(levelId: number, progress: ArcadeProgress, hasSavedRun: boolean): void {
    const lvl = getLevel(levelId);
    if (!lvl) return;
    this.opener = document.activeElement as HTMLElement | null;
    this.levelId = levelId;
    const owned = lvl.riddle ? [] : ownedRelics(progress);
    this.equipped = progress.equipped.filter((r) => owned.includes(r)).slice(-MAX_EQUIPPED);
    this.helped = !lvl.riddle && (progress.fails[levelId] ?? 0) >= HELP_AFTER;

    const [s1, s2] = levelSeasons(lvl);
    const fact = (name: string, value: string): string => `<span><b>${name}</b> ${value}</span>`;
    const objs = describeLevelObjective(lvl)
      .map((o) => `<li>${esc(o)}</li>`)
      .join('');
    const marvels = [...new Set(lvl.marvels ?? [])]
      .map((id) => `<span class="gt-lv-marvel" title="${esc(MARVELS[id].text)}">${esc(MARVELS[id].name)}</span>`)
      .join('');
    const storm = lvl.storm ? STORMS[lvl.storm.id] : null;
    const relics = owned
      .map(
        (id) =>
          `<button type="button" class="gt-lv-relic" data-relic="${id}" aria-pressed="${this.equipped.includes(id)}" title="${esc(RELICS[id].text)}">${relicIcon(id, 30)}<span>${esc(RELICS[id].name)}</span></button>`,
      )
      .join('');

    this.card.innerHTML =
      `<div class="fr-dialog-head gt-lv-head">` +
      `<div><div class="gt-lv-sub">Chapter ${lvl.chapter}: ${esc(getChapter(lvl.chapter)?.name ?? '')} \u00b7 ${lvl.riddle ? 'Riddle' : lvl.boss ? 'Boss' : `Level ${lvl.id}`}</div>` +
      `<h2 class="fr-dialog-title">${esc(lvl.name)}</h2></div>` +
      `<button type="button" class="fr-close" data-lv="close" title="Close (Esc)" aria-label="Close level details">\u00d7</button>` +
      `</div>` +
      `<div class="fr-dialog-body fr-scroll gt-lv-body">` +
      `<div class="gt-lv-main">` +
      `<p class="gt-level-intro">${esc(lvl.summary)}</p>` +
      `<div class="gt-lv-cols">` +
      `<div class="gt-lv-map">${minimapSvg(islandSeed(progress, lvl), lvl)}</div>` +
      `<div class="gt-lv-facts">` +
      `<div class="gt-level-meta">` +
      fact('Age', esc(ageName(lvl.age))) +
      (lvl.riddle
        ? `<span>${lvl.riddle.hand.length} cards, no luck</span>`
        : fact('Seasons', `${esc(s1)} \u2192 ${esc(s2)}, ${lvl.turns ?? 8} turns each`)) +
      fact('Best', starText(progress.bestStars[levelId] ?? 0)) +
      `</div>` +
      `<div class="gt-level-objs"><div class="gt-lv-label">Objectives</div><ul>${objs}</ul></div>` +
      (marvels ? `<div class="gt-lv-marvels">${marvels}</div>` : '') +
      (storm
        ? `<div class="gt-lv-storm"><b>${esc(storm.name)}</b> ${esc(storm.text)} <em>Strength ${lvl.storm!.hp}</em></div>`
        : '') +
      `<div class="gt-level-stars">` +
      lvl.starThresholds.map((v, i) => `<span>${'\u2605'.repeat(i + 1)} ${v}</span>`).join('') +
      `</div>` +
      (lvl.riddle ? `<p class="gt-lv-note">Same island and cards every time. Undo as much as you like.</p>` : '') +
      `</div></div></div>` +
      `<div class="gt-lv-side">` +
      (relics ? `<div class="gt-lv-label">Relics: take ${MAX_EQUIPPED}</div><div class="gt-lv-relics">${relics}</div>` : '') +
      (this.helped
        ? `<button type="button" class="gt-lv-help" data-lv="help" aria-pressed="true">${relicIcon('helping-hand', 30)}<span><b>Helping Hand</b>: lower goals, 4 more coins, +1 reroll a season</span><i class="gt-lv-switch" aria-hidden="true"></i></button>`
        : '') +
      `</div></div>` +
      `<div class="fr-dialog-foot gt-lv-foot">` +
      `<button type="button" class="fr-plate" data-lv="close">Map</button>` +
      `<div class="gt-lv-btns">` +
      (hasSavedRun ? `<button type="button" class="fr-plate primary" data-lv="continue">Continue</button>` : '') +
      `<button type="button" class="fr-plate${hasSavedRun ? '' : ' primary'}" data-lv="play">${hasSavedRun ? 'Restart' : 'Play'}</button>` +
      `</div></div>`;
    this.open = true;
    show(this.layer, true);
    fitToScreen(this.card);
    this.card.focus({ preventScroll: true });
  }

  close(): void {
    if (!this.open) return;
    this.open = false;
    show(this.layer, false);
    if (this.opener?.isConnected) this.opener.focus({ preventScroll: true });
    this.opener = null;
  }
}

/** Longest part of the chest opening (see rewards.css); after it the buttons act. */
const CHEST_MS = 1500;

/** A chest opens: it shakes, the lid flips, and the relic rises out. A click skips to the end. */
export class RelicModal {
  private layer = el('div', 'gt-layer gt-chest-layer');
  private card = el('div', 'gt-chest fr-dialog');
  private onDone: ((equip: boolean) => void) | null = null;
  private timer: number | undefined;
  private opener: HTMLElement | null = null;
  private shown = false;

  constructor(parent: HTMLElement) {
    this.layer.setAttribute('aria-hidden', 'true');
    this.card.setAttribute('role', 'dialog');
    this.card.setAttribute('aria-label', 'A chest opens');
    this.card.tabIndex = -1;
    this.layer.appendChild(this.card);
    parent.appendChild(this.layer);

    this.layer.addEventListener('click', (e) => {
      if (!this.card.classList.contains('done')) {
        this.skip();
        return;
      }
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-chest]');
      if (b) this.finish(b.dataset.chest === 'take');
    });
  }

  get isOpen(): boolean {
    return this.shown;
  }

  open(relic: RelicId, onDone: (equip: boolean) => void): void {
    this.opener = document.activeElement as HTMLElement | null;
    this.onDone = onDone;
    this.card.innerHTML =
      `<div class="fr-dialog-head gt-chest-head"><h2 class="fr-dialog-title">A chest opens</h2></div>` +
      `<div class="fr-dialog-body gt-chest-body">` +
      `<div class="gt-chest-stage"><div class="gt-chest-rays"></div><div class="gt-chest-box"><img class="gt-chest-img closed" src="${CHEST_CLOSED_SVG}" width="160" height="160" alt="" draggable="false" aria-hidden="true"><img class="gt-chest-img opened" src="${CHEST_OPEN_SVG}" width="160" height="160" alt="" draggable="false" aria-hidden="true"></div><div class="gt-chest-relic"><span class="gt-chest-medal">${relicIcon(relic, 68)}</span></div></div>` +
      `<div class="gt-chest-info">` +
      `<h3 class="gt-chest-name">${esc(RELICS[relic].name)}</h3>` +
      `<p class="gt-chest-text">${esc(RELICS[relic].text)}</p>` +
      `</div></div>` +
      `<div class="fr-dialog-foot gt-chest-foot">` +
      `<button type="button" class="fr-plate" data-chest="bag">Put it in the bag</button>` +
      `<button type="button" class="fr-plate primary" data-chest="take">Take it along</button>` +
      `</div>`;
    this.card.classList.toggle('done', prefersReducedMotion());
    this.shown = true;
    show(this.layer, true);
    fitToScreen(this.card);
    this.card.focus({ preventScroll: true });
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.skip(), CHEST_MS);
  }

  private skip(): void {
    this.card.classList.add('done');
  }

  /** Escape: the relic goes in the bag, so a chest is never left half open. */
  close(): void {
    this.finish(false);
  }

  private finish(equip: boolean): void {
    if (!this.shown) return;
    window.clearTimeout(this.timer);
    this.shown = false;
    show(this.layer, false);
    if (this.opener?.isConnected) this.opener.focus({ preventScroll: true });
    this.opener = null;
    const cb = this.onDone;
    this.onDone = null;
    cb?.(equip);
  }
}
