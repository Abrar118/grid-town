import {
  DEFAULT_GRAPHICS,
  PRESET_LABELS,
  applyPreset,
  normalizeGraphics,
  type GraphicsSettings,
  type PresetKey,
} from '../render/graphics';
import { canFullscreen, setFullscreen, watchFullscreen } from '../shell';
import { el, fitToScreen } from './dom';

const PRESETS: readonly PresetKey[] = ['low', 'medium', 'high', 'ultra'];

interface Opt {
  value: string;
  label: string;
}

interface Row {
  key: keyof Omit<GraphicsSettings, 'preset'>;
  label: string;
  sub: string;
  opts: readonly Opt[];
  webglOnly?: boolean;
}

const ROWS: readonly Row[] = [
  {
    key: 'meshDetail',
    label: 'Geometry',
    sub: 'Hex and sea detail',
    opts: [
      { value: 'low', label: 'Low' },
      { value: 'medium', label: 'Medium' },
      { value: 'high', label: 'High' },
    ],
  },
  {
    key: 'shadows',
    label: 'Shadows',
    sub: 'Shadow sharpness',
    opts: [
      { value: 'off', label: 'Off' },
      { value: 'low', label: 'Soft' },
      { value: 'high', label: 'Crisp' },
      { value: 'ultra', label: 'Ultra' },
    ],
  },
  {
    key: 'materials',
    label: 'Materials',
    sub: 'Surface maps and detail',
    webglOnly: true,
    opts: [
      { value: 'simple', label: 'Simple' },
      { value: 'full', label: 'Full' },
    ],
  },
  {
    key: 'skyLight',
    label: 'Sky lighting',
    sub: 'HDR sky environment light',
    webglOnly: true,
    opts: [
      { value: 'false', label: 'Off' },
      { value: 'true', label: 'On' },
    ],
  },
  {
    key: 'waterReflections',
    label: 'Water reflections',
    sub: 'Mirror islands and boats in the sea',
    webglOnly: true,
    opts: [
      { value: 'false', label: 'Off' },
      { value: 'true', label: 'On' },
    ],
  },
  {
    key: 'bloom',
    label: 'Bloom',
    sub: 'Warm light glow',
    opts: [
      { value: 'false', label: 'Off' },
      { value: 'true', label: 'On' },
    ],
  },
  {
    key: 'ssao',
    label: 'Ambient shading',
    sub: 'Soft corner shadows (SSAO)',
    webglOnly: true,
    opts: [
      { value: 'false', label: 'Off' },
      { value: 'true', label: 'On' },
    ],
  },
  {
    key: 'tiltShift',
    label: 'Tilt-shift blur',
    sub: 'Miniature edge softness',
    webglOnly: true,
    opts: [
      { value: 'false', label: 'Off' },
      { value: 'true', label: 'On' },
    ],
  },
  {
    key: 'ambientFx',
    label: 'Weather',
    sub: 'Snow, petals & stars',
    opts: [
      { value: 'false', label: 'Off' },
      { value: 'true', label: 'On' },
    ],
  },
  {
    key: 'renderScale',
    label: 'Resolution',
    sub: 'Display sharpness',
    opts: [
      { value: '1', label: '1×' },
      { value: '1.5', label: '1.5×' },
      { value: '2', label: '2×' },
    ],
  },
  {
    key: 'antialias',
    label: 'Anti-aliasing',
    sub: 'Smooth jagged edges (MSAA)',
    webglOnly: true,
    opts: [
      { value: 'off', label: 'Off' },
      { value: '2x', label: '2×' },
      { value: '4x', label: '4×' },
    ],
  },
  {
    key: 'fsr',
    label: 'FSR Upscaling',
    sub: 'Render smaller and sharpen',
    webglOnly: true,
    opts: [
      { value: 'off', label: 'Off' },
      { value: 'quality', label: 'Quality' },
      { value: 'balanced', label: 'Balanced' },
    ],
  },
  {
    key: 'showFps',
    label: 'FPS Counter',
    sub: 'Show frame rate',
    opts: [
      { value: 'false', label: 'Off' },
      { value: 'true', label: 'Show' },
    ],
  },
];

/** Volume controls the modal drives; implemented by audio/mixer.ts. */
export interface SoundControls {
  readonly settings: Readonly<{ master: number; effects: number; ambience: number }>;
  set(patch: Partial<{ master: number; effects: number; ambience: number }>): void;
}

const SOUND_ROWS = [
  { key: 'master', label: 'Master', sub: 'All game audio' },
  { key: 'effects', label: 'Effects', sub: 'Build & coin sounds' },
  { key: 'ambience', label: 'Ambience', sub: 'Sea, wind & rain' },
] as const;

