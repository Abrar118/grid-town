import type { DistrictId, GameState } from '../core/types';
import { LEVELS, POLICIES, SEASONS, endlessTarget, gameMode, getLevel, objectiveProgress, type ObjectiveCondition } from '../core';
import type { StartMode, RunSummary, ThumbnailFn, TitleInfo, UIHandlers } from './api';
import { showSplash } from './splash';
import { AchievementsModal, CardsModal, CreditsModal, DistrictsModal } from './collection';
import { ICON, el, esc, fitToScreen } from './dom';
import { HELP_AFTER, SAIL_AFTER, chapterStars, nextChest } from './journey';
import { starText } from './modes-logic';
import { chestIcon } from './relic-icons';
import { TitleScreen } from './title';

const STAR = `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M16 2.500l4 8.600 9.400 1.100-7 6.400 1.900 9.300L16 23.200l-8.300 4.700 1.900-9.300-7-6.400 9.400-1.100z"/></svg>`;

const SCORE_TIP = 'Look for a hex that touches several good neighbours before you play a card.';
const BRIDGE_TIP = 'Save a few coins early for a bridge, and aim it across the narrowest water.';
const TIPS: Record<ObjectiveCondition['type'], string> = {
  score: SCORE_TIP,
  buildCount: 'Start on the goal buildings early, then give them the neighbours they like so they grow.',
  connectAll: BRIDGE_TIP,
  connectN: BRIDGE_TIP,
  minBridges: BRIDGE_TIP,
  shipRoutes: 'A Harbor on the shore opens a ship route. Keep a good coast hex free for it.',
  kindOnEachIsland: 'Save one spot on every island before you fill up your home island.',
  surviveHazard: 'Watch the warnings, and keep your best buildings away from the trouble.',
  distinctKinds: 'Mix it up. A new kind of building counts for more here than another of the same.',
  coins: 'Hold on to your coins near the end. Land and rerolls can wait.',
  noCottageDrop: 'Give your cottages quiet, friendly neighbours so none of them loses a level.',
  noSmokeOnCottages: 'Keep smoky buildings well away from your cottages.',
  noKind: 'Check which building the goal leaves out, and do not let one stay standing.',
  allAges: 'Keep at least one building from every age standing.',
  grow: 'Hover a building to see what it needs to grow, then bring it those neighbours.',
  chain: 'Set up buildings that are one neighbour short, then play the card that sets them all off.',
  districts: 'Three matching buildings that touch make a district. Plan the corners first.',
  wishes: 'Check the speech bubbles and grant the wish that runs out soonest.',
  calmStorm: 'Growth, districts and granted wishes all wear the storm down.',
  maglevs: 'Pick a building, then another on a far island to link them with a maglev.',
  poweredAtEnd: 'Add a power plant or bridge your islands so every power user has enough.',
  noLeak: 'Give every reactor a Cask Yard or Deep Vault on its power net before it leaks.',
  ways: 'Lay roads or railways on open grass or sand next to your buildings.',
};

