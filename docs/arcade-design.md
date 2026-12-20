# Arcade, Endless and Free Build: design (my calls, written while the user slept; open to review)

## Arcade
- 30 levels in a straight path, 5 per age: Stone (1–5), Bronze (6–10), Iron (11–15), Medieval (16–20), Industrial (21–25), Modern (26–30). Level n+1 unlocks when level n is cleared.
- A level = 2 seasons of 8 turns (16 turns). Level n starts in season `(2*(n-1)) mod 4`, so consecutive levels walk through Spring→Summer, Monsoon→Winter, Spring→Summer… Every age (5 levels) shows every season at least twice. Season hazards (fire in Summer/Winter, floods in Monsoon, snow in Winter) apply as in normal runs, scaled to 8-turn seasons.
- Each season has a score target; the level also has an **objective** (below). Clear = both season targets met and the objective done by the last turn. Stars: 1 = clear, 2 = final score ≥ 1.25× last target, 3 = ≥ 1.5×. Best stars are saved per level.
- Deck: base 5 + every card whose age ≤ the level's age (Arcade ignores achievement unlocks). Hand 4, 2 rerolls per level season, blessings on, council once (between the two seasons, 4 offers).
- Objective types: reach a score; build N of a kind / reach level L of a kind; connect islands; survive a hazard with no losses; have N different kinds; finish with M coins.

## Islands and connections
- Levels can have 1–4 islands. The generator places N small islands (radius 3–4 each) on the sea grid with gaps of 1–3 sea hexes (bridgeable) or 4+ (ship only). All islands fit inside the existing camera framing (the map can grow to radius ~7; adjust camera bounds if needed).
- You start on the home island. Other islands are visible but **you can only build on islands connected to home**.
- **Bridge** (from Bronze Age): a special build action, costs 4 coins per sea hex, no turn. Place a straight bridge across 1–3 sea hexes between two land cells. Walkers use bridges.
- **Ship route** (from Industrial Age, needs Harbor): a Harbor on each of two islands links them regardless of distance. Levels before Industrial only use bridgeable gaps.
- **Roads**: cosmetic paths already exist (footpaths); a bridge counts as road. No separate road mechanic.

## Level list (objective, islands)
Stone: 1 score 60, 1 island (tutorial pacing) · 2 build 2 Houses · 3 have 3 Fishing Huts, coast-heavy island · 4 grow an Orchard, small pond island · 5 score 120 with a Shrine grown to Temple.
Bronze: 6 connect 2 islands by bridge (gap 1) · 7 2 islands, have a Granary on each · 8 score 150, first fire season · 9 2 islands (gap 2), build 3 Pastures · 10 boss: 3 islands, connect all, score 180.
Iron: 11 Quarry + Smithy grown to Foundry · 12 survive Summer fire with no losses (Watchtower) · 13 2 islands, have 8 different kinds · 14 mountain-heavy island, 3 Mills · 15 boss: 3 islands (gaps 2–3), connect all, score 220.
Medieval: 16 build the Castle · 17 Chapel grown to Cathedral · 18 2 Bazaars and 2 Guildhouses · 19 4 islands, connect 3 · 20 boss: 4 islands, connect all, 3 Townhouses.
Industrial: 21 Factory grown to Plant without losing a cottage level · 22 first ship route (far island, 2 Harbors) · 23 3 islands, 2 ship routes, score 260 · 24 have 6 Tenements/Apartments · 25 boss: 4 islands, mix of bridges and ships, score 300.
Modern: 26 Park clears all smoke (no cottage in smoke at end) · 27 Hospital + survive flood and fire · 28 3 Solar Farms and no Factory · 29 4 islands, Rail Station on each connected island · 30 finale: 4 islands, all connected, every age represented, score 350.
(Targets are starting points; tune with the bot so a decent player clears every level and 3 stars are hard.)

## Story: the Architect
You are the Architect of a people who washed ashore on a scattered archipelago after the Long Storm. The old Archivist (narrator) remembers a legend: whoever unites all the islands and relights the **Great Beacon** will guide the lost fleet — the rest of your people — home. Each age is a chapter; each level has a 1–3 sentence opening and closing line from the Archivist; boss levels end a chapter with a short scene. Finale: the Beacon is lit, the fleet's sails appear on the horizon.
Chapters: Stone "Ashore" · Bronze "Across the Water" · Iron "Fire and Stone" · Medieval "The Crown of Islands" · Industrial "Smoke and Sails" · Modern "The Great Beacon".

## Screens
- Title: buttons Arcade · New island · Daily island · Endless · Free build, plus Cards / Achievements.
- Arcade map: a winding path of 30 nodes over a parchment sea chart, grouped by age chapters, showing stars; locked nodes greyed. Click a node → level card (story line, objective, islands, age, seasons) → Play.
- Story scenes: parchment modal with the Archivist's text before/after levels; skippable.
- HUD in Arcade: objective tracker (e.g. "Connect islands 1/2").

## Endless
- Seasons cycle forever (15 turns each), ages advance every 10 turns up to Modern. Season targets keep rising: after Winter of year 1 use the normal targets, then each later season's target = previous + step, step growing 10% per year (tune with the bot). Council after every season.
- Game over when a target is missed or no card in hand (and no reroll/blessing) can be placed anywhere. Best endless score/years saved.

## Free build
- No turns, targets, or game over. Pick any card from a palette of all cards (unlocked or not), place freely; seasons advance every 15 placements; disasters on by default with a toggle (Settings). Land is free to open. Blessing power cards available freely (Axe, Blasting, Drain, Move, Remodel). Score shown for fun. Walkers and day/night as usual. Separate save slot.
