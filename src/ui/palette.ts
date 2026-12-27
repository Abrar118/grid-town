import type { AgeId, BridgeType, BuildingKind, GameState, IslandPlan, PowerId } from '../core/types';
import { AGES, BUILDINGS, ISLAND_SIZES, POWERS, gameMode } from '../core';
import type { ThumbnailFn } from './api';
import type { InfoTarget } from './card-info';
import { el, esc } from './dom';
import { AGE_ICONS, BRIDGE_SPRITES, LINK_ICONS, MINIMAP_BEZEL, POWER_SPRITES, spriteImg } from './frame/icons';
import { stateMinimapSvg } from './minimap';
import { BRIDGE_TYPES, ISLAND_PLANS, ISLAND_STEP_EVENT, LINK_TOOLS, TOOL_KEYS, islandSizes, type LinkTool } from './nuclear-ui';
import { FREE_POWER_IDS, type PowerMode } from './powers-logic';

type Tab = 'links' | AgeId;

const SHORT_LINK_LABEL: Record<string, string> = {
  removeLink: 'Remove',
  rail: 'Railway',
};

/**
 * Free build bottom command bar ("Harbour Master's Desk"):
 * round brass compass chart at left, age medallions + recessed building trays (or links + bridge/island sub-tray)
 * in the middle, and square brass-and-leather Workshop tools at right.
 */
export class FreePalette {
  private root = el('div', 'gt-palette fr-bar fr-bar-bottom');
  private chartWrap = el('div', 'gt-chart-wrap');
  private chartView = el('div', 'gt-chart-viewport');
  private middle = el('div', 'gt-cmd-mid');
  private right = el('div', 'gt-cmd-right');
  private tabRow = el('div', 'gt-pal-tabs fr-scroll');
  private scroll = el('div', 'gt-palette-scroll fr-scroll');
  private subRow = el('div', 'gt-pal-subrow fr-scroll');
  private powersBox = el('div', 'gt-free-powers');
  private tabs = new Map<Tab, HTMLButtonElement>();
  private groups = new Map<Tab, HTMLElement>();
  private tab: Tab = 'stone';
  /** What was picked at the last update; a new pick opens its tab. */
  private picked: string | null = null;
  private buttons = new Map<BuildingKind, HTMLButtonElement>();
  private linkBtns = new Map<LinkTool, HTMLButtonElement>();
  private islandBtn: HTMLButtonElement | null = null;
  private built = false;
  private subKey = '';
  private chartKey = '';
  private run = 0;