/** One suggestion for the loss screen: the first goal left undone, else the score. `done` lines up with `objective`. */
export function loseTip(objective: ObjectiveCondition[], done: boolean[]): string {
  const missed = objective[done.indexOf(false)];
  return missed ? TIPS[missed.type] : SCORE_TIP;
}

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
  private districts: DistrictsModal;
  private credits: CreditsModal;
  private screen: TitleScreen;
  titleVisible = false;

  constructor(parent: HTMLElement, private handlers: UIHandlers, private onOpenSettings: () => void, thumb: ThumbnailFn) {
    parent.append(this.policy, this.over, this.title);
    this.cards = new CardsModal(parent, thumb);
    this.achievements = new AchievementsModal(parent);
    this.districts = new DistrictsModal(parent, thumb);
    this.credits = new CreditsModal(parent);
    this.screen = new TitleScreen(this.title);
    showSplash(parent);
    this.title.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t.closest('[data-act="ach"]')) {
        this.achievements.setOpen(true, this.info!);
        return;
      }
      if (t.closest('[data-act="districts"]')) {
        this.openDistricts(this.info!.districts);
        return;
      }
      if (t.closest('[data-act="cards"]')) {
        this.cards.setOpen(true, this.info!);
        return;
      }
      if (t.closest('[data-act="credits"]')) {
        this.credits.setOpen(true, this.info!);
        return;
      }
      if (t.closest('[data-act="gfx"]')) {
        this.onOpenSettings();
        return;
      }
      if (t.closest('[data-act="campaign"]')) {
        this.hideTitle();
        this.handlers.onOpenCampaign();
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
        this.screen.arm(b);
        return;
      }
      this.hideTitle();
      this.summary = null;
      this.handlers.onStart(b.dataset.mode as StartMode);
    });
    this.over.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      const act = t.closest<HTMLElement>('[data-over]')?.dataset.over;
      if (act === 'island') {
        this.summary = null;
        this.handlers.onNewIsland();
        return;
      }
      if (act === 'help') {
        const id = this.lastState?.levelId;
        this.summary = null;
        if (id !== undefined) this.handlers.onPlayLevel(id, true);
        return;
      }
      if (act === 'back' || act === 'sail') {
        this.summary = null;
        show(this.over, false);
        if (act === 'back') this.handlers.onStepBack();
        else this.handlers.onSailPast();
        return;
      }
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

  showTitle(info: TitleInfo): void {
    // Also called to redraw a title already on screen (a graphics change), which must not move the focus.
    const fresh = !this.titleVisible;
    this.info = info;
    this.summary = null;
    this.titleVisible = true;
    show(this.title, true);
    this.screen.render(info, fresh);
    if (!fresh) return;
    // Focus the screen itself (not a button) so keyboard and screen-reader users land in it
    // without a focus ring showing at every launch; arrows and Tab reach the buttons.
    this.title.tabIndex = -1;
    this.title.focus({ preventScroll: true });
  }

  /** True while the Cards, Achievements, District Book or Credits page is open. */
  get pageOpen(): boolean {
    return this.cards.isOpen || this.achievements.isOpen || this.districts.isOpen || this.credits.isOpen;
  }

  /** The District Book, also reachable during a run (when the title has never been shown). */
  openDistricts(districts: DistrictId[]): void {
    this.districts.setOpen(true, { ...this.info, districts } as TitleInfo);
  }

  closePage(): void {
    this.cards.setOpen(false);
    this.achievements.setOpen(false);
    this.districts.setOpen(false);
    this.credits.setOpen(false);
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
        const done = Math.max(0, (s.seasonsCompleted ?? 1) - 1);
        const target =
          mode === 'endless'
            ? s.seasonTargets[done] ?? endlessTarget(done)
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
    const riddle = !!lvl?.riddle;
    const stars = sum?.arcade?.stars ?? (won ? 1 : 0);
    const progress = sum?.arcade?.progress;
    const statuses = objectiveProgress(s);
    const objs = statuses
      .map(
        (o) =>
          `<li class="${o.done ? 'done' : 'miss'}"><span class="gt-obj-mark" aria-hidden="true">${o.done ? '\u2713' : '\u2717'}</span><span>${esc(o.label)}${o.needed > 1 ? ` (${o.current}/${o.needed})` : ''}</span></li>`,
      )
      .join('');
    const list = objs ? `<ul class="gt-over-objs">${objs}</ul>` : '';
    const photo = sum?.snapshot ? `<div class="gt-photo"><img alt="Your island" src="${esc(sum.snapshot)}"></div>` : '';
    const score = `<div class="gt-final"><span class="gt-label">Final score</span><b>${s.score}</b></div>`;
    const button = (act: string, cls: string, text: string): string => `<button type="button" class="${cls}" data-over="${act}">${text}</button>`;
    let left: string;
    let right: string;
    let buttons: string;

    if (won) {
      const best = sum?.arcade?.bestStars ?? stars;
      const row = [0, 1, 2].map((i) => `<span class="gt-rw-star${i < stars ? ' on' : ''}" style="--i:${i}">${STAR}</span>`).join('');
      // Borrowed time caps a level at 2 stars, so no score would earn the third.
      const more = lvl && stars < (s.overtimeUsed ? 2 : 3) ? lvl.starThresholds[stars as 0 | 1 | 2] - s.score : 0;
      left =
        `<div class="gt-rw-stars" role="img" aria-label="${stars} of 3 stars">${row}</div>` +
        (best > stars ? `<div class="gt-over-best">Best ${starText(best)}</div>` : '') +
        photo +
        score +
        (more > 0 ? `<p class="gt-rw-next">${more} more point${more === 1 ? '' : 's'} for ${stars + 1} stars</p>` : '');

      const chest = lvl && progress ? nextChest(progress, lvl.chapter) : null;
      let bar = '';
      if (chest && progress) {
        const now = chapterStars(progress, chest.chapter);
        const from = Math.min(1, (sum?.arcade?.starsBefore ?? now) / chest.cost);
        const to = Math.min(1, now / chest.cost);
        bar =
          `<div class="gt-rw-chest${to === 1 ? ' ready' : ''}">${chestIcon(40)}<div>` +
          `<span>${to === 1 ? 'A chest is ready on the map!' : `Next chest: ${now} / ${chest.cost} \u2605`}</span>` +
          `<div class="gt-rw-bar" aria-hidden="true"><i style="--from:${from};--to:${to}"></i></div></div></div>`;
      }
      right = (s.overtimeUsed ? `<p class="gt-rw-note">Borrowed time keeps this at 2 stars</p>` : '') + list + bar;

      const hasNext = !!lvl && !riddle && lvl.id < LEVELS[LEVELS.length - 1].id;
      buttons = button('map', 'gt-btn', 'Continue') + (hasNext ? button('next', 'gt-btn alt', 'Next level') : '') + button('retry', 'gt-link', 'Play again');
    } else {
      const season = Math.min(Math.max(0, (s.seasonsCompleted ?? 1) - 1), s.seasonTargets.length - 1);
      const target = s.seasonTargets[season] ?? 0;
      const tip = lvl ? loseTip(lvl.objective, statuses.map((o) => o.done)) : SCORE_TIP;
      const fails = !riddle && lvl && progress ? (progress.fails[lvl.id] ?? 0) : 0;
      const last = LEVELS[LEVELS.length - 1].id;
      left = `<p class="gt-rw-kind">So close. Good towns often take a few tries.</p>` + photo + score;
      right =
        (s.score < target ? `<p class="gt-rw-note">Season goal ${target}, you reached ${s.score}.</p>` : '') +
        list +
        `<p class="gt-rw-tip"><b>Tip</b> ${esc(tip)}</p>` +
        (fails >= HELP_AFTER && !s.relics?.includes('helping-hand')
          ? `<div class="gt-rw-offer"><span>Want a Helping Hand? Lower goals, 4 more coins and a reroll.</span>${button('help', 'gt-chip', 'Use Helping Hand')}</div>`
          : '') +
        // Nothing lies past the last level, so there is nowhere to sail to.
        (fails >= SAIL_AFTER && lvl && lvl.id === progress!.highestUnlocked && lvl.id < last
          ? `<div class="gt-rw-offer"><span>Captain Wren can sail you past this one.</span>${button('sail', 'gt-chip', 'Sail past')}</div>`
          : '');
      buttons =
        (riddle
          ? button('back', 'gt-btn', 'Take back a card') + button('retry', 'gt-btn alt', 'Start over')
          : button('retry', 'gt-btn', 'Try again') + button('island', 'gt-btn alt', 'New island')) + button('map', 'gt-link', 'Map');
    }

    this.over.innerHTML = `
      <div class="gt-postcard gt-arcade-over gt-paper ${won ? 'won' : 'lost'}" role="dialog" aria-label="${won ? 'Level complete' : 'Level not finished'}">
        <div class="gt-stamp" aria-hidden="true">${won ? 'Cleared' : 'Try again'}</div>
        <div class="gt-label">Arcade \u00b7 ${riddle ? 'Riddle' : `Level ${lvl?.id ?? s.levelId ?? ''}`}</div>
        <h2 class="gt-brush gt-over-head"><span>${esc(lvl?.name ?? (won ? 'Level cleared!' : 'Not quite yet'))}</span></h2>
        <div class="gt-rw-cols"><div>${left}</div><div>${right}</div></div>
        <div class="gt-btn-row">${buttons}</div>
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
