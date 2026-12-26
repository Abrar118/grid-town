import { el, fitToScreen } from './dom';

export interface Tutorial {
  id: string;
  title: string;
  /** Describes the screenshot at public/tutorials/<id>.jpg. */
  alt: string;
  text: string;
}

/**
 * Every tutorial, in the order a player usually meets them. Each pops up once, the first time its
 * feature appears in play (main.ts decides when); the Help page lists them all.
 */
export const TUTORIALS: readonly Tutorial[] = [
  {
    id: 'start',
    alt: 'The hand of cards at the bottom of the screen and an empty grass hex on the island ready for building.',
    title: 'Building',
    text: 'Pick a card from your hand at the bottom, then click an empty grass or sand hex to build it there. You play one card a turn, and only that card is replaced; the rest of your hand stays.',
  },
  {
    id: 'score',
    alt: 'The score card at the top right with the season goal bar, and a hex tooltip explaining what a building scores.',
    title: 'Score and seasons',
    text: 'Hover any hex to see what a building there scores and why. Reach the target on the bar at the top before the season ends, or the town fails. The banner counts your turns.',
  },
  {
    id: 'tools',
    alt: 'The Reroll and Undo buttons on the score card at the top right.',
    title: 'Reroll and undo',
    text: 'Bad hand? Reroll (R) swaps all your cards. Made a mistake? Undo (U) takes back your last move. You get 2 rerolls and 1 undo per season.',
  },
  {
    id: 'grow',
    alt: 'A Cottage with a Garden touching it, which grows into a House.',
    title: 'Growing buildings',
    text: 'A building grows when the right neighbours are next to it: a Cottage beside a Garden becomes a House. Each card lists its rules and what it grows into.',
  },
  {
    id: 'chain',
    alt: 'Several buildings growing one after another, with the "Chain" bonus shown in the hover tooltip.',
    title: 'Chains',
    text: 'One growth can let a nearby building grow too. Each extra step in the chain pays more bonus points. When a card is selected, hovering a hex shows "Chain ×N" before you place.',
  },
  {
    id: 'request',
    alt: 'A resident\'s request bubble above a home, with the hexes within 2 steps of it nearby.',
    title: 'Resident wishes',
    text: '"Within 2 steps of home" means the 6 hexes touching their home, plus the ring just outside those. Build what they ask for there (or keep a workshop out of it) before the number in the bubble runs out, for bonus points and 3 coins. If time runs out, they move away and the home shrinks.',
  },
  {
    id: 'coins',
    alt: 'The coin counter on the score card and a Market on the island.',
    title: 'Coins',
    text: 'Markets earn 1 coin per level every turn, and granted wishes pay 3. Spend coins on new land and on putting out fires.',
  },
  {
    id: 'land',
    alt: 'A misty hex at the edge of the town, with its coin price in the hover tooltip.',
    title: 'Buying land',
    text: 'You can afford land. Click a misty hex next to your town to buy it. It does not use a turn, and each purchase costs a little more.',
  },
  {
    id: 'pollution',
    alt: 'A Workshop smoking the cottages around it, and a Garden clearing the smoke next to it.',
    title: 'Pollution',
    text: 'Workshops smoke the hexes around them. A polluted cottage, garden or farm loses 2 points. A Garden clears the smoke on the hexes touching it.',
  },
  {
    id: 'policy',
    alt: 'The end-of-season council screen offering three policy cards.',
    title: 'Town policies',
    text: 'At the end of each season the council offers 3 policies. Pick 1; it lasts for the rest of the run, so choose one that fits your town.',
  },
  {
    id: 'blessing',
    alt: 'The Blessing meter under the coin counter, and two golden power cards beside the hand.',
    title: 'Blessings & power cards',
    text: 'Every 80 points you gain earns a Blessing, or buy one for 12 coins (B). Pick 1 of 3 power cards and hold up to 2. Click a held card (Q, W), then a highlighted hex; Esc cancels. Using one takes no turn. Wild Plot builds any card you can draw on any open hex; Axe, Blasting and Drain clear a forest, mountain or pond; Remodel changes a building; Move relocates one; Rain Charm puts out all fires and spares the next flood. With both slots full, Blessings wait.',
  },
  {
    id: 'flood',
    alt: 'Blue warning rings on coastal sand hexes, with a Lighthouse nearby.',
    title: 'Monsoon floods',
    text: 'Blue rings mark coastal sand that floods next turn. A flooded building drops one level, and a level 1 building is washed away. A Lighthouse within 2 steps protects it.',
  },
  {
    id: 'fireWarning',
    alt: 'A wisp of smoke over a hex that will catch fire next turn.',
    title: 'Dry spells',
    text: 'A wisp of smoke marks the spot that catches fire next turn. Gardens, water, sand and mountains stop a fire from spreading.',
  },
  {
    id: 'fire',
    alt: 'A burning hex with flames, ready to be clicked to put out.',
    title: 'Fire',
    text: 'Fire jumps to one neighbouring building or forest each turn and destroys a building after 2 turns. With no card selected, click a burning hex to put it out (3 coins). Start with the newest flames.',
  },
  {
    id: 'arcade',
    alt: 'The Arcade world map with islands for levels, riddles and chests, and stars on finished levels.',
    title: 'Arcade',
    text: 'Sail through 30 levels in 6 chapters on a world map, with riddles and chests along the way. Each level lasts 2 seasons: meet both targets and the objectives to earn 1 to 3 stars. Chests hold relics, and a storm boss waits at the end of each chapter.',
  },
  {
    id: 'hint',
    alt: 'The Hint button with its light bulb on the score card.',
    title: 'Hints',
    text: 'Stuck? Press Hint (T) to see a good move. Each level gives you 3 hints, and riddles give as many as you like.',
  },
  {
    id: 'marvels',
    alt: 'A special hex on the island, with its name and effect in the hover tooltip.',
    title: 'Special hexes',
    text: 'Some hexes hold something special: a hot spring, old ruins, treasure or a moonstone. Hover one to see what it does, then plan your town around it.',
  },
  {
    id: 'districts',
    alt: 'Three buildings touching each other, with the district name in the hover tooltip.',
    title: 'Districts',
    text: 'Three matching buildings that all touch each other form a named district. It pays bonus points and 2 coins, and each district counts once per run. Press D to see every recipe.',
  },
  {
    id: 'relics',
    alt: 'A chest on the world map and the small relic icons in the Objectives box.',
    title: 'Relics',
    text: 'Chests on the world map hold relics, small helpers you keep for good. Win stars to open them, then carry up to 2 into a level. Hover a relic icon to see what it does.',
  },
  {
    id: 'riddle',
    alt: 'A riddle island with its full hand of cards and the Restart button.',
    title: 'Riddles',
    text: 'A riddle gives you a fixed set of cards and leaves nothing to luck. Reach its goal with exactly those cards. Undo and Hint as often as you like, or press Restart to begin again.',
  },
  {
    id: 'storm',
    alt: 'Marked hexes on the island and the storm strength bar in the Objectives box.',
    title: 'Storm bosses',
    text: 'Every few cards the storm strikes the marked hexes: it shrinks buildings, sets fires or freezes them. Calm it with growth, districts and granted wishes. Shrines, Watchtowers, Lighthouses, Chapels and Castles shelter everything within 2 steps.',
  },
  {
    id: 'overtime',
    alt: 'The glowing turn banner reading Borrowed time.',
    title: 'Borrowed time',
    text: 'You missed the goal, so the tide gives you a few extra turns, once per level. Reach it before they run out. A level finished on borrowed time earns at most 2 stars.',
  },
  {
    id: 'bridges',
    alt: 'Two nearby islands connected by a timber bridge across sea hexes.',
    title: 'Bridges & ships',
    text: 'On multi-island maps you can only build on islands connected to home. From the Bronze Age, click Bridge (X), choose a land hex on a connected island, then click a second land hex in a straight line 1\u20133 sea hexes away (4 coins per sea hex, no turn). From the Industrial Age, Harbors on two islands link them by ship route across any distance.',
  },
  {
    id: 'endless',
    alt: 'The Endless HUD showing the year, cycling season, and rising target.',
    title: 'Endless',
    text: 'Seasons cycle forever in 15-turn stretches while targets climb each year. Earn a Town Council policy after every season until all 20 are claimed. The run ends if you miss a target or have no playable action left.',
  },
  {
    id: 'campaign',
    alt: 'Haven in the middle of the sea with four rival islands around it.',
    title: 'Campaign: five islands',
    text: 'You lead Haven, the island in the middle. Pick a building at the bottom and click a green hex; gold is the best spot. Then press End turn. Drag to turn the view, right-drag to move it, or click an island on the left to fly there.',
  },
  {
    id: 'camp-people',
    alt: 'A person selected on the island, with workplaces that have room shown in green.',
    title: 'Everyone has a name',
    text: 'Click a person, then click a building with a green ring: they walk there and start to work. The longer they do a job, the better they get at it. People can also be soldiers, envoys and sailors.',
  },
  {
    id: 'camp-work',
    alt: 'The panel of a Farm with two places for workers.',
    title: 'Buildings need workers',
    text: 'A Farm or Workshop makes nothing until someone works there. Use its panel to send people, or press "Let them choose" in the People list. Everyone eats 1 food a turn, so keep the food number green.',
  },
  {
    id: 'camp-ships',
    alt: 'A trade ship sailing between two islands.',
    title: 'Ships and trade',
    text: 'Click another island to talk, trade, send a gift or an envoy. A trade ship needs a sailor. Give what they want this season and take what they have plenty of: you earn more, and they like you more with every trip.',
  },
  {
    id: 'camp-raid',
    alt: 'Red warships sailing toward Haven.',
    title: 'Raiders are coming',
    text: 'Warships are on their way. Make people soldiers before they land, staff a Watchtower, and set your stance: shields beat a charge, a charge beats archers, and archers beat shields. A lost battle costs stores and burns a building, but the game goes on.',
  },
  {
    id: 'camp-win',
    alt: 'The Great Beacon parts next to the four rival islands.',
    title: 'Three ways to win',
    text: 'Unite the islands: make every rival your ally, or take them by force. Finish the Great Beacon, 5 parts, from the Industrial Age. Or have the most points after turn 60. Raids knock parts off a Beacon, so watch who is building one.',
  },
  {
    id: 'free',
    alt: 'The Free build card palette showing all 28 buildings grouped by age.',
    title: 'Free build',
    text: 'Build without targets or game over. Hover a card to see what it does, then click a hex to place it. Markets, harbors and granted wishes earn coins. Click a building to upgrade it with coins or remove it. Undo (U) takes back up to 50 moves, and you can turn disasters on or off.',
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
    const keys = el('div', 'gt-gfx-hint', '1\u20134 pick a card \u00b7 R reroll \u00b7 U undo \u00b7 T hint \u00b7 D districts \u00b7 H help \u00b7 G settings \u00b7 M mute');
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
    this.main.replaceChildren(el('h3', 'gt-help-title', t.title), tutorialPhoto(t), el('p', 'gt-help-text', t.text));
    this.main.scrollTop = 0;
  }
}
