import { afterEach, describe, expect, it, vi } from 'vitest';
import { CHAPTERS, LEVELS, type DialogueLine, type Mood, type SpeakerId } from '../src/core';
import { renderPortrait, SPEAKERS } from '../src/ui/portraits';

const VALID_MOODS: Mood[] = ['neutral', 'happy', 'worried', 'surprised'];

function assertValidScript(lines: DialogueLine[], min: number, max: number, label: string): void {
  expect(lines.length, `${label} line count`).toBeGreaterThanOrEqual(min);
  expect(lines.length, `${label} line count`).toBeLessThanOrEqual(max);
  for (const [i, line] of lines.entries()) {
    expect(SPEAKERS[line.speaker], `${label}[${i}] speaker "${line.speaker}"`).toBeDefined();
    expect(line.text.trim().length, `${label}[${i}] empty text`).toBeGreaterThan(0);
    if (line.mood !== undefined) {
      expect(VALID_MOODS, `${label}[${i}] mood "${line.mood}"`).toContain(line.mood);
    }
  }
}

describe('story dialogue scripts and portraits', () => {
  it('validates all 6 chapter opening and closing scenes (5-10 lines)', () => {
    expect(CHAPTERS).toHaveLength(6);
    for (const ch of CHAPTERS) {
      assertValidScript(ch.opening, 5, 10, `chapter ${ch.id} opening`);
      assertValidScript(ch.closing, 5, 10, `chapter ${ch.id} closing`);
    }
  });

  it('validates all 30 level summaries, intros (2-4 lines), and outros (1-3 lines)', () => {
    expect(LEVELS).toHaveLength(30);
    for (const lvl of LEVELS) {
      expect(lvl.summary.trim().length, `level ${lvl.id} summary`).toBeGreaterThan(15);
      assertValidScript(lvl.intro, 2, 4, `level ${lvl.id} intro`);
      assertValidScript(lvl.outro, 1, 3, `level ${lvl.id} outro`);
    }
  });

  it('renders inline SVG portraits for every speaker and mood', () => {
    const speakerIds = Object.keys(SPEAKERS) as SpeakerId[];
    expect(speakerIds).toEqual(expect.arrayContaining(['archivist', 'architect', 'pip', 'oda', 'wren']));
    for (const id of speakerIds) {
      for (const mood of VALID_MOODS) {
        const svg = renderPortrait(id, mood);
        expect(svg.startsWith('<svg ')).toBe(true);
        expect(svg.endsWith('</svg>')).toBe(true);
        expect(svg).toContain('viewBox="0 0 280 380"');
      }
      // Different moods actually change facial expression markup
      expect(renderPortrait(id, 'happy')).not.toBe(renderPortrait(id, 'worried'));
      expect(renderPortrait(id, 'neutral')).not.toBe(renderPortrait(id, 'surprised'));
    }
  });
});

// Minimal DOM stub so StoryModal advancing logic runs under vitest's node environment without extra deps.
class FakeClassList {
  private set = new Set<string>();
  constructor(private sync: (v: string) => void) {}
  add(...names: string[]): void {
    for (const n of names) this.set.add(n);
    this.sync([...this.set].join(' '));
  }
  remove(...names: string[]): void {
    for (const n of names) this.set.delete(n);
    this.sync([...this.set].join(' '));
  }
  toggle(name: string, force?: boolean): boolean {
    const on = force !== undefined ? force : !this.set.has(name);
    if (on) this.set.add(name);
    else this.set.delete(name);
    this.sync([...this.set].join(' '));
    return on;
  }
  contains(name: string): boolean {
    return this.set.has(name);
  }
  reset(cls: string): void {
    this.set = new Set(cls.split(/\s+/).filter(Boolean));
    this.sync([...this.set].join(' '));
  }
}

class FakeElement {
  children: FakeElement[] = [];
  attrs: Record<string, string> = {};
  dataset: Record<string, string> = {};
  style: Record<string, unknown> & { setProperty(k: string, v: string): void } = {
    setProperty(k: string, v: string) {
      this[k] = v;
    },
  };
  listeners = new Map<string, ((e: unknown) => void)[]>();
  textContent = '';
  innerHTML = '';
  type = '';
  tabIndex = 0;
  scrollTop = 0;
  scrollHeight = 0;
  offsetWidth = 100;
  offsetHeight = 100;
  isConnected = true;
  private _className = '';
  classList = new FakeClassList((v) => {
    this._className = v;
  });

