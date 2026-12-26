# Campaign

Five islands share one sea. You run Haven. Four leaders run the others, build their own towns, trade, make friends and fight. A campaign lasts up to 60 turns.

## Ways to win

- **Unite the islands**: every rival is your ally or your vassal (a vassal of your ally counts).
- **Light the Great Beacon**: from the Industrial Age, build its 5 parts, one per turn. A rival can do this too, and then you lose. Raiding an island knocks one part down.
- **Most points on turn 60**: people, buildings, ages, allies and coins.

Being conquered does not end the game. You pay tribute until you buy your freedom or win a battle against your overlord.

## How hard

| | Rivals | Raids | Beacon parts |
|---|---|---|---|
| Calm | make 20% less | from turn 16 | from turn 46, one every 4 turns |
| Normal | make the same as you | from turn 11 | from turn 44, one every 4 turns |
| Fierce | make 25% more | from turn 8 | from turn 36, one every 3 turns |

You start with 40% more on Calm and 25% more on Normal. Measured with simple bots on Normal, 20 games each: the builder won 15, the friend 17, the warlord 13, and a player who does nothing won none. `tests/campaign-wins.test.ts` checks that each way still wins.

## A turn

Do as much as you can pay for, then press End turn. Then people work, ships sail, rivals move and battles are fought.

1. **Build** on open land. A hex that would score well by the normal game rules makes more here: each point of spot score adds 10% to what the workers make.
2. **Send people to work.** Every villager has a name, a trade and a home. They can work in a building, be a soldier, or live on another island as an envoy. Practice in one trade makes them better at it.
3. **Trade.** A trader ship swaps one resource for another with an island and keeps sailing until called home. Each island wants one thing and sells another cheaply, and this changes each season.
4. **Talk.** One gift, demand, alliance or peace offer per island each turn.
5. **Raid or conquer.** Warships carry 4 soldiers each. Charge beats archers, archers beat a shield wall, a shield wall beats a charge. Guards in towers and castles defend.
6. **Enter the next age** when you have the ideas, and pick one lasting boon out of three.

## The Nuclear Age

The seventh age adds power plants, waste storage, towers and labs (`megacity` stays out of Campaign). Power counts per island using the shared `POWER` table; rivals always have enough, and a shortage halves what the new buildings make and house on Haven. A staffed Twin Reactor cancels the Winter joy loss, an Isotope Lab heals wounds twice as fast, a Shelter adds 4 defence without workers and protects nearby buildings from leaks, and a Maglev Hub shortens trade trips by one turn. Unserved reactors cost 6 joy each, warn before leaking, and have a 10% chance each turn to damage themselves and touching buildings.

## Battles on screen

When a raid lands, the camera flies to the beach, the lists step aside, and both sides fight there. Then a report shows the soldiers, the stances and the result. Raiders pick an open beach without a building when there is one.

## Code

- `src/campaign/` holds the rules (pure, no DOM, no three.js). `types.ts` and `data.ts` are the contract. Rivals use the same actions and prices as the player.
- `view(c)` turns a campaign into an ordinary `GameState`, so the normal renderer draws it.
- `src/render/people-types.ts` is what the renderer needs to know about people, ships, flags and battles.
- `src/ui/campaign/` holds the screens. `src/campaign-mode.ts` joins rules, renderer and screens.
