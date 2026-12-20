import { CHAPTERS, getChapter, getLevel, type DialogueLine, type Mood, type SpeakerId } from '../core';
import type { ArcadeProgress } from '../storage';
import { el, esc, fitToScreen } from './dom';
import {
  ageName,
  chapterLevels,
  chapterNodePositions,
  chapterOfLevel,
  describeLevelObjective,
  levelSeasons,
  starText,
  windingPath,
} from './modes-logic';
import { renderPortrait, SPEAKERS } from './portraits';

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
 * full-width parchment dialogue bar with a typewriter effect.
 */
export class StoryModal {
  private layer = el('div', 'gt-layer gt-story-layer');
  private stage = el('div', 'gt-dlg-stage');
  private topLabel = el('span', 'gt-dlg-scene-label');
  private topTitle = el('span', 'gt-dlg-scene-title');
  private logBtn = el('button', 'gt-dlg-util-btn', 'Log') as HTMLButtonElement;
  private skipBtn = el('button', 'gt-dlg-util-btn gt-dlg-skip', 'Skip') as HTMLButtonElement;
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
  private hintEl = el('span', 'gt-dlg-hint', 'Click, Space or Enter');
  private arrowEl = el('span', 'gt-dlg-arrow', '\u25bc');
  private logLayer = el('div', 'gt-dlg-log');
  private logCard = el('div', 'gt-dlg-log-card gt-paper');
  private logBody = el('div', 'gt-dlg-log-body');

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
    this.skipBtn.innerHTML = `Skip <kbd>Esc</kbd>`;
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
    const logHead = el('div', 'gt-dlg-log-head');
    const logTitle = el('span', 'gt-dlg-log-title', 'Dialogue Log');
    const logClose = el('button', 'gt-settings-close', '\u00d7') as HTMLButtonElement;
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

const COMPASS_SVG = `<svg class="gt-chart-compass" viewBox="0 0 80 80" width="66" height="66" aria-hidden="true">
  <circle cx="40" cy="40" r="30" fill="none" stroke="rgba(110,80,45,0.38)" stroke-width="1.5" stroke-dasharray="3 3"/>
  <path d="M40 8 L45 35 L72 40 L45 45 L40 72 L35 45 L8 40 L35 35 Z" fill="rgba(182,90,59,0.22)" stroke="rgba(110,80,45,0.55)" stroke-width="1.3"/>
  <path d="M40 12 L43 37 L40 40 L37 37 Z" fill="rgba(182,90,59,0.75)"/>
  <text x="40" y="6" text-anchor="middle" font-family="Alegreya, serif" font-size="8" font-weight="700" fill="rgba(90,62,36,0.7)">N</text>
</svg>`;

/** Parchment sea chart showing the 30 Arcade levels paged across 6 age chapters. */
export class ArcadeMapModal {
  private layer = el('div', 'gt-layer gt-map-layer');
  private card = el('div', 'gt-map gt-paper');
  private chapterId = 1;
  private progress: ArcadeProgress = { bestStars: {}, highestUnlocked: 1 };
  private savedLevelId: number | null = null;
  private opener: HTMLElement | null = null;
  private open = false;