export class SettingsModal {
  private layer = el('div', 'gt-layer gt-settings-layer');
  private card = el('div', 'gt-settings gt-paper');
  private presetRow = el('div', 'gt-seg gt-presets');
  private customTag = el('span', 'gt-custom-tag', 'Custom');
  private rowsBox = el('div', 'gt-gfx-rows');
  private webglRows: HTMLElement[] = [];
  private settings: GraphicsSettings = DEFAULT_GRAPHICS;
  private open = false;

  constructor(parent: HTMLElement, private onChange: (next: GraphicsSettings) => void) {
    this.layer.setAttribute('aria-hidden', 'true');
    this.card.setAttribute('role', 'dialog');
    this.card.setAttribute('aria-label', 'Graphics settings');

    const head = el('div', 'gt-settings-head');
    const titleWrap = el('div');
    const labelRow = el('div', 'gt-settings-label-row');
    labelRow.append(el('div', 'gt-label', 'Graphics'), this.customTag);
    const banner = el('h2', 'gt-brush gt-settings-banner');
    banner.innerHTML = '<span>Settings</span>';
    titleWrap.append(labelRow, banner);

    const closeBtn = el('button', 'gt-settings-close', '\u00d7');
    closeBtn.type = 'button';
    closeBtn.title = 'Close (Esc)';
    closeBtn.setAttribute('aria-label', 'Close graphics settings');
    closeBtn.dataset.close = '1';
    head.append(titleWrap, closeBtn);

    for (const p of PRESETS) {
      const b = el('button', 'gt-seg-btn', PRESET_LABELS[p]);
      b.type = 'button';
      b.dataset.preset = p;
      this.presetRow.appendChild(b);
    }

    for (const row of ROWS) {
      const node = this.row(row);
      if (row.webglOnly) this.webglRows.push(node);
      this.rowsBox.appendChild(node);
    }
    if (canFullscreen()) this.addFullscreen();

    const foot = el('div', 'gt-settings-foot');
    const hint = el('div', 'gt-gfx-hint gt-keys', 'WASD / Arrows pan \u00b7 Q / E rotate \u00b7 +/\u2212 zoom \u00b7 F11 fullscreen \u00b7 H help');
    const done = el('button', 'gt-btn', 'Done');
    done.type = 'button';
    done.dataset.close = '1';
    foot.append(hint, done);

    this.card.append(head, this.presetRow, this.rowsBox, foot);
    this.layer.appendChild(this.card);
    parent.appendChild(this.layer);

    this.layer.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      if (target === this.layer || target.closest('[data-close]')) {
        this.setOpen(false);
        return;
      }
      const presetBtn = target.closest<HTMLElement>('[data-preset]');
      if (presetBtn) {
        const key = presetBtn.dataset.preset as PresetKey;
        this.emit(applyPreset(key, this.settings));
        return;
      }
      const optBtn = target.closest<HTMLElement>('[data-key]');
      if (optBtn) {
        const key = optBtn.dataset.key as Row['key'];
        const rawVal = optBtn.dataset.val!;
        const parsed =
          rawVal === 'true' ? true : rawVal === 'false' ? false : key === 'renderScale' ? Number(rawVal) : rawVal;
        this.emit(normalizeGraphics({ ...this.settings, [key]: parsed }));
      }
    });

    this.sync();
  }

  /** A row like those of `ROWS`, so the click handler and `sync` treat it the same. */
  private row(row: Row): HTMLElement {
    const wrap = el('div', 'gt-gfx-row');
    const info = el('div', 'gt-gfx-info');
    info.append(el('div', 'gt-gfx-name', row.label), el('div', 'gt-gfx-sub', row.sub));
    const seg = el('div', 'gt-seg');
    for (const opt of row.opts) {
      const b = el('button', 'gt-seg-btn', opt.label);
      b.type = 'button';
      b.dataset.key = row.key;
      b.dataset.val = opt.value;
      seg.appendChild(b);
    }
    wrap.append(info, seg);
    return wrap;
  }

  private upscalingRow(technique: string): HTMLElement {
    return this.row({
      key: 'upscale',
      label: 'Upscaling',
      sub: `${technique}: smoother play, slightly softer picture`,
      opts: [
        { value: 'off', label: 'Off' },
        { value: 'quality', label: 'Quality' },
        { value: 'balanced', label: 'Balanced' },
        { value: 'performance', label: 'Performance' },
      ],
    });
  }

  /** "Fullscreen: Off / On" row; it follows changes made any other way (F11, Esc, the green button). */
  private addFullscreen(): void {
    const wrap = el('div', 'gt-gfx-row');
    const info = el('div', 'gt-gfx-info');
    info.append(el('div', 'gt-gfx-name', 'Fullscreen'), el('div', 'gt-gfx-sub', 'Fill the screen (F11)'));
    const seg = el('div', 'gt-seg');
    const btns = [false, true].map((on) => {
      const b = el('button', 'gt-seg-btn', on ? 'On' : 'Off');
      b.type = 'button';
      b.addEventListener('click', () => void setFullscreen(on));
      seg.appendChild(b);
      return b;
    });
    watchFullscreen((on) =>
      btns.forEach((b, i) => {
        b.classList.toggle('on', (i === 1) === on);
        b.setAttribute('aria-pressed', String((i === 1) === on));
      }),
    );
    wrap.append(info, seg);
    this.rowsBox.prepend(wrap);
  }

  /** Add Master / Effects / Ambience sliders under the graphics rows. */
  addSound(sound: SoundControls): void {
    const box = el('div', 'gt-sound-rows');
    box.appendChild(el('div', 'gt-label', 'Sound'));
    for (const row of SOUND_ROWS) {
      const wrap = el('label', 'gt-gfx-row');
      const info = el('div', 'gt-gfx-info');
      info.append(el('div', 'gt-gfx-name', row.label), el('div', 'gt-gfx-sub', row.sub));
      const range = el('input', 'gt-range');
      range.type = 'range';
      range.min = '0';
      range.max = '1';
      range.step = '0.01';
      range.value = String(sound.settings[row.key]);
      range.setAttribute('aria-label', row.label);
      const fill = (): void => range.style.setProperty('--fill', `${Number(range.value) * 100}%`);
      fill();
      range.addEventListener('input', () => {
        fill();
        sound.set({ [row.key]: Number(range.value) });
      });
      wrap.append(info, range);
      box.appendChild(wrap);
    }
    this.rowsBox.append(box);
  }

  /**
   * "Renderer: WebGL / Ray traced" row; only added once the GPU probe passes. With an `upscaler` ("MetalFX")
   * an "Upscaling" row follows, shown while ray tracing is on.
   */
  addRenderer(on: boolean, sub: string, onPick: (rt: boolean) => Promise<boolean>, upscaler = ''): void {
    const wrap = el('div', 'gt-gfx-row');
    const info = el('div', 'gt-gfx-info');
    info.append(el('div', 'gt-gfx-name', 'Renderer'), el('div', 'gt-gfx-sub', sub));
    const seg = el('div', 'gt-seg');
    const btns = [false, true].map((rt) => {
      const b = el('button', 'gt-seg-btn', rt ? 'Ray traced' : 'WebGL');
      b.type = 'button';
      b.addEventListener('click', async () => mark(await onPick(rt)));
      seg.appendChild(b);
      return b;
    });
    const upscaling = upscaler ? this.upscalingRow(upscaler) : null;
    const mark = (rt: boolean): void => {
      btns.forEach((b, i) => {
        b.classList.toggle('on', (i === 1) === rt);
        b.setAttribute('aria-pressed', String((i === 1) === rt));
      });
      if (upscaling) upscaling.hidden = !rt;
      for (const row of this.webglRows) row.hidden = rt;
    };
    mark(on);
    wrap.append(info, seg);
    this.rowsBox.prepend(...(upscaling ? [wrap, upscaling] : [wrap]));
    this.sync();
  }

  get isOpen(): boolean {
    return this.open;
  }

  setOpen(on: boolean): void {
    this.open = on;
    this.layer.classList.toggle('show', on);
    this.layer.setAttribute('aria-hidden', String(!on));
    if (on) {
      this.sync();
      fitToScreen(this.card);
    }
  }

  toggle(): void {
    this.setOpen(!this.open);
  }

  setSettings(g: GraphicsSettings): void {
    this.settings = g;
    this.sync();
  }

  private emit(next: GraphicsSettings): void {
    this.settings = next;
    this.sync();
    this.onChange(next);
  }

  private sync(): void {
    const g = this.settings;
    this.customTag.hidden = g.preset !== 'custom';
    this.presetRow.querySelectorAll<HTMLElement>('[data-preset]').forEach((b) => {
      const on = b.dataset.preset === g.preset;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    });
    this.rowsBox.querySelectorAll<HTMLElement>('[data-key]').forEach((b) => {
      const key = b.dataset.key as Row['key'];
      const on = String(g[key]) === b.dataset.val;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    });
  }
}
