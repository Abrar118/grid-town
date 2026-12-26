// Campaign mode: joins the rules (src/campaign), the 3D view, the screens (src/ui/campaign), sound and the save slot.
import type { Sfx } from './audio/sfx';
import {
  act, boatsView, BUILD_TABS, buildingsOf, endTurn, flagsView, landOf, LEADERS, newCampaign, outputAt, peopleView, personById, seasonOf, siteProblem, slotsAt, spotBonus, view, whyNot, workersAt,
  type Action, type BattleReport, type Campaign, type CampaignEvent, type Difficulty, type Person,
} from './campaign';
import { AGES } from './core';
import { key, parseKey } from './core/hex';
import type { BuildingKind, CellKey, GameEvent, Hex, SeasonId } from './core/types';
import type { CampaignScene } from './render/api';
import type { IslandRenderer } from './render/renderer';
import { loadCampaign, saveCampaign } from './storage';
import { CampaignUI, type Selection } from './ui/campaign/ui';
import type { GameUI } from './ui/ui';

interface Deps {
  root: HTMLElement;
  renderer: IslandRenderer;
  sfx: Sfx;
  ui: GameUI;
  /** Back to the title screen. */
  onMenu(): void;
}

type Screen = { x: number; y: number };

const SEASONS: SeasonId[] = ['spring', 'summer', 'monsoon', 'winter'];
/** Camera distances: one island, a person or a battle, and the whole sea. */
const NEAR = 24;
const CLOSE = 14;
const BATTLE = 9.5;
const MAX_TOASTS = 3;

const wait = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

/** What the renderer needs to draw a campaign. */
export const sceneOf = (c: Campaign): CampaignScene => ({ state: view(c), people: peopleView(c), boats: boatsView(c), flags: flagsView(c) });

export const campaignSeason = (c: Campaign): SeasonId => SEASONS[seasonOf(c.turn)];

export function campaignLabel(c: Campaign): string {
  return `Turn ${c.turn} \u00b7 ${AGES[c.factions[0].age].name}`;
}

export class CampaignMode {
  /** The campaign (or its setup screen) is open. */
  active = false;
  private c: Campaign | null = null;
  private sel: Selection = null;
  private kind: BuildingKind | null = null;
  private busy = false;
  private hover: { hex: Hex; screen: Screen } | null = null;
  private skip: (() => void) | null = null;
  /** Goes up whenever a campaign is opened or closed, so a turn still playing knows to stop. */
  private session = 0;
  private readonly ui: CampaignUI;

  constructor(private readonly deps: Deps) {
    const { renderer } = deps;
    this.ui = new CampaignUI(deps.root, (kind, level) => renderer.thumbnail(kind, level), {
      onAction: (a) => void this.act(a),
      onEndTurn: () => void this.endTurn(),
      onPickKind: (kind) => this.pickKind(kind),
      onSelect: (s) => this.select(s),
      onFocus: (at) => renderer.glideTo(at, this.sel?.type === 'person' ? CLOSE : NEAR),
      onStart: (d) => this.start(d),
      onContinue: () => {
        const c = loadCampaign();
        if (c) this.enter(c, false);
      },
      onMenu: () => deps.onMenu(),
      onSettings: () => deps.ui.openSettings(),
      onHelp: () => deps.ui.openHelp('campaign'),
    });
  }

  open(): void {
    this.active = true;
    const saved = loadCampaign();
    this.ui.openSetup(saved ? campaignLabel(saved) : null);
  }

  /** Continue straight away, without the setup screen. */
  resume(): void {
    const c = loadCampaign();
    if (!c) return this.open();
    this.active = true;
    this.enter(c, false);
  }

  close(): void {
    if (!this.active) return;
    this.session++;
    this.active = false;
    this.busy = false;
    this.skip?.();
    this.c = null;
    this.sel = null;
    this.kind = null;
    this.hover = null;
    this.ui.hide();
    this.deps.renderer.setHighlights([]);
    this.deps.renderer.setGhost(null, null, false);
    this.deps.renderer.setCampaign(null);
  }

  private start(d: Difficulty): void {
    this.enter(newCampaign(Math.floor(Math.random() * 2 ** 31), d), true);
  }