  constructor(
    parent: HTMLElement,
    private handlers: {
      onPickLevel(levelId: number): void;
      onReadChapter(chapterId: number): void;
      onBack(): void;
    },
  ) {
    this.layer.setAttribute('aria-hidden', 'true');
    this.card.setAttribute('role', 'dialog');
    this.card.setAttribute('aria-label', 'Arcade sea chart');
    this.card.tabIndex = -1;
    this.layer.appendChild(this.card);
    parent.appendChild(this.layer);

    this.layer.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t === this.layer || t.closest('[data-map="close"]')) {
        this.close();
        this.handlers.onBack();
        return;
      }
      const tab = t.closest<HTMLElement>('[data-chapter]');
      if (tab) {
        this.chapterId = Number(tab.dataset.chapter);
        this.render();
        return;
      }
      if (t.closest('[data-map="prev"]')) {
        this.chapterId = Math.max(1, this.chapterId - 1);
        this.render();
        return;
      }
      if (t.closest('[data-map="next"]')) {
        this.chapterId = Math.min(CHAPTERS.length, this.chapterId + 1);
        this.render();
        return;
      }
      if (t.closest('[data-map="story"]')) {
        this.handlers.onReadChapter(this.chapterId);
        return;
      }
      const node = t.closest<HTMLButtonElement>('[data-level]');
      if (node && !node.disabled) {
        this.handlers.onPickLevel(Number(node.dataset.level));
      }
    });
  }

  get isOpen(): boolean {
    return this.open;
  }

  openMap(progress: ArcadeProgress, savedLevelId: number | null, focusChapter?: number): void {
    this.opener = document.activeElement as HTMLElement | null;
    this.progress = progress;
    this.savedLevelId = savedLevelId;
    this.chapterId = focusChapter ?? chapterOfLevel(progress.highestUnlocked);
    this.open = true;
    this.render();
    show(this.layer, true);
    fitToScreen(this.card);
    this.card.focus({ preventScroll: true });
  }

  refresh(progress: ArcadeProgress, savedLevelId: number | null): void {
    this.progress = progress;
    this.savedLevelId = savedLevelId;
    if (this.open) {
      this.render();
      fitToScreen(this.card);
    }
  }

  close(): void {
    if (!this.open) return;
    this.open = false;
    show(this.layer, false);
    if (this.opener?.isConnected) this.opener.focus({ preventScroll: true });
    this.opener = null;
  }

  private render(): void {
    const chapter = getChapter(this.chapterId) ?? CHAPTERS[0];
    const levels = chapterLevels(chapter.id);
    const positions = chapterNodePositions(levels.length);
    const pathD = windingPath(positions);
    const totalStars = Object.values(this.progress.bestStars).reduce((a, b) => a + b, 0);
    const chapterStars = levels.reduce((a, l) => a + (this.progress.bestStars[l.id] ?? 0), 0);
    const chapterMax = levels.length * 3;
    const bossDone = (this.progress.bestStars[levels[levels.length - 1]?.id ?? 0] ?? 0) >= 1;

    const tabs = CHAPTERS.map((ch) => {
      const chLevels = chapterLevels(ch.id);
      const firstId = chLevels[0]?.id ?? 1;
      const unlocked = firstId <= this.progress.highestUnlocked;
      const on = ch.id === chapter.id;
      const earned = chLevels.reduce((a, l) => a + (this.progress.bestStars[l.id] ?? 0), 0);
      return `<button type="button" class="gt-map-tab${on ? ' on' : ''}${unlocked ? '' : ' locked'}" data-chapter="${ch.id}" aria-pressed="${on}">
        <span class="gt-map-tab-age">${esc(ageName(ch.age))}</span>
        <span class="gt-map-tab-stars">${earned}/${chLevels.length * 3} \u2605</span>
      </button>`;
    }).join('');

    const nodes = levels
      .map((lvl, i) => {
        const pos = positions[i];
        const unlocked = lvl.id <= this.progress.highestUnlocked;
        const stars = this.progress.bestStars[lvl.id] ?? 0;
        const isCurrent = lvl.id === this.progress.highestUnlocked;
        const isSaved = lvl.id === this.savedLevelId;
        const cls = [
          'gt-map-node',
          unlocked ? 'unlocked' : 'locked',
          isCurrent ? 'current' : '',
          lvl.boss ? 'boss' : '',
          stars >= 3 ? 'perfect' : '',
          isSaved ? 'saved' : '',
        ]
          .filter(Boolean)
          .join(' ');
        const style = `left:${(pos.x / 720) * 100}%;top:${(pos.y / 240) * 100}%`;
        const aria = `Level ${lvl.id}: ${lvl.name}${unlocked ? `, ${stars} of 3 stars` : ', locked'}${isSaved ? ', saved run' : ''}`;
        return `<button type="button" class="${cls}" style="${style}" data-level="${lvl.id}"${unlocked ? '' : ' disabled'} aria-label="${esc(aria)}">
          <span class="gt-map-node-num">${lvl.boss ? '\u265a ' : ''}${lvl.id}</span>
          <span class="gt-map-node-stars" aria-hidden="true">${starText(stars)}</span>
          <span class="gt-map-node-name">${esc(lvl.name)}</span>
          ${isSaved ? '<span class="gt-map-node-badge">Saved</span>' : ''}
        </button>`;
      })
      .join('');

    this.card.innerHTML =
      `<div class="gt-settings-head">` +
      `<div><div class="gt-label">Arcade \u00b7 ${totalStars} / 90 \u2605</div>` +
      `<h2 class="gt-brush gt-settings-banner"><span>The Archipelago Chart</span></h2></div>` +
      `<button type="button" class="gt-settings-close" data-map="close" title="Close (Esc)" aria-label="Close sea chart">\u00d7</button>` +
      `</div>` +
      `<div class="gt-map-tabs" role="tablist" aria-label="Chapters">${tabs}</div>` +
      `<div class="gt-map-chapter-head">` +
      `<div><div class="gt-label">Chapter ${chapter.id} \u00b7 ${esc(ageName(chapter.age))}</div>` +
      `<h3 class="gt-map-chapter-title">${esc(chapter.name)} <span class="gt-map-chapter-stars">${chapterStars}/${chapterMax} \u2605</span></h3></div>` +
      `<button type="button" class="gt-chip gt-map-story-btn" data-map="story">${bossDone ? 'Read chapter story' : 'Read intro'}</button>` +
      `</div>` +
      `<div class="gt-chart">` +
      `<svg class="gt-chart-svg" viewBox="0 0 720 240" preserveAspectRatio="xMidYMid meet" aria-hidden="true">` +
      `<path class="gt-chart-wave" d="M 30 48 q 18 -8 36 0 t 36 0 M 540 52 q 16 -7 32 0 t 32 0 M 140 206 q 18 -8 36 0 t 36 0 M 500 200 q 18 -8 36 0 t 36 0" />` +
      `<path class="gt-chart-route-bg" d="${pathD}" />` +
      `<path class="gt-chart-route" d="${pathD}" />` +
      `</svg>` +
      COMPASS_SVG +
      `<div class="gt-chart-nodes">${nodes}</div>` +
      `</div>` +
      `<div class="gt-settings-foot gt-map-foot">` +
      `<button type="button" class="gt-chip" data-map="prev"${chapter.id <= 1 ? ' disabled' : ''}>\u2190 Previous</button>` +
      `<span class="gt-gfx-hint">Click any unlocked island to begin</span>` +
      `<button type="button" class="gt-chip" data-map="next"${chapter.id >= CHAPTERS.length ? ' disabled' : ''}>Next \u2192</button>` +
      `</div>`;
  }
}

