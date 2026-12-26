// The campaign screens: setup, HUD, side panel, pins and dialogs. It draws what it is told and reports taps;
// the rules live in src/campaign and the flow in src/campaign-mode.ts.
import './campaign.css';
import { nextAge } from '../../campaign';
import type { Action, BattleReport, BoonId, Campaign, Difficulty, FactionId, Offer, Person, Stance } from '../../campaign/types';
import type { BuildingKind, CellKey, Hex, Level } from '../../core/types';
import { DEFS_SVG, el, esc, fitToScreen, setText } from '../dom';
import { battleHtml, boonHtml, offerHtml, overHtml, setupHtml } from './dialogs';
import { ageHtml, buildCards, cardsHtml, chartHtml, navHtml, noticesHtml, noticesOf, railHtml, resourcesHtml, tabOf, tabsHtml, townHtml, turnHtml } from './hud';
import { emptyForms, panelFor, type Forms } from './panels';
import { Pins, pinsOf } from './pins';
import { cellTip, personTip } from './tip';
import { BUILD_TABS } from '../../campaign/data';
import { UTIL_ICONS, spriteImg } from '../frame/icons';
import { hexOf, paint, type Thumb } from './util';

export type Selection = { type: 'cell'; key: CellKey } | { type: 'person'; id: number } | { type: 'island'; id: FactionId } | { type: 'panel'; id: 'people' | 'trade' | 'army' | 'news' } | null;

export interface CampaignHandlers {
  onAction(a: Action): void;
  onEndTurn(): void;
  onPickKind(kind: BuildingKind | null): void;
  onSelect(s: Selection): void;
  /** The camera flies there. */
  onFocus(at: Hex): void;
  onStart(d: Difficulty): void;
  onContinue(): void;
  onMenu(): void;
  onSettings(): void;
  onHelp(): void;
}

interface Dialog {
  /** A button's data-pick was chosen. */
  pick(value: string): void;
}

const ICONS = {
  menu: spriteImg(UTIL_ICONS.menu, 20),
  help: spriteImg(UTIL_ICONS.help, 20),
  settings: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M10.2 2.4h3.6l.6 2.5 1.8.8 2.2-1.4 2.5 2.5-1.4 2.2.8 1.8 2.5.6v3.6l-2.5.6-.8 1.8 1.4 2.2-2.5 2.5-2.2-1.4-1.8.8-.6 2.5h-3.6l-.6-2.5-1.8-.8-2.2 1.4-2.5-2.5 1.4-2.2-.8-1.8-2.5-.6v-3.6l2.5-.6.8-1.8-1.4-2.2 2.5-2.5 2.2 1.4 1.8-.8z" fill="#162E4E"/><circle cx="12" cy="12" r="3.6" fill="#FFFFFF" stroke="#162E4E" stroke-width="1.5"/></svg>',
  more: spriteImg(UTIL_ICONS.menu, 20),
};

const tool = (cmd: string, label: string, icon: string): string =>
  `<button type="button" class="fr-tool-btn gt-cp-tool" data-cmd="${cmd}" aria-label="${label}" title="${label}">${icon}<span>${label}</span></button>`;

export class CampaignUI {
  private box = el('div', 'gt-campaign');
  private setup = el('div', 'gt-layer gt-cp-layer gt-cp-setup-layer');
  private modal = el('div', 'gt-layer gt-cp-layer gt-cp-modal-layer');
  private pins = new Pins();
  private res: HTMLElement;
  private town: HTMLElement;
  private age: HTMLElement;
  private turn: HTMLElement;
  private chart: HTMLElement;
  private rail: HTMLElement;
  private railToggle: HTMLButtonElement;
  private tabs: HTMLElement;
  private cards: HTMLElement;
  private panel: HTMLElement;
  private panelHead: HTMLElement;
  private panelBody: HTMLElement;
  private notices: HTMLElement;
  private nav: HTMLElement;
  private end: HTMLButtonElement;
  private tools: HTMLElement;
  private tip = el('div', 'gt-cp-tip fr-tag');
  private live = el('div', 'gt-cp-sr');

