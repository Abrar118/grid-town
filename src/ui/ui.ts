import './frame.css';
import './styles.css';
import '@fontsource/alegreya/400.css';
import '@fontsource/alegreya/500-italic.css';
import '@fontsource/alegreya/600.css';
import '@fontsource/alegreya/700.css';
import '@fontsource/alegreya/800.css';
import '@fontsource/nunito/400.css';
import '@fontsource/nunito/600.css';
import '@fontsource/nunito/700.css';
import '@fontsource/nunito/800.css';
import type { BridgeType, BuildingKind, GameState, Hex, IslandPlan, RelicId } from '../core/types';
import { gameMode, isRiddle, nuclearTools } from '../core';
import { DEFAULT_GRAPHICS, PRESET_LABELS, type GraphicsSettings } from '../render/graphics';
import { loadDistricts, type ArcadeProgress } from '../storage';
import type { FreeView, RunSummary, TitleInfo, ThumbnailFn, TooltipInfo, UIApi, UIHandlers } from './api';
import { LevelCardModal, RelicModal, StoryModal, type StoryScene } from './arcade';
import { RequestBubbles } from './bubbles';
import { CardInfo, type InfoTarget } from './card-info';
import { DEFS_SVG, el, setText } from './dom';
import { Hand } from './hand';
import { Hud } from './hud';
import { Modals } from './modals';
import { TOOL_KEYS, type LinkTool } from './nuclear-ui';
import { FreePalette } from './palette';
import { Powers, type KindRequest } from './powers';
import { POWER_KEYS, type PowerMode } from './powers-logic';
import { SettingsModal, type SoundControls } from './settings';
import { Tips } from './tips';
import { HelpModal } from './tutorials';
import { Tooltip } from './tooltip';
import type { World, WorldNode } from './world';
import { WorldMap } from './worldmap';

const TOAST_MS = 1800;

export class GameUI implements UIApi {
  private state: GameState | null = null;
  private selected: number | null = null;
  private freeKind: BuildingKind | null = null;
  private islandAim = false;
  private free: FreeView = { undos: 0, inspect: null };
  private powerMode: PowerMode | null = null;
  private bridgeMode = false;
  private hud: Hud;
  private hand: Hand;
  private palette: FreePalette;
  private info: CardInfo;
  private tooltip: Tooltip;
  private powers: Powers;
  private modals: Modals;
  private map: WorldMap;
  private relic: RelicModal;
  private levelCard: LevelCardModal;
  private story: StoryModal;
  private settings: SettingsModal;
  private bubbles: RequestBubbles;
  private tips: Tips;
  private help!: HelpModal;
  private toasts = el('div', 'gt-toasts');
  private fpsEl = el('div', 'gt-fps');
  private graphics: GraphicsSettings = DEFAULT_GRAPHICS;
  private lastFps = 0;
  private arcadeProgress!: ArcadeProgress;
  private savedArcadeLevel: number | null = null;