/** Pre-level briefing card with Archivist intro, objectives, islands, age, seasons, star thresholds, and Play. */
export class LevelCardModal {
  private layer = el('div', 'gt-layer gt-level-layer');
  private card = el('div', 'gt-level-card gt-paper');
  private levelId = 1;
  private opener: HTMLElement | null = null;
  private open = false;

  constructor(
    parent: HTMLElement,
    private handlers: {
      onPlay(levelId: number): void;
      onContinue(levelId: number): void;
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
      if (t.closest('[data-lv="play"]')) {
        const id = this.levelId;
        this.close();
        this.handlers.onPlay(id);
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

  openLevel(levelId: number, bestStars: number, hasSavedRun: boolean): void {
    const lvl = getLevel(levelId);
    if (!lvl) return;
    this.opener = document.activeElement as HTMLElement | null;
    this.levelId = levelId;
    const ch = getChapter(lvl.chapter);
    const [s1, s2] = levelSeasons(lvl);
    const objs = describeLevelObjective(lvl)
      .map((o) => `<li>${esc(o)}</li>`)
      .join('');
    this.card.innerHTML =
      `<div class="gt-settings-head">` +
      `<div><div class="gt-label">Chapter ${lvl.chapter}: ${esc(ch?.name ?? '')} \u00b7 Level ${lvl.id}${lvl.boss ? ' \u00b7 Boss' : ''}</div>` +
      `<h2 class="gt-brush gt-level-head"><span>${esc(lvl.name)}</span></h2></div>` +
      `<button type="button" class="gt-settings-close" data-lv="close" title="Close (Esc)" aria-label="Close level details">\u00d7</button>` +
      `</div>` +
      `<p class="gt-level-intro">${esc(lvl.summary)}</p>` +
      `<div class="gt-level-meta">` +
      `<span><b>Age</b> ${esc(ageName(lvl.age))}</span>` +
      `<span><b>Islands</b> ${lvl.islands.count}</span>` +
      `<span><b>Seasons</b> ${esc(s1)} \u2192 ${esc(s2)}</span>` +
      `<span><b>Best</b> ${starText(bestStars)}</span>` +
      `</div>` +
      `<div class="gt-level-objs">` +
      `<div class="gt-label">Objectives</div>` +
      `<ul>${objs}</ul>` +
      `</div>` +
      `<div class="gt-level-stars">` +
      `<span>\u2605 ${lvl.starThresholds[0]}</span>` +
      `<span>\u2605\u2605 ${lvl.starThresholds[1]}</span>` +
      `<span>\u2605\u2605\u2605 ${lvl.starThresholds[2]}</span>` +
      `</div>` +
      `<div class="gt-btn-row gt-level-btns">` +
      (hasSavedRun ? `<button type="button" class="gt-btn alt" data-lv="continue">Continue</button>` : '') +
      `<button type="button" class="gt-btn" data-lv="play">${hasSavedRun ? 'Restart' : 'Play'}</button>` +
      `</div>`;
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