  private enter(c: Campaign, fresh: boolean): void {
    const { renderer, ui } = this.deps;
    const session = ++this.session;
    this.c = c;
    this.sel = null;
    this.kind = null;
    this.busy = false;
    renderer.setShowcase(false);
    renderer.setHighlights([]);
    this.ui.show();
    this.draw();
    const home = parseKey(c.factions[0].hall);
    if (fresh) {
      // The whole sea first, then down to the new home.
      renderer.recenter([24, 17]);
      setTimeout(() => session === this.session && renderer.glideTo(home, NEAR), 900);
      ui.toast(`Turn 1: a new home for ${c.factions[0].people.length} people`, 'info', 3600);
    } else {
      renderer.recenter([11, 8.4]);
    }
    this.save();
    ui.tip('campaign');
    ui.tip('camp-people');
    void this.settle(session);
  }

  private save(): void {
    saveCampaign(this.c && this.c.phase === 'playing' ? this.c : null);
  }

  // ---------------------------------------------------------------- drawing

  private draw(hideBoats: string[] = []): void {
    const c = this.c!;
    const scene = sceneOf(c);
    if (hideBoats.length) scene.boats = scene.boats.filter((b) => !hideBoats.includes(b.id));
    this.deps.renderer.setCampaign(scene);
    this.deps.renderer.setSeason(campaignSeason(c));
    this.refresh();
  }

  /** Everything that follows the selection: panel, rings, highlights, ghost. */
  private refresh(): void {
    const c = this.c!;
    const { renderer } = this.deps;
    this.ui.update(c, this.sel, this.kind, this.busy);
    renderer.selectPerson(this.sel?.type === 'person' ? this.sel.id : null);
    renderer.pickPeople = !this.kind;
    renderer.setHighlights(this.busy ? [] : this.highlights(c));
    this.point();
  }

  private highlights(c: Campaign): { at: Hex; delta: number; gold?: boolean }[] {
    if (this.kind) {
      const kind = this.kind;
      const spots = landOf(c, 0).filter((x) => !siteProblem(c, 0, kind, x)).map((x) => ({ at: { q: x.q, r: x.r }, bonus: spotBonus(c, 0, kind, x) }));
      const best = Math.max(0, ...spots.map((s) => s.bonus));
      return spots.map((s) => ({ at: s.at, delta: 1, gold: s.bonus > 0 && s.bonus === best }));
    }
    const person = this.ownPerson();
    if (person) return this.jobsFor(c, person);
    if (this.sel?.type === 'cell') return [{ at: parseKey(this.sel.key), delta: 1, gold: true }];
    return [];
  }

  /** The selected person, if it is someone the player can send somewhere now. */
  private ownPerson(): Person | null {
    if (this.sel?.type !== 'person' || !this.c) return null;
    const found = personById(this.c, this.sel.id);
    return found && found.f === 0 && !found.p.hurt && found.p.duty.type !== 'away' && found.p.duty.type !== 'sailor' ? found.p : null;
  }

  /** Workplaces with room, the most useful in gold. */
  private jobsFor(c: Campaign, p: Person): { at: Hex; delta: number; gold?: boolean }[] {
    const jobs = buildingsOf(c, 0)
      .filter((x) => !whyNot(c, 0, { type: 'assign', person: p.id, duty: { type: 'work', at: key(x) } }))
      .map((x) => {
        const there = workersAt(c, key(x));
        const total = (o: object): number => Object.values(o).reduce((n: number, v: number) => n + v, 0);
        return { at: { q: x.q, r: x.r }, gain: total(outputAt(c, key(x), [...there, p])) - total(outputAt(c, key(x))) };
      });
    const best = Math.max(0, ...jobs.map((j) => j.gain));
    return jobs.map((j) => ({ at: j.at, delta: 1, gold: j.gain > 0 && j.gain === best }));
  }

  placePins(): void {
    if (this.c) this.ui.placePins((h) => this.deps.renderer.project(h));
  }

  // ---------------------------------------------------------------- pointer and keys

  onHover(hex: Hex | null, screen: Screen): void {
    this.hover = hex ? { hex, screen } : null;
    this.point();
  }

  onPersonHover(id: number | null, screen: Screen): void {
    if (id === null || !this.c || this.busy) return;
    const found = personById(this.c, id);
    if (found) this.ui.hoverPerson(found.p, screen);
  }

  private point(): void {
    const c = this.c;
    if (!c) return;
    const { renderer } = this.deps;
    const k = this.hover ? key(this.hover.hex) : null;
    if (this.kind && k && c.cells[k] && !this.busy) renderer.setGhost(this.kind, this.hover!.hex, !whyNot(c, 0, { type: 'build', kind: this.kind, at: this.hover!.hex }));
    else renderer.setGhost(null, null, false);
    this.ui.hoverCell(c, this.busy ? null : k, this.kind, this.hover?.screen ?? null);
  }