  constructor(private root: HTMLElement, private handlers: UIHandlers, thumbnail: ThumbnailFn) {
    root.classList.add('gt-root');
    root.insertAdjacentHTML('afterbegin', DEFS_SVG);
    const openSettings = () => this.settings.setOpen(true);
    this.hud = new Hud(root, handlers, openSettings, () => this.help.setOpen(true), () => this.openDistricts());
    this.hand = new Hand(root, thumbnail, (i) => this.handlers.onSelectCard(this.selected === i ? null : i), (t, a) => this.info.setHover(t, a));
    this.palette = new FreePalette(
      root,
      thumbnail,
      (kind) => this.handlers.onSelectFreeKind(kind),
      (id) => this.handlers.onUseFreePower(id),
      (on) => this.handlers.onSelectFreeIsland(on),
      (plan) => this.handlers.onSelectIslandPlan(plan),
      (tool) => this.handlers.onSelectLinkTool(tool),
      (type) => this.handlers.onSelectBridgeType(type),
      (target, anchor) => this.info.setHover(target, anchor),
    );
    this.info = new CardInfo(root, thumbnail, handlers);
    this.tooltip = new Tooltip(root);
    this.toasts.setAttribute('role', 'status');
    root.appendChild(this.toasts);
    this.fpsEl.hidden = true;
    root.appendChild(this.fpsEl);
    this.bubbles = new RequestBubbles(root);
    this.tips = new Tips(root, (id) => {
      this.help.setOpen(true, id);
      this.tooltip.show(null, null);
    });
    this.help = new HelpModal(root, () => this.tips.seen);
    this.powers = new Powers(root, handlers, thumbnail);
    this.modals = new Modals(root, handlers, openSettings, thumbnail);
    this.map = new WorldMap(root, {
      onPickLevel: (id) => this.levelCard.openLevel(id, this.arcadeProgress, this.savedArcadeLevel === id),
      onOpenChest: (id) => this.handlers.onOpenChest(id),
      onShowChapter: (ch) => this.handlers.onShowChapter(ch),
      onReadChapter: (ch) => this.handlers.onReadChapter(ch),
      onClose: () => this.handlers.onCloseMap(),
    });
    this.levelCard = new LevelCardModal(root, {
      onPlay: (id, helped) => this.handlers.onPlayLevel(id, helped),
      onContinue: (id) => this.handlers.onContinueLevel(id),
      onEquip: (relics) => this.handlers.onEquip(relics),
      onClose: () => {
        /* returns focus to the map pin */
      },
    });
    this.relic = new RelicModal(root);
    this.story = new StoryModal(root);
    this.settings = new SettingsModal(root, (next) => this.handlers.onChangeGraphics(next));
    window.addEventListener('keydown', this.onKey);
  }

  showTitle(info: TitleInfo): void {
    this.root.classList.add('gt-on-title');
    this.tooltip.show(null, null);
    this.tips.clear();
    this.powers.setCustomBanner(null);
    this.modals.setOverSuppressed(false);
    this.modals.showTitle(info);
    this.bubbles.setHidden(true);
  }

  openArcadeMap(world: World, progress: ArcadeProgress, savedLevelId: number | null): void {
    this.arcadeProgress = progress;
    this.savedArcadeLevel = savedLevelId;
    if (!this.map.isOpen) {
      this.tooltip.show(null, null);
      this.tips.clear();
      this.modals.hideTitle();
      this.modals.setOverSuppressed(true);
      this.bubbles.setHidden(true);
      this.root.classList.remove('gt-on-title');
      this.root.classList.add('gt-on-map');
    }
    this.map.show(world, progress, savedLevelId);
  }

  closeArcadeMap(): void {
    this.map.hide();
    this.root.classList.remove('gt-on-map');
  }

  get mapOpen(): boolean {
    return this.map.isOpen;
  }

  /** The islet under a click on the 3D map. */
  pickMapNode(node: WorldNode): void {
    if (!this.levelCard.isOpen && !this.relic.isOpen && !this.story.isOpen) this.map.pick(node);
  }

  placeMapPins(project: (h: Hex) => { x: number; y: number }): void {
    this.map.place(project);
  }

  showRelic(id: RelicId, onDone: (equip: boolean) => void): void {
    this.relic.open(id, onDone);
  }

  private openDistricts(): void {
    this.tooltip.show(null, null);
    this.modals.openDistricts(loadDistricts());
  }

  showStory(scenes: StoryScene[], onDone?: () => void): void {
    this.tooltip.show(null, null);
    this.story.showScenes(scenes, onDone);
  }

  setOverSuppressed(suppressed: boolean): void {
    this.modals.setOverSuppressed(suppressed);
  }

  placeRequestBubbles(state: GameState, project: (h: Hex) => { x: number; y: number }): void {
    const blocked = this.modals.titleVisible || this.map.isOpen || this.levelCard.isOpen || this.story.isOpen;
    this.bubbles.setHidden(blocked || state.phase !== 'placing');
    this.bubbles.place(state, project);
  }

  tip(id: string): void {
    this.tips.add(id);
  }

