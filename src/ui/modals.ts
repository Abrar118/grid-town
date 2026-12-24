import type { GameState } from '../core/types';
import { POLICIES, SEASONS, endlessTarget, gameMode, getLevel, objectiveProgress } from '../core';
import { PRESET_LABELS } from '../render/graphics';
import type { StartMode, RunSummary, ThumbnailFn, TitleInfo, UIHandlers } from './api';
import { AchievementsModal, CardsModal } from './collection';
import { ICON, el, esc, fitToScreen } from './dom';
import { starText } from './modes-logic';

function layer(cls: string): HTMLElement {
  const l = el('div', `gt-layer ${cls}`);
  l.setAttribute('aria-hidden', 'true');
  return l;
}

function show(l: HTMLElement, on: boolean): void {
  l.classList.toggle('show', on);
  l.setAttribute('aria-hidden', String(!on));
}

function unlockLine(u: string): string {
  return /^unlock/i.test(u) ? u : `Unlocks ${u}`;
}

/** The daily seed is YYYYMMDD. */
function dailyDate(seed: number): string {
  const d = String(seed);
  const month = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(d.slice(4, 6)) - 1];
  return `${Number(d.slice(6, 8))} ${month} ${d.slice(0, 4)}`;
}

export class Modals {
  private title = layer('gt-title-layer');
  private policy = layer('gt-policy-layer');
  private over = layer('gt-over-layer');
  private policyKey = '';
  private overKey = '';
  private summary: RunSummary | null = null;
  private lastState: GameState | null = null;
  private info: TitleInfo | null = null;
  private cards: CardsModal;
  private achievements: AchievementsModal;
  titleVisible = false;