  onClick(hex: Hex): void {
    if (this.busy) return this.skip?.();
    const c = this.c;
    const k = key(hex);
    if (!c?.cells[k]) return;
    if (this.kind) return void this.act({ type: 'build', kind: this.kind, at: hex });
    if (this.sendSelected(k)) return;
    this.select(this.sel?.type === 'cell' && this.sel.key === k ? null : { type: 'cell', key: k });
  }

  onPerson(id: number, at: Hex | null): void {
    if (this.busy) return this.skip?.();
    // With someone picked, a click on a workplace sends them there, even if others stand in front of it.
    if (at && !(this.sel?.type === 'person' && this.sel.id === id) && this.sendSelected(key(at))) return;
    this.select({ type: 'person', id });
  }

  /** With one of our people selected, a click on a workplace sends them there. */
  private sendSelected(k: CellKey): boolean {
    const p = this.ownPerson();
    const c = this.c!;
    if (!p || c.cells[k]?.islandId !== 0 || !c.cells[k].building || !slotsAt(c, k)) return false;
    if (p.duty.type === 'work' && p.duty.at === k) return false;
    return this.act({ type: 'assign', person: p.id, duty: { type: 'work', at: k } });
  }

  /** True when the key was used here. */
  key(e: KeyboardEvent): boolean {
    if (this.busy && this.skip && (e.key === ' ' || e.key === 'Enter' || e.key === 'Escape')) {
      this.skip();
      return true;
    }
    return this.ui.key(e);
  }

  /** Right-click puts the picked building or person away. */
  cancel(): void {
    if (this.busy) return;
    if (this.kind) this.pickKind(null);
    else if (this.sel) this.select(null);
  }

  private select(s: Selection): void {
    if (s) this.deps.sfx.select();
    this.sel = s;
    this.kind = null;
    if (this.c) this.refresh();
  }

  private pickKind(kind: BuildingKind | null): void {
    if (this.busy || !this.c) return;
    if (kind) this.deps.sfx.select();
    this.kind = kind;
    if (kind) this.sel = null;
    this.refresh();
  }

  // ---------------------------------------------------------------- moves

  /** Does one of the player's actions, with sound and effects. False when it is not possible. */
  private act(a: Action): boolean {
    const c = this.c;
    if (!c || this.busy) return false;
    const { sfx, ui, renderer } = this.deps;
    const no = whyNot(c, 0, a);
    if (no) {
      sfx.invalid();
      ui.toast(no, 'bad');
      return false;
    }
    const r = act(c, a);
    this.c = r.c;
    if (a.type === 'build') {
      // Workplaces open their panel, so the next step (who works there) is right at hand.
      const again = BUILD_TABS.find((t) => t.id === 'live')?.kinds.includes(a.kind) && !buildProblem(r.c, a.kind);
      if (!again) {
        this.kind = null;
        this.sel = { type: 'cell', key: key(a.at) };
      }
      if (slotsAt(r.c, key(a.at))) ui.tip('camp-work');
    }
    if (a.type === 'remove') this.sel = null;
    this.draw();
    renderer.playEvents(effects(r.events));
    this.sound(a);
    this.news(r.events);
    this.save();
    if (r.c.phase !== 'playing') void this.finish();
    return true;
  }

  private sound(a: Action): void {
    const { sfx } = this.deps;
    switch (a.type) {
      case 'build':
      case 'ship':
        return sfx.place();
      case 'improve':
        return sfx.grow(1);
      case 'claim':
        return sfx.landBought();
      case 'remove':
        return sfx.collapse();
      case 'age':
      case 'ally':
      case 'beacon':
        return sfx.requestDone();
      case 'gift':
      case 'route':
      case 'demand':
        return sfx.coin();
      case 'war':
      case 'raid':
        return sfx.policy();
      default:
        return sfx.select();
    }
  }

  /** The few messages that matter most; all of them are in the news list. */
  private news(events: CampaignEvent[]): void {
    const { ui } = this.deps;
    const entries = events.flatMap((e) => (e.type === 'news' && e.entry.tone !== 'info' ? [e.entry] : []));
    const shown = [...entries.filter((e) => e.tone === 'bad'), ...entries.filter((e) => e.tone === 'good')].slice(0, MAX_TOASTS);
    for (const e of shown) ui.toast(e.text, e.tone, 3200);
  }