  nextTip(): void {
    this.tips.close();
  }

  showRunSummary(
    earned: { name: string; text: string; unlocks?: string }[],
    snapshot: string | null,
    isNewBest: boolean,
    extra?: Pick<RunSummary, 'arcade' | 'endless'>,
  ): void {
    this.modals.showSummary({ earned, snapshot, isNewBest, ...extra });
  }

  render(state: GameState, selected: number | null, muted: boolean, freeKind: BuildingKind | null = null, islandAim = false, free: FreeView = { undos: 0, inspect: null }): void {
    this.free = free;
    this.state = state;
    this.selected = selected;
    this.freeKind = freeKind;
    this.islandAim = islandAim;
    if (!this.modals.titleVisible) this.root.classList.remove('gt-on-title');
    this.root.classList.toggle('gt-mode-free', gameMode(state) === 'free');
    const linkTool = free.linkTool ?? (this.bridgeMode ? 'bridge' : null);
    const bridgeType: BridgeType = free.bridgeType ?? 'timber';
    const islandPlan: IslandPlan = free.islandPlan ?? 'natural';
    this.hud.update(state, muted, free.undos, linkTool, bridgeType);
    this.hand.update(state, selected);
    this.palette.update(state, freeKind, this.powerMode, islandAim, linkTool, bridgeType, islandPlan);
    this.updateInfo(state);
    this.powers.update(state);
    this.modals.update(state);
    this.bubbles.setHidden(this.modals.titleVisible || this.map.isOpen || this.levelCard.isOpen || this.story.isOpen || state.phase !== 'placing');
  }

  private updateInfo(state: GameState): void {
    const kind = this.freeKind ?? (this.selected !== null ? state.hand[this.selected]?.kind : undefined);
    const picked: InfoTarget | null = kind
      ? { kind }
      : this.islandAim
        ? { islandPlan: this.free.islandPlan ?? 'natural' }
        : this.free.linkTool === 'bridge'
          ? { bridgeType: this.free.bridgeType ?? 'timber' }
          : this.free.linkTool
            ? { link: this.free.linkTool }
            : this.powerMode?.free
              ? { power: this.powerMode.id }
              : null;
    this.info.update(state, picked, this.free.inspect, state.phase === 'placing' && !this.modals.titleVisible);
  }

  private anyOverlayOpen(): boolean {
    return (
      this.modals.titleVisible ||
      this.settings.isOpen ||
      this.help.isOpen ||
      this.modals.pageOpen ||
      this.map.isOpen ||
      this.levelCard.isOpen ||
      this.relic.isOpen ||
      this.story.isOpen
    );
  }

  showTooltip(info: TooltipInfo | null): void {
    this.tooltip.show(this.anyOverlayOpen() || this.state?.phase !== 'placing' ? null : info, this.selected ?? (this.freeKind ? 0 : null));
  }

  moveTooltip(screen: { x: number; y: number }): void {
    if (this.anyOverlayOpen() || this.state?.phase !== 'placing') return;
    this.tooltip.move(screen);
  }

  setPowerMode(mode: PowerMode | null): void {
    this.powerMode = mode;
    this.powers.setMode(mode);
    if (this.state) {
      this.palette.update(
        this.state,
        this.freeKind,
        mode,
        this.islandAim,
        this.free.linkTool ?? (this.bridgeMode ? 'bridge' : null),
        this.free.bridgeType ?? 'timber',
        this.free.islandPlan ?? 'natural',
      );
      this.updateInfo(this.state);
    }
  }

  setBridgeMode(active: boolean, text: string | null, onCancel?: () => void): void {
    this.bridgeMode = active;
    this.hud.setBridgeActive(active);
    this.powers.setCustomBanner(active ? text : null, onCancel);
    if (!active) this.powers.showTip(null);
  }