  constructor(parent: HTMLElement, private handlers: UIHandlers, private onOpenSettings: () => void, thumb: ThumbnailFn) {
    parent.append(this.policy, this.over, this.title);
    this.cards = new CardsModal(parent, thumb);
    this.achievements = new AchievementsModal(parent);
    this.title.innerHTML = `
      <div class="gt-title-card gt-paper" role="dialog" aria-label="Grid Town">
        <div class="gt-label">A cozy island puzzle</div>
        <h1 class="gt-brush gt-title-banner"><span>Grid Town</span></h1>
        <ol class="gt-howto">
          <li>Play a card onto an empty hex. Every building scores from its neighbours.</li>
          <li>The right neighbours make buildings grow, and growth can chain.</li>
          <li>Reach each season's score target to keep the town alive.</li>
        </ol>
        <div class="gt-best" data-slot="best"></div>
        <div class="gt-btn-row gt-title-actions" data-slot="btns"></div>
      </div>`;
    this.title.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t.closest('[data-act="ach"]')) {
        this.achievements.setOpen(true, this.info!);
        return;
      }
      if (t.closest('[data-act="cards"]')) {
        this.cards.setOpen(true, this.info!);
        return;
      }
      if (t.closest('[data-act="gfx"]')) {
        this.onOpenSettings();
        return;
      }
      if (t.closest('[data-act="arcade"]')) {
        this.handlers.onOpenArcade();
        return;
      }
      if (t.closest('[data-act="continue"]')) {
        this.hideTitle();
        this.handlers.onContinue();
        return;
      }
      const b = t.closest<HTMLElement>('[data-mode]');
      if (!b) return;
      // Starting over deletes the saved town, so it takes a second click.
      if (b.dataset.mode?.endsWith('-new') && !b.classList.contains('armed')) {
        b.classList.add('armed');
        b.textContent = 'Replace old town?';
        return;
      }
      this.hideTitle();
      this.summary = null;
      this.handlers.onStart(b.dataset.mode as StartMode);
    });
    this.over.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      const act = t.closest<HTMLElement>('[data-over]')?.dataset.over;
      if (act === 'next') {
        this.summary = null;
        this.handlers.onNextLevel();
        return;
      }
      if (act === 'retry') {
        this.summary = null;
        this.handlers.onRetryLevel();
        return;
      }
      if (act === 'map') {
        this.summary = null;
        show(this.over, false);
        this.handlers.onOpenArcade();
        return;
      }
      if (act === 'menu') {
        this.summary = null;
        show(this.over, false);
        this.handlers.onMenu();
        return;
      }
      const b = t.closest<HTMLElement>('[data-mode]');
      if (!b) return;
      this.summary = null;
      this.handlers.onStart(b.dataset.mode as StartMode);
    });
    this.policy.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-policy]');
      if (b) this.handlers.onChoosePolicy(b.dataset.policy as never);
    });
  }

  private slot(name: string): HTMLElement {
    return this.title.querySelector<HTMLElement>(`[data-slot="${name}"]`)!;
  }

  showTitle(info: TitleInfo): void {
    this.info = info;
    this.summary = null;
    this.slot('best').innerHTML =
      info.bestOverall > 0 || info.bestToday > 0
        ? `<span>Best <b>${info.bestOverall}</b></span><span>Best today <b>${info.bestToday}</b></span>`
        : '';
    this.slot('btns').innerHTML =
      `<div class="gt-title-primary">` +
      `<button type="button" class="gt-btn" data-act="arcade">Arcade</button>` +
      (info.canContinue
        ? `<button type="button" class="gt-btn alt" data-act="continue">${esc(info.continueLabel ?? 'Continue')}</button>`
        : '') +
      `</div>` +
      `<div class="gt-title-modes">` +
      `<button type="button" class="gt-chip gt-mode-btn" data-mode="random">New island</button>` +
      `<button type="button" class="gt-chip gt-mode-btn" data-mode="daily">Daily island</button>` +
      `<button type="button" class="gt-chip gt-mode-btn" data-mode="endless">${info.hasEndlessRun ? 'My endless run' : 'Endless'}</button>` +
      (info.hasEndlessRun ? `<button type="button" class="gt-chip gt-mode-btn" data-mode="endless-new">New endless</button>` : '') +
      `<button type="button" class="gt-chip gt-mode-btn" data-mode="free">${info.hasFreeTown ? 'My free town' : 'Free build'}</button>` +
      (info.hasFreeTown ? `<button type="button" class="gt-chip gt-mode-btn" data-mode="free-new">New free town</button>` : '') +
      `</div>` +
      `<div class="gt-title-links">` +
      `<button type="button" class="gt-link" data-act="cards">Cards</button>` +
      `<span class="gt-title-dot" aria-hidden="true">\u00b7</span>` +
      `<button type="button" class="gt-link" data-act="ach">Achievements (${info.achievements.filter((a) => a.earned).length}/${info.achievements.length})</button>` +
      `<span class="gt-title-dot" aria-hidden="true">\u00b7</span>` +
      `<button type="button" class="gt-link" data-act="gfx">Graphics: ${esc(PRESET_LABELS[info.graphics.preset])}</button>` +
      `</div>`;
    this.titleVisible = true;
    show(this.title, true);
    fitToScreen(this.title.querySelector<HTMLElement>('.gt-title-card')!);
    // Focus the dialog itself (not a button) so keyboard and screen-reader users land in it
    // without a focus ring showing on a button at every launch; Tab reaches the buttons.
    this.title.tabIndex = -1;
    this.title.focus({ preventScroll: true });
  }

  /** True while the Cards or Achievements page is open on top of the title. */
  get pageOpen(): boolean {
    return this.cards.isOpen || this.achievements.isOpen;
  }

  closePage(): void {
    this.cards.setOpen(false);
    this.achievements.setOpen(false);
  }

  hideTitle(): void {
    this.titleVisible = false;
    show(this.title, false);
  }

  showSummary(sum: RunSummary): void {
    this.summary = sum;
    this.overKey = '';
    if (this.lastState) this.updateOver(this.lastState);
  }

  /** Temporarily hides the game-over postcard while an outro/chapter story scene plays. */
  setOverSuppressed(suppressed: boolean): void {
    this.overSuppressed = suppressed;
    if (this.lastState) this.updateOver(this.lastState);
  }

  private overSuppressed = false;

  update(s: GameState): void {
    this.lastState = s;
    this.updatePolicy(s);
    this.updateOver(s);
  }

  private updatePolicy(s: GameState): void {
    const on = s.phase === 'choosingPolicy' && s.policyOffer.length > 0;
    if (on) {
      const key = `${s.policyOffer.join(',')}|${s.policies.length}|${s.seasonsCompleted ?? 0}`;
      if (key !== this.policyKey) {
        this.policyKey = key;
        const mode = gameMode(s);
        const ended =
          mode === 'arcade' || mode === 'endless'
            ? SEASONS[s.seasonIndex % SEASONS.length]
            : SEASONS[Math.min(s.policies.length, SEASONS.length - 1)];
        const target =
          mode === 'endless'
            ? endlessTarget(Math.max(0, (s.seasonsCompleted ?? 1) - 1))
            : mode === 'arcade'
              ? s.seasonTargets[Math.max(0, (s.seasonsCompleted ?? 1) - 1)] ?? 0
              : s.seasonTargets[Math.min(s.policies.length, s.seasonTargets.length - 1)] ?? 0;
        const cards = s.policyOffer
          .map((id, i) => {
            const p = POLICIES[id];
            return `<button type="button" class="gt-pol-card gt-paper" data-policy="${esc(id)}" style="--i:${i}">
              <span class="gt-pol-seal">${ICON.seal}</span>
              <span class="gt-pol-card-name">${esc(p?.name ?? id)}</span>
              <span class="gt-pol-card-text">${esc(p?.text ?? '')}</span>
              <span class="gt-pol-card-key">${i + 1}</span>
            </button>`;
          })
          .join('');
        this.policy.innerHTML = `
          <div class="gt-council gt-paper" role="dialog" aria-label="Town Council">
            <div class="gt-label">Town Council</div>
            <h2 class="gt-brush gt-council-head"><span>${esc(ended?.name ?? 'The season')} is done: ${s.score} / ${target}</span></h2>
            <p class="gt-council-sub">Choose one policy. It lasts for the rest of the run.</p>
            <div class="gt-pol-cards">${cards}</div>
          </div>`;
      }
    }
    show(this.policy, on);
  }

  private updateOver(s: GameState): void {
    const on = !this.overSuppressed && (s.phase === 'won' || s.phase === 'lost');
    if (on) {
      const mode = gameMode(s);
      const sum = this.summary;
      const key = `${mode}|${s.phase}|${s.seed}|${s.score}|${s.turn}|${sum?.arcade?.stars ?? ''}|${sum?.endless?.best.score ?? ''}`;
      if (key !== this.overKey) {
        this.overKey = key;
        const won = s.phase === 'won';
        if (mode === 'arcade') {
          this.renderArcadeOver(s, won, sum);
        } else if (mode === 'endless') {
          this.renderEndlessOver(s, sum);
        } else {
          this.renderClassicOver(s, won, sum);
        }
      }
    }
    show(this.over, on);
    const card = this.over.querySelector<HTMLElement>('.gt-postcard');
    if (on && card) {
      fitToScreen(card);
      card.querySelector('img')?.addEventListener('load', () => fitToScreen(card), { once: true });
    }
  }

  private renderArcadeOver(s: GameState, won: boolean, sum: RunSummary | null): void {
    const lvl = s.levelId !== undefined ? getLevel(s.levelId) : undefined;
    const stars = sum?.arcade?.stars ?? (won ? 1 : 0);
    const bestStars = sum?.arcade?.bestStars ?? stars;
    const objs = objectiveProgress(s)
      .map(
        (o) =>
          `<li class="${o.done ? 'done' : 'miss'}"><span class="gt-obj-mark" aria-hidden="true">${o.done ? '\u2713' : '\u2717'}</span><span>${esc(o.label)}${o.needed > 1 ? ` (${o.current}/${o.needed})` : ''}</span></li>`,
      )
      .join('');
    const hasNext = won && (s.levelId ?? 30) < 30;
    this.over.innerHTML = `
      <div class="gt-postcard gt-paper ${won ? 'won' : 'lost'}" role="dialog" aria-label="Level complete">
        <div class="gt-stamp" aria-hidden="true">${won ? 'Cleared' : 'Try again'}</div>
        <div class="gt-label">Arcade \u00b7 Level ${lvl?.id ?? s.levelId ?? ''}</div>
        <h2 class="gt-brush gt-over-head"><span>${esc(lvl?.name ?? (won ? 'Level cleared!' : 'Not quite yet'))}</span></h2>
        <div class="gt-over-stars" aria-label="${stars} of 3 stars">${starText(stars)}</div>
        <div class="gt-over-best">Best ${starText(bestStars)}</div>
        ${sum?.snapshot ? `<div class="gt-photo"><img alt="Your island" src="${esc(sum.snapshot)}"></div>` : ''}
        <div class="gt-final"><span class="gt-label">Final score</span><b>${s.score}</b></div>
        ${objs ? `<ul class="gt-over-objs">${objs}</ul>` : ''}
        <div class="gt-btn-row">
          ${hasNext ? `<button type="button" class="gt-btn" data-over="next">Next level</button>` : ''}
          <button type="button" class="gt-btn${hasNext ? ' alt' : ''}" data-over="retry">Retry</button>
          <button type="button" class="gt-link" data-over="map">Map</button>
        </div>
      </div>`;
  }

  private renderEndlessOver(s: GameState, sum: RunSummary | null): void {
    const seasons = sum?.endless?.seasons ?? (s.seasonsCompleted ?? 0);
    const years = sum?.endless?.years ?? (s.year ?? Math.floor(seasons / 4) + 1);
    const best = sum?.endless?.best;
    this.over.innerHTML = `
      <div class="gt-postcard gt-paper lost" role="dialog" aria-label="Endless run over">
        <div class="gt-stamp" aria-hidden="true">Endless</div>
        ${sum?.isNewBest ? '<div class="gt-stamp best" aria-hidden="true">New best!</div>' : ''}
        <div class="gt-label">Endless Chronicle</div>
        <h2 class="gt-brush gt-over-head"><span>The season finally caught up</span></h2>
        ${sum?.snapshot ? `<div class="gt-photo"><img alt="Your island" src="${esc(sum.snapshot)}"></div>` : ''}
        <div class="gt-final"><span class="gt-label">Final score</span><b>${s.score}</b></div>
        <div class="gt-stats">
          <div><b>${seasons}</b><span>Seasons</span></div>
          <div><b>${years}</b><span>Year reached</span></div>
          <div><b>${best?.score ?? s.score}</b><span>Best score</span></div>
        </div>
        <div class="gt-btn-row">
          <button type="button" class="gt-btn" data-mode="endless">Play again</button>
          <button type="button" class="gt-link" data-over="menu">Menu</button>
          ${sum?.snapshot ? `<a class="gt-link" href="${esc(sum.snapshot)}" download="grid-town-endless.png">Save postcard</a>` : ''}
        </div>
      </div>`;
  }

  private renderClassicOver(s: GameState, won: boolean, sum: RunSummary | null): void {
    this.over.innerHTML = `
      <div class="gt-postcard gt-paper ${won ? 'won' : 'lost'}" role="dialog" aria-label="Run over">
        <div class="gt-stamp" aria-hidden="true">${won ? 'Thriving' : 'Rest'}</div>
        ${sum?.isNewBest ? '<div class="gt-stamp best" aria-hidden="true">New best!</div>' : ''}
        <div class="gt-label">${won ? 'Greetings from Grid Town' : 'Notes from Grid Town'}</div>
        <h2 class="gt-brush gt-over-head"><span>${won ? 'The town thrives!' : "The town couldn't keep up"}</span></h2>
        ${sum?.snapshot ? `<div class="gt-photo"><img alt="Your island" src="${esc(sum.snapshot)}"></div>` : ''}
        <div class="gt-final"><span class="gt-label">Final score</span><b>${s.score}</b></div>
        <div class="gt-stats">
          <div><b>${s.stats.placed}</b><span>Placed</span></div>
          <div><b>${s.stats.grown}</b><span>Grown</span></div>
          <div><b>${s.stats.longestChain}</b><span>Longest chain</span></div>
        </div>
        ${
          sum && sum.earned.length
            ? `<div class="gt-earned"><div class="gt-label">Achievements earned</div><ul class="gt-ach">${sum.earned
                .map(
                  (a) =>
                    `<li class="earned"><span class="gt-ach-mark" aria-hidden="true">\u2713</span><span><b>${esc(a.name)}</b> <span class="gt-ach-text">${esc(a.text)}</span>${
                      a.unlocks ? `<em>${esc(unlockLine(a.unlocks))}</em>` : ''
                    }</span></li>`,
                )
                .join('')}</ul></div>`
            : ''
        }
        ${s.daily ? `<div class="gt-seed">Daily island \u00b7 ${dailyDate(s.seed)}</div>` : ''}
        <div class="gt-btn-row">
          <button type="button" class="gt-btn" data-mode="random">New island</button>
          <button type="button" class="gt-btn alt" data-mode="daily">Daily island</button>
          ${sum?.snapshot ? `<a class="gt-link" href="${esc(sum.snapshot)}" download="grid-town-postcard.png">Save postcard</a>` : ''}
        </div>
      </div>`;
  }
}