  private async endTurn(): Promise<void> {
    const before = this.c;
    if (!before || this.busy) return;
    const { renderer, sfx, ui } = this.deps;
    const session = this.session;
    const r = endTurn(before);
    this.busy = true;
    this.kind = null;
    sfx.select();
    this.refresh();

    // Battles with the player are shown first, in the world as it was.
    const battles = r.events.flatMap((e) => (e.type === 'battle' && (e.report.attacker === 0 || e.report.defender === 0) ? [e.report] : []));
    if (battles.length) {
      this.draw(before.raids.filter((x) => x.left === 1 && !x.returning).map((x) => `r${x.id}`));
      for (const b of battles) {
        await this.fight(r.c, b);
        if (session !== this.session) return;
      }
    }

    this.c = r.c;
    // Whoever left, or a building that burned, can no longer be selected.
    if (this.sel?.type === 'person' && !personById(r.c, this.sel.id)) this.sel = null;
    this.save();
    this.draw();
    renderer.playEvents(effects(r.events));
    const coins = r.events.find((e) => e.type === 'income')?.gains.coins ?? 0;
    if (coins > 0) {
      renderer.playEvents([{ type: 'coins', amount: coins, at: parseKey(r.c.factions[0].hall) }]);
      sfx.coin();
    }
    this.news(r.events);
    if (battles.length) renderer.glideTo(parseKey(r.c.factions[0].hall), NEAR);
    await wait(260);
    if (session !== this.session) return;
    this.busy = false;
    this.refresh();
    if (r.c.phase !== 'playing') return this.finish();
    if (r.c.raids.some((x) => x.to === 0 && !x.returning)) ui.tip('camp-raid');
    if (r.c.turn === 3) ui.tip('camp-ships');
    if (r.c.turn === 6) ui.tip('camp-win');
    await this.settle(session);
  }

  private async fight(after: Campaign, b: BattleReport): Promise<void> {
    const { renderer } = this.deps;
    const session = this.session;
    const color = (f: number): number => LEADERS[after.factions[f].leader].color;
    this.ui.setCinema(true);
    renderer.glideTo(b.at, BATTLE);
    await this.pause(1300);
    if (session !== this.session) return;
    const seconds = renderer.playBattle({
      at: b.at,
      from: parseKey(after.factions[b.attacker].hall),
      attackerColor: color(b.attacker),
      defenderColor: color(b.defender),
      attackers: b.attackers,
      defenders: b.defenders,
      rounds: b.rounds,
      won: b.won,
    });
    await this.pause(seconds * 1000);
    renderer.skipBattle();
    if (session !== this.session) return;
    this.ui.setCinema(false);
    const good = b.won === (b.attacker === 0);
    if (good) this.deps.sfx.seasonPassed();
    else this.deps.sfx.seasonFailed();
    await this.ui.showBattle(after, b);
  }

  /** Waits, unless the player clicks or presses a key to get on with it. */
  private async pause(ms: number): Promise<void> {
    await Promise.race([wait(ms), new Promise<void>((done) => (this.skip = done))]);
    this.skip = null;
  }

  /** Leaders with a question wait for the answer before the turn goes on. */
  private async settle(session: number): Promise<void> {
    for (const o of this.c?.offers ?? []) {
      const option = await this.ui.askOffer(this.c!, o);
      if (session !== this.session) return;
      this.act({ type: 'answer', offer: o.id, option });
    }
  }

  private async finish(): Promise<void> {
    const c = this.c!;
    const { renderer, sfx } = this.deps;
    const session = this.session;
    this.sel = null;
    this.kind = null;
    this.refresh();
    if (c.phase === 'won') {
      sfx.win();
      renderer.fireworks(9);
    } else sfx.seasonFailed();
    await wait(1200);
    if (session !== this.session) return;
    const next = await this.ui.showOver(c);
    if (session !== this.session) return;
    if (next === 'again') {
      this.close();
      this.open();
    } else this.deps.onMenu();
  }
}

/** Whether another one of these could be built now. */
function buildProblem(c: Campaign, kind: BuildingKind): boolean {
  return !landOf(c, 0).some((x) => !whyNot(c, 0, { type: 'build', kind, at: x }));
}

/** Campaign events as the effects the renderer knows. */
function effects(events: CampaignEvent[]): GameEvent[] {
  return events.flatMap((e): GameEvent[] => {
    if (e.type === 'built') return [{ type: 'placed', at: e.at, kind: e.kind }];
    if (e.type === 'claimed') return [{ type: 'landBought', at: e.at, cost: 0 }];
    return [];
  });
}
