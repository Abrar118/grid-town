import { ICON, el } from './dom';
import { tutorialById, tutorialPhoto } from './tutorials';

const KEY = 'grid-town:tips';

function seenSet(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(KEY) ?? '[]') as string[]);
  } catch {
    return new Set();
  }
}

/** One-time tutorials, shown one at a time the first time their feature appears, remembered in localStorage. */
export class Tips {
  readonly seen = seenSet();
  private queue: string[] = [];
  private node: HTMLElement | null = null;
  private more = el('span', 'gt-hint-more');

  constructor(private parent: HTMLElement, private onMore: (id: string) => void) {}

  add(id: string): void {
    if (this.seen.has(id) || this.queue.includes(id) || !tutorialById(id)) return;
    this.queue.push(id);
    if (!this.node) this.next();
    else this.syncMore();
  }

  /** Close the open tip (if any) and show the next queued one. Called on each placement, so tips come one a turn. */
  close(): void {
    const n = this.node;
    if (!n || n.classList.contains('out')) return;
    n.classList.add('out');
    window.setTimeout(() => {
      n.remove();
      this.node = null;
      this.next();
    }, 250);
  }

  /** Immediately clear the visible tip and any queued tips (used when returning to menu or switching modes). */
  clear(): void {
    this.queue = [];
    this.node?.remove();
    this.node = null;
    this.syncMore();
  }

  private syncMore(): void {
    const n = this.queue.length;
    this.more.hidden = n === 0;
    this.more.textContent = `${n} more tip${n === 1 ? '' : 's'} after this`;
  }

  private next(): void {
    const id = this.queue.shift();
    const t = id ? tutorialById(id) : undefined;
    if (!t) return;
    this.seen.add(t.id);
    try {
      localStorage.setItem(KEY, JSON.stringify([...this.seen]));
    } catch {
      /* private mode: the tip just shows again next time */
    }
    const n = el('div', 'gt-paper gt-hint');
    n.setAttribute('role', 'status');
    const ico = el('span', 'gt-hint-ico');
    ico.innerHTML = ICON.bulb;
    const x = el('button', 'gt-hint-x', '\u00d7');
    x.type = 'button';
    x.setAttribute('aria-label', 'Dismiss tip');
    x.addEventListener('click', () => this.close());
    const body = el('div', 'gt-hint-text');
    const isPhone = window.matchMedia('(max-width: 760px), (max-height: 480px)').matches;
    const raw = isPhone ? (t.phoneText ?? t.text.replace(/\s*\([A-Z0-9\u2013-]+\)/g, '').replace(/\bHover\b/g, 'Tap').replace(/\bhover\b/g, 'tap').replace(/\bClick\b/g, 'Tap').replace(/\bclick\b/g, 'tap')) : t.text;
    const link = el('button', 'gt-hint-link', isPhone ? 'More in Help' : 'More in Help (H)');
    link.type = 'button';
    link.addEventListener('click', () => this.onMore(t.id));
    body.append(tutorialPhoto(t), el('strong', 'gt-hint-title', t.title), el('span', '', raw), link, this.more);
    this.syncMore();
    n.append(ico, body, x);
    this.node = n;
    this.parent.appendChild(n);
  }
}