  constructor(
    private parent: HTMLElement,
    private thumb: ThumbnailFn,
    private onPickKind: (kind: BuildingKind | null) => void,
    private onPickPower: (id: PowerId | null) => void,
    private onPickIsland: (on: boolean) => void,
    private onPickIslandPlan: (plan: IslandPlan) => void,
    private onPickLink: (tool: LinkTool | null) => void,
    private onPickBridgeType: (type: BridgeType) => void,
    onHover: (target: InfoTarget | null, anchor?: HTMLElement | null) => void,
  ) {
    this.root.hidden = true;
    this.root.setAttribute('role', 'region');
    this.root.setAttribute('aria-label', 'Free build palette');

    // Left: round brass compass chart window
    this.chartView.className = 'gt-chart-viewport';
    const glass = el('div', 'gt-chart-glass');
    const bezel = document.createElement('img');
    bezel.className = 'gt-chart-bezel';
    bezel.src = MINIMAP_BEZEL;
    bezel.alt = '';
    bezel.draggable = false;
    const cap = el('div', 'gt-chart-cap', 'Chart');
    this.chartWrap.append(this.chartView, glass, bezel, cap);

    // Right: Workshop tools
    this.powersBox.setAttribute('role', 'group');
    this.powersBox.setAttribute('aria-label', 'Free powers');
    this.powersBox.innerHTML = FREE_POWER_IDS.map((id) => {
      const p = POWERS[id];
      const sprite = POWER_SPRITES[id];
      const label = id === 'blasting' ? 'Blast' : p.name;
      return (
        `<button type="button" class="fr-tool-btn gt-free-power" data-free-power="${esc(id)}" aria-pressed="false" aria-label="${esc(p.name)}" title="${esc(p.name)}">` +
        `${sprite ? spriteImg(sprite, 26) : ''}` +
        `<span>${esc(label)}</span></button>`
      );
    }).join('');
    const toolsToggle = el('button', 'fr-tool-btn gt-tools-toggle');
    toolsToggle.type = 'button';
    toolsToggle.setAttribute('aria-expanded', 'false');
    toolsToggle.setAttribute('aria-label', 'Tools');
    toolsToggle.innerHTML = `${POWER_SPRITES.axe ? spriteImg(POWER_SPRITES.axe, 22) : ''}<span>Tools</span>`;
    toolsToggle.addEventListener('click', () => {
      const open = this.root.classList.toggle('tools-open');
      toolsToggle.setAttribute('aria-expanded', String(open));
    });
    this.right.append(el('div', 'gt-workshop-head', 'Workshop'), toolsToggle, this.powersBox);

    // Middle: Age medallions + Islands & links
    this.tabRow.setAttribute('role', 'tablist');
    this.tabRow.setAttribute('aria-label', 'Ages');
    AGES.forEach((a, i) => {
      const name = a.name.replace(/ Age$/, '');
      const b = this.makeTab(a.id, name, i + 1);
      this.tabs.set(a.id, b);
      this.tabRow.append(b);
    });
    const sep = el('span', 'fr-divider gt-tab-sep');
    sep.setAttribute('aria-hidden', 'true');
    const linksTab = this.makeTab('links', 'Islands & links', 0);
    this.tabs.set('links', linksTab);
    this.tabRow.append(sep, linksTab);

    this.tabRow.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-pal-tab]');
      if (b) this.showTab(b.dataset.palTab as Tab);
    });
    this.tabRow.addEventListener('keydown', (e) => {
      const ids = [...this.tabs.keys()];
      let next: Tab | null = null;
      if (e.key === 'ArrowRight') next = ids[(ids.indexOf(this.tab) + 1) % ids.length];
      else if (e.key === 'ArrowLeft') next = ids[(ids.indexOf(this.tab) - 1 + ids.length) % ids.length];
      else if (e.key === 'Home') next = ids[0];
      else if (e.key === 'End') next = ids[ids.length - 1];
      if (!next) return;
      e.preventDefault();
      e.stopPropagation();
      this.showTab(next);
      this.tabs.get(this.tab)!.focus();
    });

    this.scroll.id = 'gt-pal-panel';
    this.scroll.setAttribute('role', 'tabpanel');
    this.subRow.hidden = true;
    this.subRow.setAttribute('role', 'group');

    const hover = (e: Event): void => {
      const b = (e.target as HTMLElement).closest<HTMLElement>(
        '[data-pal-kind], [data-free-power], [data-pal-island], [data-pal-link], [data-bridge-type], [data-island-plan]',
      );
      if (!b) return onHover(null);
      const { palKind, freePower, palLink, bridgeType, islandPlan } = b.dataset;
      if (palKind) onHover({ kind: palKind as BuildingKind }, b);
      else if (freePower) onHover({ power: freePower as PowerId }, b);
      else if (bridgeType) onHover({ bridgeType: bridgeType as BridgeType }, b);
      else if (islandPlan) onHover({ islandPlan: islandPlan as IslandPlan }, b);
      else if (palLink) onHover({ link: palLink as LinkTool }, b);
      else onHover({ island: true }, b);
    };
    this.root.addEventListener('pointerover', hover);
    this.root.addEventListener('focusin', (e) => {
      if ((e.target as HTMLElement).matches(':focus-visible')) hover(e);
    });
    this.root.addEventListener('pointerleave', () => onHover(null));
    this.root.addEventListener('focusout', () => onHover(null));

    this.scroll.addEventListener('wheel', (e) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      if (this.scroll.scrollWidth <= this.scroll.clientWidth + 1) return;
      e.preventDefault();
      this.scroll.scrollLeft += e.deltaY;
    }, { passive: false });

    this.middle.append(this.tabRow, this.scroll);
    this.root.append(this.chartWrap, this.middle, this.right);
    parent.appendChild(this.root);
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => this.syncHeight()).observe(this.root);

    // Also allow clicking/tapping the chart button on narrow screens? No-op keeps visual crisp.
    this.subRow.addEventListener('click', (e) => {
      const bt = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-bridge-type]');
      if (bt) return this.onPickBridgeType(bt.dataset.bridgeType as BridgeType);
      const ip = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-island-plan]');
      if (ip) return this.onPickIslandPlan(ip.dataset.islandPlan as IslandPlan);
      const step = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-island-step]');
      step?.dispatchEvent(new CustomEvent(ISLAND_STEP_EVENT, { bubbles: true, detail: Number(step.dataset.islandStep) }));
    });
    this.scroll.addEventListener('click', (e) => {
      const lnk = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-pal-link]');
      if (lnk) {
        const tool = lnk.dataset.palLink as LinkTool;
        return this.onPickLink(lnk.classList.contains('selected') ? null : tool);
      }
      const isl = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-pal-island]');
      if (isl) return this.onPickIsland(!isl.classList.contains('selected'));
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-pal-kind]');
      if (!b) return;
      const kind = b.dataset.palKind as BuildingKind;
      this.onPickKind(b.classList.contains('selected') ? null : kind);
    });
    this.powersBox.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-free-power]');
      if (!b) return;
      const id = b.dataset.freePower as PowerId;
      this.onPickPower(b.classList.contains('on') ? null : id);
    });
  }

  private makeTab(id: Tab, name: string, keyNum: number): HTMLButtonElement {
    const b = el('button', 'gt-pal-tab fr-medallion');
    b.type = 'button';
    b.id = `gt-pal-tab-${id}`;
    b.dataset.palTab = id;
    b.dataset.age = id === 'links' ? 'modern' : id;
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-controls', 'gt-pal-panel');
    b.setAttribute('aria-label', keyNum ? `${name} (${keyNum})` : name);
    b.title = keyNum ? `${name} (${keyNum})` : name;
    b.innerHTML =
      `<span class="fr-medallion-disk">${spriteImg(AGE_ICONS[id], 22)}</span>` +
      `<span class="gt-med-name">${esc(name)}</span>` +
      (keyNum ? `<kbd class="fr-kbd" aria-hidden="true">${keyNum}</kbd>` : '');
    return b;
  }

  /** Opens the tab of the nth age (0 is the Stone Age). */
  showAge(n: number): void {
    if (AGES[n]) this.showTab(AGES[n].id);
  }

  private showTab(tab: Tab): void {
    this.tab = tab;
    for (const [id, b] of this.tabs) {
      const on = id === tab;
      b.setAttribute('aria-selected', String(on));
      b.classList.toggle('active', on);
      b.tabIndex = on ? 0 : -1;
    }
    for (const [id, g] of this.groups) g.hidden = id !== tab;
    this.scroll.setAttribute('aria-labelledby', this.tabs.get(tab)!.id);
    this.scroll.scrollLeft = 0;
    this.tabs.get(tab)!.scrollIntoView?.({ block: 'nearest', inline: 'center' });
  }

  /** Publishes the dock's distance from the bottom edge so tips, banners and details never overlap it. */
  private syncHeight(): void {
    if (this.root.hidden) {
      this.parent.style.setProperty('--pal-h', '0px');
      return;
    }
    const bottom = parseFloat(getComputedStyle(this.root).bottom) || 0;
    const h = Math.ceil(this.root.getBoundingClientRect().height + bottom);
    this.parent.style.setProperty('--pal-h', `${h}px`);
  }

  invalidate(): void {
    this.built = false;
    this.groups.clear();
    this.buttons.clear();
    this.linkBtns.clear();
    this.islandBtn = null;
    this.subKey = '';
    this.chartKey = '';
    this.scroll.textContent = '';
    this.run++;
  }

  update(
    state: GameState,
    selectedKind: BuildingKind | null,
    powerMode: PowerMode | null,
    islandAim = false,
    linkTool: LinkTool | null = null,
    bridgeType: BridgeType = 'timber',
    islandPlan: IslandPlan = 'natural',
  ): void {
    const show = gameMode(state) === 'free';
    this.root.hidden = !show;
    if (!show) {
      this.subRow.hidden = true;
      this.syncHeight();
      return;
    }
    if (!this.built) this.build();

    // Update live brass compass chart only when terrain/buildings/links change
    const cKey = `${state.turn}:${state.score}:${state.bridges?.length ?? 0}:${state.maglevs?.length ?? 0}:${Object.keys(state.cells).length}`;
    if (cKey !== this.chartKey) {
      this.chartKey = cKey;
      this.chartView.innerHTML = stateMinimapSvg(state);
    }

    // A pick made with a key opens its tab; the marker marks the tab that holds the pick.
    const picked = selectedKind ?? linkTool ?? (islandAim ? 'island' : null);
    const home: Tab | null = selectedKind ? BUILDINGS[selectedKind].age : picked ? 'links' : null;
    if (picked !== this.picked && home) this.showTab(home);
    this.picked = picked;
    for (const [id, b] of this.tabs) b.classList.toggle('has-pick', id === home);

    for (const [tool, b] of this.linkBtns) {
      const on = linkTool === tool;
      b.classList.toggle('selected', on);
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    }
    if (this.islandBtn) {
      this.islandBtn.classList.toggle('selected', islandAim);
      this.islandBtn.classList.toggle('on', islandAim);
      this.islandBtn.setAttribute('aria-pressed', String(islandAim));
      this.islandBtn.dataset.plan = islandPlan;
    }
    for (const [kind, b] of this.buttons) {
      const on = selectedKind === kind;
      const was = b.classList.contains('selected');
      b.classList.toggle('selected', on);
      b.setAttribute('aria-pressed', String(on));
      if (on && !was) b.scrollIntoView?.({ block: 'nearest', inline: 'center' });
    }
    this.powersBox.querySelectorAll<HTMLButtonElement>('[data-free-power]').forEach((b) => {
      const on = powerMode?.id === b.dataset.freePower;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    });

    this.updateSubRow(linkTool === 'bridge', bridgeType, islandAim, islandPlan);
    this.syncHeight();
  }

  private updateSubRow(showBridge: boolean, bridgeType: BridgeType, showIsland: boolean, islandPlan: IslandPlan): void {
    const mode = showBridge ? 'bridge' : showIsland ? 'island' : '';
    this.subRow.hidden = !mode;
    if (!mode) {
      this.subKey = '';
      return;
    }
    const key = mode === 'bridge' ? `bridge:${bridgeType}` : `island:${islandPlan}`;
    // the size changes without a rebuild, so a focused - or + button stays focused
    if (key === this.subKey) return this.updateSize(islandPlan);
    this.subKey = key;
    if (mode === 'bridge') {
      this.subRow.setAttribute('aria-label', 'Bridge type');
      this.subRow.innerHTML = BRIDGE_TYPES.map((t) => {
        const on = t.id === bridgeType;
        return (
          `<button type="button" class="fr-tray gt-sub-opt${on ? ' selected on' : ''}" data-bridge-type="${esc(t.id)}" aria-pressed="${on}" aria-label="${esc(`${t.label}: ${t.desc}`)}">` +
          `<span class="gt-sub-ico"><img src="${BRIDGE_SPRITES[t.id]}" alt="" draggable="false"></span>` +
          `<span class="fr-strip gt-sub-name">${esc(t.label)}</span>` +
          `</button>`
        );
      }).join('');
    } else {
      this.subRow.setAttribute('aria-label', 'Island plan');
      const stepper =
        '<div class="gt-size" role="group" aria-label="Island size">' +
        '<button type="button" class="gt-size-btn" data-island-step="-1" aria-label="Smaller island">\u2212</button>' +
        '<span class="gt-size-n" aria-live="polite"></span>' +
        '<button type="button" class="gt-size-btn" data-island-step="1" aria-label="Bigger island">+</button>' +
        '</div>';
      this.subRow.innerHTML = stepper + ISLAND_PLANS.map((p) => {
        const on = p.id === islandPlan;
        const shortName = p.label.replace(/ island$/i, '');
        return (
          `<button type="button" class="fr-tray gt-sub-opt${on ? ' selected on' : ''}" data-island-plan="${esc(p.id)}" aria-pressed="${on}" aria-label="${esc(`${p.label}: ${p.desc}`)}">` +
          `<span class="gt-sub-ico gt-sub-ico-isl">${p.icon}</span>` +
          `<span class="fr-strip gt-sub-name">${esc(shortName)}</span>` +
          `</button>`
        );
      }).join('');
    }
    this.updateSize(islandPlan);
    const active = this.subRow.querySelector<HTMLElement>('.selected');
    active?.scrollIntoView?.({ block: 'nearest', inline: 'center' });
  }

  /** The number and limits of the island size stepper, when it is shown. */
  private updateSize(plan: IslandPlan): void {
    const label = this.subRow.querySelector('.gt-size-n');
    if (!label) return;
    const size = islandSizes[plan];
    label.textContent = `Size ${size}`;
    const [down, up] = this.subRow.querySelectorAll<HTMLButtonElement>('[data-island-step]');
    down.disabled = size <= ISLAND_SIZES[plan].min;
    up.disabled = size >= ISLAND_SIZES[plan].max;
  }

  private build(): void {
    this.built = true;
    this.buttons.clear();
    this.linkBtns.clear();
    this.scroll.textContent = '';

    // Islands and links tab panel: 3x2 tool grid + inline second tray for Bridge types / Island plans
    const linksWrap = el('div', 'gt-pal-links-wrap');
    const linksGrid = el('div', 'gt-pal-links-grid');

    // Island button first
    const isl = el('button', 'fr-tool-btn gt-pal-link gt-pal-island');
    isl.type = 'button';
    isl.dataset.palIsland = '1';
    isl.dataset.age = 'nuclear';
    isl.dataset.plan = 'natural';
    isl.setAttribute('aria-label', `Island (${TOOL_KEYS.island.toUpperCase()})`);
    isl.setAttribute('aria-pressed', 'false');
    isl.title = `Island (${TOOL_KEYS.island.toUpperCase()})`;
    isl.innerHTML =
      `${spriteImg(LINK_ICONS.island, 22)}` +
      `<span class="gt-pal-name">Island</span>`;
    this.islandBtn = isl;
    linksGrid.append(isl);

    for (const tool of LINK_TOOLS) {
      const b = el('button', 'fr-tool-btn gt-pal-link');
      b.type = 'button';
      b.dataset.palLink = tool.id;
      b.dataset.age = 'nuclear';
      b.setAttribute('aria-label', `${tool.label} (${tool.key})`);
      b.setAttribute('aria-pressed', 'false');
      b.title = `${tool.label} (${tool.key})`;
      b.innerHTML =
        `${spriteImg(LINK_ICONS[tool.id], 22)}` +
        `<span class="gt-pal-name">${esc(SHORT_LINK_LABEL[tool.id] ?? tool.label)}</span>`;
      this.linkBtns.set(tool.id, b);
      linksGrid.append(b);
    }

    const div = el('span', 'fr-divider gt-links-div');
    div.setAttribute('aria-hidden', 'true');
    linksWrap.append(linksGrid, div, this.subRow);
    this.groups.set('links', linksWrap);
    this.scroll.append(linksWrap);

    // Building cards, one group per age (Megacity only comes with its island).
    const allKinds: BuildingKind[] = [];
    for (const age of AGES) {
      const infos = Object.values(BUILDINGS).filter((b) => b.age === age.id && b.kind !== 'megacity');
      if (infos.length === 0) continue;
      const row = el('div', 'gt-pal-items');
      for (const info of infos) {
        const b = el('button', 'gt-pal-card fr-tray');
        b.type = 'button';
        b.dataset.palKind = info.kind;
        b.dataset.age = info.age;
        b.setAttribute('aria-label', info.names[0]);
        b.setAttribute('aria-pressed', 'false');
        b.innerHTML = `<span class="gt-pal-art"><img alt="" draggable="false"></span><span class="gt-pal-name fr-strip">${esc(info.names[0])}</span>`;
        this.buttons.set(info.kind, b);
        allKinds.push(info.kind);
        row.append(b);
      }
      this.groups.set(age.id, row);
      this.scroll.append(row);
    }
    this.showTab(this.tab);
    const run = ++this.run;
    const load = (i: number): void => {
      const kind = allKinds[i];
      if (!kind || run !== this.run) return;
      const img = this.buttons.get(kind)?.querySelector('img');
      if (img) img.src = this.thumb(kind, 1);
      window.setTimeout(() => load(i + 1), 0);
    };
    load(0);
  }
}