  /** Shows or clears the aiming banner for Road, Railway, Maglev or Remove link. */
  setLinkMode(tool: LinkTool | null, bridgeType: BridgeType, text: string | null, onCancel?: () => void): void {
    this.free = { ...this.free, linkTool: tool, bridgeType };
    this.bridgeMode = tool === 'bridge';
    this.hud.setLinkState(tool, bridgeType);
    this.hud.setBridgeActive(tool === 'bridge');
    this.powers.setCustomBanner(tool ? text : null, onCancel);
    if (!tool) this.powers.showTip(null);
    if (this.state) {
      this.palette.update(this.state, this.freeKind, this.powerMode, this.islandAim, tool, bridgeType, this.free.islandPlan ?? 'natural');
      this.updateInfo(this.state);
    }
  }

  showPowerTip(text: string | null, screen?: { x: number; y: number }, tone: 'bad' | 'good' = 'bad'): void {
    this.powers.showTip(this.anyOverlayOpen() ? null : text, screen, tone);
  }

  pickPowerKind(req: KindRequest, onPick: (kind: BuildingKind) => void): void {
    this.powers.pickKind(req, onPick);
  }

  /** Volume sliders in the settings modal. */
  attachSound(sound: SoundControls): void {
    this.settings.addSound(sound);
  }

  /** Renderer choice in settings (desktop app with a ray-query GPU only). */
  attachRenderer(on: boolean, sub: string, onPick: (rt: boolean) => Promise<boolean>): void {
    this.settings.addRenderer(on, sub, onPick);
  }

  setGraphics(settings: GraphicsSettings): void {
    this.graphics = settings;
    this.settings.setSettings(settings);
    this.fpsEl.hidden = !settings.showFps;
    if (settings.showFps) {
      setText(this.fpsEl, `${this.lastFps || '--'} FPS \u00b7 ${PRESET_LABELS[settings.preset]}`);
    }
  }

  setFps(fps: number): void {
    this.lastFps = fps;
    if (this.graphics.showFps) {
      setText(this.fpsEl, `${fps} FPS \u00b7 ${PRESET_LABELS[this.graphics.preset]}`);
    }
  }

  invalidateThumbs(): void {
    this.hand.invalidate();
    this.palette.invalidate();
    this.info.invalidate();
  }

  openHelp(id?: string): void {
    this.help.setOpen(true, id);
  }

  /** Leaves the title screen without starting a run (the campaign has its own screens). */
  leaveTitle(): void {
    this.tooltip.show(null, null);
    this.tips.clear();
    this.modals.hideTitle();
    this.bubbles.setHidden(true);
    this.root.classList.remove('gt-on-title');
  }

  openSettings(on = true): void {
    this.settings.setOpen(on);
  }

  toast(text: string, tone: 'good' | 'bad' | 'info' = 'info', ms = TOAST_MS): void {
    const t = el('div', `gt-brush gt-toast ${tone}`);
    t.append(el('span', '', text));
    this.toasts.appendChild(t);
    while (this.toasts.children.length > 3) this.toasts.firstElementChild?.remove();
    window.setTimeout(() => t.classList.add('out'), ms);
    window.setTimeout(() => t.remove(), ms + 350);
  }

