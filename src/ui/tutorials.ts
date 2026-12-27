import { el, fitToScreen } from './dom';

export interface Tutorial {
  id: string;
  title: string;
  /** Describes the screenshot at public/tutorials/<id>.jpg. */
  alt: string;
  text: string;
  /** Short touch-friendly variant without keyboard or hover wording. */
  phoneText?: string;
}

/**
 * Every tutorial, in the order a player usually meets them. Each pops up once, the first time its
 * feature appears in play (main.ts decides when); the Help page lists them all.
 */
/** The tip in the words of the device: phones have no keys and no hover. */
export function tutorialText(t: Tutorial): string {
  if (!window.matchMedia?.('(max-width: 760px), (max-height: 480px)')?.matches) return t.text;
  return (
    t.phoneText ??
    t.text
      .replace(/\s*\([A-Z0-9\u2013-]+\)/g, '')
      .replace(/\bHover\b/g, 'Tap')
      .replace(/\bhover\b/g, 'tap')
      .replace(/\bClick\b/g, 'Tap')
      .replace(/\bclick\b/g, 'tap')
  );
}

export const TUTORIALS: readonly Tutorial[] = [
  {
    id: 'start',
    alt: 'The hand of cards at the bottom of the screen and an empty grass hex on the island ready for building.',
    title: 'Building',
    text: 'Pick a card from your hand at the bottom, then click an empty grass or sand hex to place it.',
    phoneText: 'Drag a card onto a hex to see its points, and let go to build. Or tap the card, then the hex.',
  },
  {
    id: 'score',
    alt: 'The top bar with the score and season goal bar, and a hex tooltip explaining what a building scores.',
    title: 'Score and seasons',
    text: 'Hover a hex to see what a building scores. Reach the bar target before the season ends.',
    phoneText: 'Tap a hex to see its score. Reach the bar target before the season ends.',
  },
  {
    id: 'tools',
    alt: 'The Reroll and Undo buttons on the right side of the bottom bar.',
    title: 'Reroll and undo',
    text: 'Reroll (R) swaps your hand. Undo (U) takes back your last move.',
    phoneText: 'Tap Reroll to swap your hand. Tap Undo to take back your last move.',
  },
  {
    id: 'grow',
    alt: 'A Cottage with a Garden touching it, which grows into a House.',
    title: 'Growing buildings',
    text: 'Buildings grow when the right neighbours touch them. Each card shows what it grows into.',
  },
  {
    id: 'chain',
    alt: 'Several buildings growing one after another, with the "Chain" bonus shown in the hover tooltip.',
    title: 'Chains',
    text: 'One growth can trigger another nearby for extra points. Hover a hex to preview "Chain ×N".',
  },
  {
    id: 'request',
    alt: 'A resident\'s request bubble above a home, with the hexes within 2 steps of it nearby.',
    title: 'Resident wishes',
    text: 'Meet wishes within 2 steps of the home for bonus points and 3 coins. Unmet wishes shrink the home.',
  },
  {
    id: 'coins',
    alt: 'The coin counter in the top bar and a Market on the island.',
    title: 'Coins',
    text: 'Markets earn 1 coin per level each turn; wishes pay 3. Spend coins on land and putting out fires.',
  },
  {
    id: 'land',
    alt: 'A misty hex at the edge of the town, with its coin price in the hover tooltip.',
    title: 'Buying land',
    text: 'Click a misty hex beside your town to buy it with coins. Buying land takes no turn.',
  },
  {
    id: 'pollution',
    alt: 'A Workshop smoking the cottages around it, and a Garden clearing the smoke next to it.',
    title: 'Pollution',
    text: 'Workshops smoke nearby homes and farms (−2 points). A touching Garden clears the smoke.',
  },
  {
    id: 'policy',
    alt: 'The end-of-season council screen offering three policy cards.',
    title: 'Town policies',
    text: 'After each season, choose 1 of 3 policies. It lasts for the rest of the run.',
  },
  {
    id: 'blessing',
    alt: 'The Blessing meter under the coin counter, and two golden power cards beside the hand.',
    title: 'Blessings & power cards',
    text: 'Every 80 points earns a Blessing, or buy one for 12 coins (B). Hold up to 2 power cards; using one takes no turn.',
  },
  {
    id: 'flood',
    alt: 'Blue warning rings on coastal sand hexes, with a Lighthouse nearby.',
    title: 'Monsoon floods',
    text: 'Blue rings mark sand that floods next turn. A Lighthouse within 2 steps protects it.',
  },
  {
    id: 'fireWarning',
    alt: 'A wisp of smoke over a hex that will catch fire next turn.',
    title: 'Dry spells',
    text: 'Smoke marks the hex that ignites next turn. Gardens, water, sand and mountains stop fire.',
  },
  {
    id: 'fire',
    alt: 'A burning hex with flames, ready to be clicked to put out.',
    title: 'Fire',
    text: 'Fire spreads one hex each turn and burns out buildings after 2 turns. Click a burning hex to douse it (3 coins).',
  },
  {
    id: 'arcade',
    alt: 'The Arcade world map with islands for levels, riddles and chests, and stars on finished levels.',
    title: 'Arcade',
    text: 'Sail through 35 levels across 7 chapters with riddles, chests and storm bosses. Earn 1 to 3 stars per level.',
  },
  {
    id: 'hint',
    alt: 'The Hint button with its light bulb on the score card.',
    title: 'Hints',
    text: 'Press Hint (T) to highlight a strong move. Levels give 3 hints; riddles give unlimited hints.',
  },
  {
    id: 'marvels',
    alt: 'A special hex on the island, with its name and effect in the hover tooltip.',
    title: 'Special hexes',
    text: 'Special hexes hold springs, ruins, treasure or moonstones. Hover one to see its bonus.',
  },
  {
    id: 'districts',
    alt: 'Three buildings touching each other, with the district name in the hover tooltip.',
    title: 'Districts',
    text: 'Three matching buildings touching each other form a district for bonus points and 2 coins. Press F to view recipes.',
  },
  {
    id: 'relics',
    alt: 'A chest on the world map and the small relic icons in the Objectives box.',
    title: 'Relics',
    text: 'Open map chests with stars to unlock permanent relics. Carry up to 2 relics into a level.',
  },
  {
    id: 'riddle',
    alt: 'A riddle island with its full hand of cards and the Restart button.',
    title: 'Riddles',
    text: 'Solve the goal with a fixed set of cards. Undo, Hint and Restart are unlimited.',
  },
  {
    id: 'storm',
    alt: 'Marked hexes on the island and the storm strength bar in the Objectives box.',
    title: 'Storm bosses',
    text: 'Calm the storm with growth, districts and wishes before it strikes. Shrines, towers and castles shelter nearby hexes.',
  },
  {
    id: 'overtime',
    alt: 'The glowing turn banner reading Borrowed time.',
    title: 'Borrowed time',
    text: 'Missed the goal? You get a few extra turns once per level, capped at 2 stars.',
  },
  {
    id: 'bridges',
    alt: 'Two nearby islands connected by a timber bridge across sea hexes.',
    title: 'Bridges & ships',
    text: 'Click Bridge (X), then pick two land hexes across open sea in any direction. Harbors also link islands by ship route.',
    phoneText: 'Tap Bridge, then tap two islands across open sea in any direction.',
  },
  {
    id: 'bridges-long',
    alt: 'A long steel road-and-rail bridge crossing open sea between two islands.',
    title: 'Long bridges & types',
    text: 'Bridges cross open sea in any direction with no length limit in Free build. Pick Timber, Stone, Steel, Road, Rail or Double.',
    phoneText: 'Bridges cross open sea in any direction. Pick Timber, Stone, Steel, Road, Rail or Double.',
  },
  {
    id: 'transit',
    alt: 'A town linked by roads, a railway to a Rail Station, and an elevated maglev train gliding over the sea.',
    title: 'Roads, trains & maglevs',
    text: 'Lay Road (O) or Railway (L) on grass or sand, or link two buildings with Maglev (V). Use Remove link (C) to clear them.',
    phoneText: 'Lay Road or Railway on grass or sand, or link two buildings with Maglev.',
  },
  {
    id: 'power',
    alt: 'A power island feeding a city island across a bridge, with a Cask Yard beside the reactor.',
    title: 'Power & waste',
    text: 'Linked islands share one power net. Reactors need Cask Yards or Deep Vaults on the same net before they leak.',
    phoneText: 'Linked islands share power. Reactors need Cask Yards or Deep Vaults before they leak.',
  },
  {
    id: 'islands-special',
    alt: 'The four island plans: Natural, Power island with a lagoon, wide City island, and Megacity.',
    title: 'Special islands',
    text: 'Pick Island (I) to raise a Natural, Power, City or Megacity island. Leave one sea hex between islands.',
    phoneText: 'Tap Island to raise a Natural, Power, City or Megacity island in open sea.',
  },
  {
    id: 'endless',
    alt: 'The Endless HUD showing the year, cycling season, and rising target.',
    title: 'Endless',
    text: 'Seasons cycle every 15 turns as targets climb each year. Earn a policy after each season.',
  },
  {
    id: 'campaign',
    alt: 'Haven in the middle of the sea with four rival islands around it.',
    title: 'Campaign: five islands',
    text: 'Build on Haven, then press End turn. Drag to orbit and click another island to visit it.',
  },
  {
    id: 'camp-people',
    alt: 'A person selected on the island, with workplaces that have room shown in green.',
    title: 'Everyone has a name',
    text: 'Click a person, then a ringed building to assign work. Workers improve with practice.',
  },
  {
    id: 'camp-work',
    alt: 'The panel of a Farm with two places for workers.',
    title: 'Buildings need workers',
    text: 'Staff farms and workshops so they produce. Keep food green for everyone each turn.',
  },
  {
    id: 'camp-ships',
    alt: 'A trade ship sailing between two islands.',
    title: 'Ships and trade',
    text: 'Click a rival island to trade, gift or send an envoy. Trade ships need a sailor.',
  },
  {
    id: 'camp-raid',
    alt: 'Red warships sailing toward Haven.',
    title: 'Raiders are coming',
    text: 'Train soldiers and pick a stance before warships land. Shields beat charge, charge beats archers, archers beat shields.',
  },
  {
    id: 'camp-win',
    alt: 'The Great Beacon parts next to the four rival islands.',
    title: 'Three ways to win',
    text: 'Unite all islands, finish the 5-part Great Beacon, or lead on points after turn 60.',
  },
  {
    id: 'free',
    alt: 'The Free build bar with a tab for each age and its building cards.',
    title: 'Free build',
    text: 'Build freely with no targets. Pick an age (1–7), place buildings, or tap a placed one to upgrade or remove it.',
    phoneText: 'Build freely with no targets. Pick an age below, then tap a hex to place or upgrade.',
  },
];