  constructor(public tagName: string) {}
  get className(): string {
    return this._className;
  }
  set className(v: string) {
    this.classList.reset(v);
  }
  appendChild(child: FakeElement): FakeElement {
    this.children.push(child);
    return child;
  }
  append(...nodes: FakeElement[]): void {
    this.children.push(...nodes);
  }
  setAttribute(k: string, v: string): void {
    this.attrs[k] = v;
  }
  getAttribute(k: string): string | undefined {
    return this.attrs[k];
  }
  addEventListener(type: string, cb: (e: unknown) => void): void {
    const list = this.listeners.get(type) ?? [];
    list.push(cb);
    this.listeners.set(type, list);
  }
  focus(): void {}
  closest(): FakeElement | null {
    return null;
  }
  findByClass(cls: string): FakeElement | null {
    if (this.classList.contains(cls)) return this;
    for (const c of this.children) {
      const hit = c.findByClass(cls);
      if (hit) return hit;
    }
    return null;
  }
}

describe('StoryModal dialogue progression', () => {
  const origDoc = globalThis.document;
  const origWin = globalThis.window;

  afterEach(() => {
    vi.useRealTimers();
    (globalThis as { document?: unknown }).document = origDoc;
    (globalThis as { window?: unknown }).window = origWin;
  });

  it('finishes typing first, then advances lines, then calls onDone', async () => {
    vi.useFakeTimers();
    const doc = {
      activeElement: null,
      createElement: (tag: string) => new FakeElement(tag),
    };
    const win = {
      innerWidth: 1440,
      innerHeight: 900,
      setTimeout: globalThis.setTimeout.bind(globalThis),
      clearTimeout: globalThis.clearTimeout.bind(globalThis),
      addEventListener: () => {},
      matchMedia: () => ({ matches: false }),
    };
    (globalThis as { document?: unknown }).document = doc;
    (globalThis as { window?: unknown }).window = win;

    const { StoryModal } = await import('../src/ui/arcade');
    const root = new FakeElement('div');
    const modal = new StoryModal(root as unknown as HTMLElement);
    const onDone = vi.fn();

    modal.showScenes(
      [
        {
          label: 'Test',
          title: 'Scene One',
          lines: [
            { speaker: 'archivist', text: 'Hello there, Architect.' },
            { speaker: 'pip', text: 'Ready to build!', mood: 'happy' },
          ],
        },
      ],
      onDone,
    );

    const textEl = root.findByClass('gt-dlg-text')!;
    const arrowEl = root.findByClass('gt-dlg-arrow')!;
    expect(modal.isOpen).toBe(true);
    expect(modal.isTyping).toBe(true);
    expect(arrowEl.classList.contains('visible')).toBe(false);

    // First next() finishes current line instantly instead of skipping it
    modal.next();
    expect(modal.isTyping).toBe(false);
    expect(textEl.textContent).toBe('Hello there, Architect.');
    expect(arrowEl.classList.contains('visible')).toBe(true);
    expect(onDone).not.toHaveBeenCalled();

    // Second next() moves to the second speaker's line
    modal.next();
    expect(modal.isTyping).toBe(true);
    expect(root.findByClass('gt-dlg-name')!.textContent).toBe('Pip');
    expect(root.findByClass('gt-dlg-slot')!.classList.contains('inactive')).toBe(true);

    // Finish line 2, then close scene -> onDone called
    modal.next();
    expect(textEl.textContent).toBe('Ready to build!');
    expect(onDone).not.toHaveBeenCalled();
    modal.next();
    expect(modal.isOpen).toBe(false);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('skips directly to onDone and closes log first on Escape/skip', async () => {
    vi.useFakeTimers();
    const doc = {
      activeElement: null,
      createElement: (tag: string) => new FakeElement(tag),
    };
    const win = {
      innerWidth: 1440,
      innerHeight: 900,
      setTimeout: globalThis.setTimeout.bind(globalThis),
      clearTimeout: globalThis.clearTimeout.bind(globalThis),
      addEventListener: () => {},
      matchMedia: () => ({ matches: true }),
    };
    (globalThis as { document?: unknown }).document = doc;
    (globalThis as { window?: unknown }).window = win;

    const { StoryModal } = await import('../src/ui/arcade');
    const root = new FakeElement('div');
    const modal = new StoryModal(root as unknown as HTMLElement);
    const onDone = vi.fn();

    modal.showScenes(
      [
        {
          label: 'Test',
          title: 'Reduced Motion',
          lines: [
            { speaker: 'oda', text: 'First line.' },
            { speaker: 'wren', text: 'Second line.' },
          ],
        },
      ],
      onDone,
    );

    // Reduced motion shows the full line immediately with arrow visible
    expect(modal.isTyping).toBe(false);
    expect(root.findByClass('gt-dlg-text')!.textContent).toBe('First line.');
    expect(root.findByClass('gt-dlg-arrow')!.classList.contains('visible')).toBe(true);

    modal.toggleLog();
    expect(modal.isLogOpen).toBe(true);
    modal.skip(); // closes log first
    expect(modal.isLogOpen).toBe(false);
    expect(modal.isOpen).toBe(true);
    expect(onDone).not.toHaveBeenCalled();

    modal.skip(); // now skips scene
    expect(modal.isOpen).toBe(false);
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});