  private c: Campaign | null = null;
  private sel: Selection = null;
  private kind: BuildingKind | null = null;
  private busy = false;
  private shown = false;
  private setupOpen = false;
  private tab = BUILD_TABS[0].id;
  private forms: Forms = emptyForms();
  private selKey = 'null';
  private dialog: Dialog | null = null;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private root: HTMLElement,
    private thumb: (kind: BuildingKind, level: Level) => string,
    private handlers: CampaignHandlers,
  ) {
    if (!root.closest('.gt-root')) root.classList.add('gt-root');
    if (!root.querySelector('.gt-defs')) root.insertAdjacentHTML('afterbegin', DEFS_SVG);

    this.box.hidden = true;
    this.box.innerHTML =
      `<header class="gt-cp-top fr-bar fr-bar-top">` +
      `<div class="gt-cp-turn" role="status"></div>` +
      `<span class="fr-divider" aria-hidden="true"></span>` +
      `<div class="gt-cp-age"></div>` +
      `<span class="fr-divider" aria-hidden="true"></span>` +
      `<div class="gt-cp-res" role="group" aria-label="Your stores"></div>` +
      `<span class="fr-divider" aria-hidden="true"></span>` +
      `<div class="gt-cp-town" role="group" aria-label="Your town"></div>` +
      `<div class="gt-cp-menu">` +
      `<button type="button" class="fr-tool-btn gt-cp-more" data-cmd="more" aria-label="Menu and help" aria-expanded="false">${ICONS.more}</button>` +
      `<div class="gt-cp-tools">${tool('help', 'Help', ICONS.help)}${tool('settings', 'Settings', ICONS.settings)}${tool('menu', 'Main menu', ICONS.menu)}</div>` +
      `</div></header>` +
      `<div class="gt-cp-rail-wrap">` +
      `<button type="button" class="fr-tool-btn gt-cp-rail-btn" data-cmd="rivals" aria-expanded="false" aria-label="Show islands and rivals">Rivals</button>` +
      `<nav class="gt-cp-rail fr-panel" aria-label="Islands"></nav>` +
      `</div>` +
      `<div class="gt-cp-side">` +
      `<aside class="gt-cp-panel fr-panel" tabindex="-1" hidden><div class="gt-cp-phead fr-panel-head"></div><div class="gt-cp-pbody"></div></aside>` +
      `<div class="gt-cp-notices" role="group" aria-label="Things to look at"></div>` +
      `</div>` +
      `<footer class="gt-cp-build fr-bar fr-bar-bottom" aria-label="Build">` +
      `<div class="gt-cp-chart" role="group" aria-label="Island chart"></div>` +
      `<div class="gt-cp-mid">` +
      `<div class="gt-cp-tabs" role="group" aria-label="Kinds of building"></div>` +
      `<div class="gt-cp-cards fr-scroll"></div>` +
      `</div>` +
      `<span class="fr-divider gt-cp-dock-div" aria-hidden="true"></span>` +
      `<div class="gt-cp-corner">` +
      `<nav class="gt-cp-nav" aria-label="Lists"></nav>` +
      `<button type="button" class="fr-plate primary gt-cp-end" data-cmd="end"><b>End turn</b></button>` +
      `</div></footer>`;
    const q = <T extends HTMLElement = HTMLElement>(s: string): T => this.box.querySelector<T>(s)!;
    this.res = q('.gt-cp-res');
    this.town = q('.gt-cp-town');
    this.age = q('.gt-cp-age');
    this.turn = q('.gt-cp-turn');
    this.chart = q('.gt-cp-chart');
    this.rail = q('.gt-cp-rail');
    this.railToggle = q<HTMLButtonElement>('.gt-cp-rail-btn');
    this.tabs = q('.gt-cp-tabs');
    this.cards = q('.gt-cp-cards');
    this.panel = q('.gt-cp-panel');
    this.panelHead = q('.gt-cp-phead');
    this.panelBody = q('.gt-cp-pbody');
    this.notices = q('.gt-cp-notices');
    this.nav = q('.gt-cp-nav');
    this.end = q<HTMLButtonElement>('.gt-cp-end');
    this.tools = q('.gt-cp-menu');
    this.box.prepend(this.pins.root);
    this.tip.hidden = true;
    this.live.setAttribute('aria-live', 'polite');
    this.box.append(this.tip, this.live);
    for (const layer of [this.setup, this.modal]) layer.setAttribute('aria-hidden', 'true');
    // The HUD goes first, so the game's settings, help and messages still open above it.
    root.prepend(this.box);
    root.append(this.setup, this.modal);

    this.box.addEventListener('click', (e) => this.onClick(e));
    this.box.addEventListener('input', (e) => {
      const t = e.target as HTMLInputElement;
      if (t.dataset.input !== 'count') return;
      this.forms.raid.n = Number(t.value);
      this.drawPanel();
    });
    // A plain mouse wheel scrolls the rows sideways.
    for (const row of [this.tabs, this.cards]) {
      row.addEventListener(
        'wheel',
        (e) => {
          if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
          e.preventDefault();
          row.scrollLeft += e.deltaY;
        },
        { passive: false },
      );
    }
    this.setup.addEventListener('click', (e) => this.onSetupClick(e));
    this.modal.addEventListener('click', (e) => {
      const b = (e.target as Element).closest<HTMLElement>('[data-pick]');
      if (b) this.dialog?.pick(b.dataset.pick!);
    });
  }

  get visible(): boolean {
    return this.shown || this.setupOpen;
  }

  // ---------- Screens ----------

  openSetup(hasSaved: string | null): void {
    this.hide();
    this.root.classList.add('gt-on-campaign');
    this.setupOpen = true;
    this.setup.innerHTML = `<div class="gt-cp-setup fr-dialog" role="dialog" aria-label="New campaign" tabindex="-1">${setupHtml(hasSaved)}</div>`;
    this.openLayer(this.setup);
  }

  private closeSetup(): void {
    if (!this.setupOpen) return;
    this.setupOpen = false;
    this.closeLayer(this.setup);
  }

  show(): void {
    this.closeSetup();
    this.shown = true;
    this.box.hidden = false;
    this.root.classList.add('gt-on-campaign');
  }

  hide(): void {
    this.closeSetup();
    this.shown = false;
    this.box.hidden = true;
    this.root.classList.remove('gt-on-campaign');
    this.tip.hidden = true;
    this.tools.classList.remove('open');
    this.setCinema(false);
    // A card that is still open is dropped without an answer.
    this.dialog = null;
    this.queue = Promise.resolve();
    this.closeLayer(this.modal);
  }

  /** Clears the screen while a battle plays; only the top bar stays. */
  setCinema(on: boolean): void {
    this.box.classList.toggle('cinema', on);
  }

  private openLayer(layer: HTMLElement): void {
    layer.classList.add('show');
    layer.setAttribute('aria-hidden', 'false');
    const card = layer.firstElementChild as HTMLElement;
    fitToScreen(card);
    card.focus({ preventScroll: true });
  }

  private closeLayer(layer: HTMLElement): void {
    layer.classList.remove('show');
    layer.setAttribute('aria-hidden', 'true');
    if (layer.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
  }

  private onSetupClick(e: Event): void {
    const b = (e.target as Element).closest<HTMLElement>('[data-pick]');
    if (!b || !this.setupOpen) return;
    const pick = b.dataset.pick;
    const d = this.setup.querySelector<HTMLInputElement>('input:checked')!.value as Difficulty;
    this.closeSetup();
    if (pick === 'start') this.handlers.onStart(d);
    else if (pick === 'continue') this.handlers.onContinue();
    else this.handlers.onMenu();
  }

  // ---------- Drawing ----------

  update(c: Campaign, sel: Selection, kind: BuildingKind | null, busy: boolean): void {
    const selKey = JSON.stringify(sel);
    if (selKey !== this.selKey) {
      const { give, get } = this.forms;
      this.forms = { ...emptyForms(), give, get };
      this.selKey = selKey;
    }
    // A new choice makes the old tooltip stale.
    if (kind !== this.kind || selKey !== JSON.stringify(this.sel)) this.tip.hidden = true;
    // Picking a building from a notice or a key shows the tab it lives in.
    if (kind && kind !== this.kind) this.tab = tabOf(kind);
    this.c = c;
    this.sel = sel;
    this.kind = kind;
    this.busy = busy;
    this.draw();
  }

  private draw(): void {
    const c = this.c;
    if (!c) return;
    paint(this.res, resourcesHtml(c));
    paint(this.town, townHtml(c));
    paint(this.age, ageHtml(c));
    paint(this.turn, turnHtml(c));
    paint(this.chart, chartHtml(c, this.sel));
    paint(this.rail, railHtml(c, this.sel));
    paint(this.tabs, tabsHtml(this.tab));
    paint(this.cards, cardsHtml(c, this.tab, this.kind, this.thumb as Thumb));
    paint(this.notices, noticesHtml(noticesOf(c)));
    paint(this.nav, navHtml(c, this.sel));
    this.drawPanel();
    this.pins.update(pinsOf(c));

    this.box.classList.toggle('busy', this.busy);
    this.box.classList.toggle('building', !!this.kind);
    this.end.setAttribute('aria-disabled', `${this.busy || c.phase !== 'playing'}`);
    setText(this.end.firstElementChild as HTMLElement, this.busy ? 'Playing\u2026' : 'End turn');
  }

  private drawPanel(): void {
    const c = this.c;
    if (!c) return;
    const view = panelFor(c, this.sel, this.forms, this.thumb as Thumb);
    this.box.classList.toggle('has-panel', !!view);
    this.panel.hidden = !view;
    if (!view) return;
    const subject = JSON.stringify(this.sel);
    paint(this.panelHead, view.head);
    paint(this.panelBody, `<div class="gt-cp-scroll" data-key="${esc(subject)}">${view.body}</div>`);
    this.panel.setAttribute('aria-label', this.panelHead.querySelector('h2')!.textContent!);
  }

  placePins(project: (h: Hex) => { x: number; y: number }): void {
    if (!this.shown) return;
    const avoid = window.innerWidth > 760 && window.innerHeight > 480 ? this.rail.getBoundingClientRect() : null;
    this.pins.place(project, avoid && avoid.width > 0 ? avoid : null);
  }

  hoverCell(c: Campaign, key: CellKey | null, kind: BuildingKind | null, screen: { x: number; y: number } | null): void {
    this.showTip(key && screen && this.shown ? cellTip(c, key, kind) : '', screen);
  }

  hoverPerson(p: Person | null, screen: { x: number; y: number } | null): void {
    this.showTip(p && screen && this.shown && this.c ? personTip(this.c, p) : '', screen);
  }

  private showTip(html: string, at: { x: number; y: number } | null): void {
    this.tip.hidden = !html || !at;
    if (this.tip.hidden) return;
    paint(this.tip, html);
    const w = this.tip.offsetWidth;
    const h = this.tip.offsetHeight;
    const x = at!.x + 16 + w > window.innerWidth - 8 ? at!.x - w - 16 : at!.x + 16;
    const y = Math.min(window.innerHeight - h - 8, Math.max(8, at!.y + 14));
    this.tip.style.transform = `translate(${Math.round(Math.max(8, x))}px, ${Math.round(y)}px)`;
  }

  // ---------- Taps ----------

  private onClick(e: Event): void {
    const b = (e.target as Element).closest<HTMLButtonElement>('button');
    const c = this.c;
    if (!b || !c) return;
    const { cmd, arg = '', action: json } = b.dataset;
    if (cmd !== 'more') this.setMore(false);
    if (cmd !== 'rivals' && cmd !== 'island') this.setRivals(false);
    if (b.getAttribute('aria-disabled') === 'true') {
      // Say why, for people who cannot see the grey or hover.
      if (b.title) setText(this.live, b.title);
      return;
    }
    if (json) {
      if (this.busy) return;
      this.handlers.onAction(JSON.parse(json) as Action);
      return;
    }
    switch (cmd) {
      case 'more':
        return this.setMore(!this.tools.classList.contains('open'));
      case 'rivals':
        return this.setRivals(!this.rail.classList.contains('open'));
      case 'help':
        return this.handlers.onHelp();
      case 'settings':
        return this.handlers.onSettings();
      case 'menu':
        return this.handlers.onMenu();
      case 'end':
        return this.endTurn();
      case 'close':
        return this.handlers.onSelect(null);
      case 'kind':
        return this.pickKind(arg as BuildingKind);
      case 'tab':
        this.tab = arg;
        this.cards.scrollLeft = 0;
        return this.draw();
      case 'panel':
        return this.togglePanel(arg as 'people');
      case 'person':
        return this.handlers.onSelect({ type: 'person', id: Number(arg) });
      case 'island':
        return this.goIsland(Number(arg));
      case 'target':
        this.goIsland(Number(arg));
        this.forms.view = 'war';
        return this.drawPanel();
      case 'cell':
        this.handlers.onSelect({ type: 'cell', key: arg });
        return this.handlers.onFocus(hexOf(arg));
      case 'view':
        this.forms.view = arg as Forms['view'];
        return this.drawPanel();
      case 'stance':
        this.forms.raid.stance = arg as Stance;
        return this.drawPanel();
      case 'aim':
        this.forms.raid.aim = arg as 'raid';
        return this.drawPanel();
      case 'give':
      case 'get':
        this.forms[cmd] = arg as Forms['give'];
        return this.drawPanel();
      case 'remove': {
        if (this.busy) return;
        if (this.forms.confirm === arg) {
          this.forms.confirm = null;
          return this.handlers.onAction({ type: 'remove', at: hexOf(arg) });
        }
        this.forms.confirm = arg;
        return this.drawPanel();
      }
      case 'age':
        return this.enterAge();
      case 'notice': {
        const compact = window.innerHeight <= 480;
        if (compact && !this.notices.classList.contains('open')) {
          this.notices.classList.add('open');
          return;
        }
        if (compact) this.notices.classList.remove('open');
        const n = noticesOf(c).find((x) => x.id === arg);
        if (!n) return;
        if (n.age) return this.enterAge();
        if (n.kind) return this.handlers.onPickKind(n.kind);
        if (n.select !== undefined) this.handlers.onSelect(n.select);
        if (n.focus) this.handlers.onFocus(n.focus);
      }
    }
  }

  private setRivals(open: boolean): void {
    this.rail.classList.toggle('open', open);
    this.railToggle.setAttribute('aria-expanded', `${open}`);
  }

  private setMore(open: boolean): void {
    this.tools.classList.toggle('open', open);
    this.tools.firstElementChild!.setAttribute('aria-expanded', `${open}`);
  }

  private endTurn(): void {
    if (!this.busy && this.c?.phase === 'playing') this.handlers.onEndTurn();
  }

  private pickKind(kind: BuildingKind): void {
    if (!this.busy) this.handlers.onPickKind(this.kind === kind ? null : kind);
  }

  private togglePanel(id: 'people' | 'trade' | 'army' | 'news'): void {
    this.handlers.onSelect(this.sel?.type === 'panel' && this.sel.id === id ? null : { type: 'panel', id });
  }

  private goIsland(id: FactionId): void {
    this.handlers.onSelect({ type: 'island', id });
    this.handlers.onFocus(hexOf(this.c!.factions[id].hall));
  }

  private enterAge(): void {
    const c = this.c;
    if (!c || this.busy || this.dialog) return;
    const next = nextAge(c, 0);
    if (!next || c.factions[0].store.ideas < next.cost) return;
    void this.boonDialog(c, true).then((boon) => {
      if (boon) this.handlers.onAction({ type: 'age', boon });
    });
  }

  // ---------- Cards that wait for an answer ----------

  /** One card at a time; later ones wait their turn. `read` turns data-pick into the answer. */
  private ask<T>(cls: string, label: string, html: string, read: (pick: string) => T): Promise<T> {
    const run = (): Promise<T> =>
      new Promise<T>((done) => {
        const opener = document.activeElement as HTMLElement | null;
        this.tip.hidden = true;
        this.modal.innerHTML = `<div class="gt-cp-dialog fr-dialog ${cls}" role="dialog" aria-modal="true" aria-label="${esc(label)}" tabindex="-1">${html}</div>`;
        this.dialog = {
          pick: (value) => {
            this.dialog = null;
            this.closeLayer(this.modal);
            if (opener?.isConnected) opener.focus({ preventScroll: true });
            done(read(value));
          },
        };
        this.openLayer(this.modal);
      });
    const result = this.dialog ? this.queue.then(run) : run();
    this.queue = result;
    return result;
  }

  askOffer(c: Campaign, offer: Offer): Promise<number> {
    return this.ask('gt-cp-offer', 'A question for you', offerHtml(c, offer), Number);
  }

  showBattle(c: Campaign, r: BattleReport): Promise<void> {
    return this.ask('gt-cp-battle', 'Battle report', battleHtml(c, r), () => undefined);
  }

  private boonDialog(c: Campaign, cancelable: boolean): Promise<BoonId | ''> {
    return this.ask('gt-cp-age-card', 'A new age', boonHtml(c, cancelable), (v) => v as BoonId | '');
  }

  pickBoon(c: Campaign): Promise<BoonId> {
    return this.boonDialog(c, false) as Promise<BoonId>;
  }

  showOver(c: Campaign): Promise<'again' | 'menu'> {
    return this.ask('gt-cp-over', 'The campaign is over', overHtml(c), (v) => v as 'again' | 'menu');
  }

  // ---------- Keys ----------

  /** True when the key was used here. */
  key(e: KeyboardEvent): boolean {
    if (!this.visible || e.ctrlKey || e.metaKey || e.altKey) return false;
    const k = e.key;
    const focused = document.activeElement as HTMLElement | null;
    const onControl = !!focused?.matches('button, input, select, textarea, a[href]');
    const layer = this.dialog ? this.modal : this.setupOpen ? this.setup : null;
    if (layer) {
      const click = (sel: string): boolean => {
        const b = layer.querySelector<HTMLElement>(sel);
        b?.click();
        return !!b;
      };
      if (k === 'Escape') {
        click('[data-esc]');
        return true;
      }
      // Tab, arrows and a focused button or radio work as usual.
      if (k === 'Tab' || k.startsWith('Arrow') || ((k === 'Enter' || k === ' ') && onControl)) return false;
      if (k === 'Enter' || k === ' ') return click('[data-default]') || true;
      if (/^[1-9]$/.test(k)) click(`[data-digit="${k}"]`);
      return true;
    }
    if (!this.shown || !this.c) return false;
    const letter = k.toLowerCase();
    if (k === 'Escape') {
      if (this.tools.classList.contains('open')) this.setMore(false);
      else if (this.kind) this.handlers.onPickKind(null);
      else if (this.sel) this.handlers.onSelect(null);
      else return false;
      return true;
    }
    if (k === 'Enter' || k === ' ') {
      if (onControl || this.sel || this.kind || e.repeat) return false;
      this.endTurn();
      return true;
    }
    if (/^[1-9]$/.test(k)) {
      const kind = buildCards(this.c, this.tab)[Number(k) - 1];
      if (!kind) return false;
      this.cards.querySelector<HTMLElement>(`[data-arg="${kind}"]`)?.click();
      return true;
    }
    const panel = ({ p: 'people', t: 'trade', r: 'army', n: 'news' } as const)[letter as 'p'];
    if (!panel) return false;
    this.togglePanel(panel);
    return true;
  }
}