export const tutorialById = (id: string): Tutorial | undefined => TUTORIALS.find((t) => t.id === id);

/**
 * The tutorial's screenshot in a paper-photo frame (public/tutorials/<id>.jpg). The frame stays hidden
 * until the image loads, so a missing screenshot leaves just the text.
 */
export function tutorialPhoto(t: Tutorial): HTMLElement {
  const frame = el('div', 'gt-tut-photo');
  frame.hidden = true;
  const img = el('img');
  img.alt = t.alt;
  img.draggable = false;
  img.addEventListener('load', () => (frame.hidden = false));
  img.src = `${import.meta.env.BASE_URL}tutorials/${t.id}.jpg`;
  frame.append(img);
  return frame;
}

/** Shortcut summary shown in the Help modal footer. */
export const HELP_KEYS =
  '1\u20134 card \u00b7 1\u20137 age (Free build) \u00b7 Z C power cards \u00b7 R reroll \u00b7 U undo \u00b7 T hint \u00b7 F districts \u00b7 X bridge \u00b7 O road \u00b7 L railway \u00b7 V maglev \u00b7 C remove link \u00b7 I island \u00b7 H help \u00b7 G settings \u00b7 M mute \u00b7 WASD move \u00b7 F11 fullscreen';

/** The Help page: a menu of every tutorial on the left, the selected one on the right. */
export class HelpModal {
  private layer = el('div', 'gt-layer gt-settings-layer');
  private menu = el('div', 'gt-help-menu');
  private main = el('div', 'gt-help-main');
  private items: HTMLButtonElement[] = [];
  private open = false;