  private onKey = (e: KeyboardEvent): void => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    const k = e.key.toLowerCase();
    if (this.story.isOpen) {
      if (k === 'escape') {
        this.story.skip();
      } else if (k === 'enter' || k === ' ') {
        if ((e.target as HTMLElement | null)?.closest('button')) return;
        e.preventDefault();
        this.story.next();
      }
      return;
    }
    if (this.modals.pageOpen) {
      if (k === 'escape') this.modals.closePage();
      return;
    }
    if (k === 'm') {
      this.handlers.onToggleMute();
      return;
    }
    if (k === 'g') {
      this.settings.toggle();
      if (this.settings.isOpen) this.tooltip.show(null, null);
      return;
    }
    if (k === 'h' || (k === 'escape' && this.help.isOpen)) {
      this.help.setOpen(!this.help.isOpen);
      if (this.help.isOpen) this.tooltip.show(null, null);
      return;
    }
    if (this.help.isOpen) return;
    if (k === 'escape' && this.settings.isOpen) {
      this.settings.setOpen(false);
      return;
    }
    if (this.settings.isOpen) return;
    if (this.relic.isOpen) {
      if (k === 'escape') this.relic.close();
      return;
    }
    if (this.levelCard.isOpen) {
      if (k === 'escape') this.levelCard.close();
      return;
    }
    if (this.map.isOpen) {
      if (this.map.key(k)) e.preventDefault();
      return;
    }
    const s = this.state;
    if (!s || this.modals.titleVisible) return;
    const n = Number(k);
    if (this.powers.pickerOpen) {
      if (k === 'escape') this.powers.closePicker();
      return;
    }
    if (this.powers.offerOpen) {
      const id = Number.isInteger(n) ? s.powerOffer?.[n - 1] : undefined;
      if (id) this.handlers.onChoosePower(id);
      else if (k === 'escape') this.powers.dismissOffer();
      return;
    }
    if (s.phase === 'choosingPolicy') {
      const id = Number.isInteger(n) ? s.policyOffer[n - 1] : undefined;
      if (id) this.handlers.onChoosePolicy(id);
      return;
    }
    if (k === 'd') {
      this.openDistricts();
      return;
    }
    if (s.phase !== 'placing') return;
    const isFree = gameMode(s) === 'free';
    const curLink = this.free.linkTool ?? (this.bridgeMode ? 'bridge' : null);
    if (k === 'escape' && curLink) {
      this.handlers.onSelectLinkTool(null);
      return;
    }
    if (k === TOOL_KEYS.bridge) {
      this.handlers.onToggleBridge();
      return;
    }
    if (nuclearTools(s)) {
      if (k === TOOL_KEYS.road) {
        this.handlers.onSelectLinkTool(curLink === 'road' ? null : 'road');
        return;
      }
      if (k === TOOL_KEYS.rail) {
        this.handlers.onSelectLinkTool(curLink === 'rail' ? null : 'rail');
        return;
      }
      if (k === TOOL_KEYS.maglev) {
        this.handlers.onSelectLinkTool(curLink === 'maglev' ? null : 'maglev');
        return;
      }
    }
    if (isFree && k === TOOL_KEYS.removeLink) {
      this.handlers.onSelectLinkTool(curLink === 'removeLink' ? null : 'removeLink');
      return;
    }
    if (isFree && k === TOOL_KEYS.island) {
      this.handlers.onSelectFreeIsland(!this.islandAim);
      return;
    }
    if (isFree && Number.isInteger(n) && n >= 1) {
      this.palette.showAge(n - 1);
    } else if (!isFree && Number.isInteger(n) && n >= 1 && n <= s.hand.length) {
      this.handlers.onSelectCard(this.selected === n - 1 ? null : n - 1);
    } else if (k === 't' && gameMode(s) === 'arcade') {
      this.handlers.onHint();
    } else if (!isFree && k === 'r' && s.rerolls > 0) {
      this.handlers.onReroll();
    } else if (k === 'u' && (isFree || isRiddle(s) ? this.free.undos : s.undos) > 0) {
      this.handlers.onUndo();
    } else if (!isFree && k === 'b') {
      this.handlers.onBuyBlessing();
    } else if (!isFree && POWER_KEYS.includes(k)) {
      const id = s.powers?.[POWER_KEYS.indexOf(k)];
      if (id) this.handlers.onUsePower(id);
    } else if (k === 'escape' && this.powers.aiming) {
      if (isFree) this.handlers.onUseFreePower(null);
      else this.handlers.onUsePower(null);
    } else if (k === 'escape' && isFree && this.islandAim) {
      this.handlers.onSelectFreeIsland(false);
    } else if (k === 'escape' && isFree && this.freeKind !== null) {
      this.handlers.onSelectFreeKind(null);
    } else if (k === 'escape' && isFree && this.free.inspect) {
      this.handlers.onInspect(null);
    } else if (k === 'escape' && this.selected !== null) {
      this.handlers.onSelectCard(null);
    }
  };
}