  constructor(parent: HTMLElement, private seen: () => ReadonlySet<string>) {
    this.layer.setAttribute('aria-hidden', 'true');
    const card = el('div', 'gt-settings gt-help gt-paper');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', 'How to play');

    const head = el('div', 'gt-settings-head');
    const titleWrap = el('div');
    const banner = el('h2', 'gt-brush gt-settings-banner');
    banner.innerHTML = '<span>How to play</span>';
    titleWrap.append(el('div', 'gt-label', 'Help'), banner);
    const close = el('button', 'gt-settings-close', '\u00d7');
    close.type = 'button';
    close.title = 'Close (Esc)';
    close.setAttribute('aria-label', 'Close help');
    close.dataset.close = '1';
    head.append(titleWrap, close);

    this.menu.setAttribute('role', 'group');
    this.menu.setAttribute('aria-label', 'Tutorials');
    this.main.setAttribute('aria-live', 'polite');
    const body = el('div', 'gt-help-body');
    body.append(this.menu, this.main);

    const foot = el('div', 'gt-settings-foot');
    const keys = el('div', 'gt-gfx-hint gt-keys', HELP_KEYS);
    const done = el('button', 'gt-btn', 'Done');
    done.type = 'button';
    done.dataset.close = '1';
    foot.append(keys, done);

    card.append(head, body, foot);
    this.layer.appendChild(card);
    parent.appendChild(this.layer);
    this.layer.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t === this.layer || t.closest('[data-close]')) this.setOpen(false);
    });
    this.menu.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('.gt-help-item');
      if (b) this.select(this.items.indexOf(b));
    });
    this.menu.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      const i = this.items.indexOf(document.activeElement as HTMLButtonElement);
      if (i < 0) return;
      e.preventDefault();
      const next = Math.min(this.items.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1)));
      this.select(next);
      this.items[next]?.focus();
    });
  }

  get isOpen(): boolean {
    return this.open;
  }

  /** Open (or close) Help. Opening shows `id`, else the most recently shown tip, else the first tutorial. */
  setOpen(on: boolean, id?: string): void {
    this.open = on;
    if (on) {
      this.fillMenu();
      const recent = [...this.seen()].reverse().find((s) => tutorialById(s));
      const start = TUTORIALS.findIndex((t) => t.id === (id ?? recent));
      this.select(Math.max(0, start));
    }
    this.layer.classList.toggle('show', on);
    this.layer.setAttribute('aria-hidden', String(!on));
    if (on) fitToScreen(this.layer.firstElementChild as HTMLElement);
  }

  private fillMenu(): void {
    const seen = this.seen();
    this.items = TUTORIALS.map((t) => {
      const b = el('button', 'gt-help-item');
      b.type = 'button';
      b.append(el('span', 'gt-help-item-name', t.title));
      if (!seen.has(t.id)) {
        const mark = el('span', 'gt-help-dot');
        mark.title = 'Not seen yet';
        mark.setAttribute('aria-label', 'Not seen yet');
        b.append(mark);
      }
      return b;
    });
    this.menu.replaceChildren(...this.items);
  }

  private select(i: number): void {
    const t = TUTORIALS[i];
    if (!t) return;
    this.items.forEach((b, k) => {
      b.classList.toggle('on', k === i);
      if (k === i) b.setAttribute('aria-current', 'true');
      else b.removeAttribute('aria-current');
    });
    this.main.replaceChildren(el('h3', 'gt-help-title', t.title), tutorialPhoto(t), el('p', 'gt-help-text', tutorialText(t)));
    this.main.scrollTop = 0;
  }
}
