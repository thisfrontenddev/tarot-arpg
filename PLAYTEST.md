# Playtest notes

Short log of what felt good or bad, and ideas to try. Newest first.

## Milestone 1: movement, attack, dodge, 2 enemy types

Good
- Generated levels read as natural caves: no grid visible, props break up the outlines.
- Knockback + hit-stop on the basic slash gives hits some weight.
- Revive in the graveyard makes Death's execute feel like the answer to the level.

Bad
- Dead trees on graveyard walls were too busy; thinned them out.
- Standing in a pack drains HP fast (100 to 20 in ~10 s). Fine for now, watch it.
- W is both "move up" and a skill key in the brief. Skills moved to Q / E / R (one constant in `src/run.ts`).

Ideas
- Enemy HP bars only appear once damaged; try showing them on hover or for elites only.

## Milestone 2: 6 cards, 3 slots, pick 1 of 3

Good
- All six skills fire and hit: Tower strike, homing stars, decoy + invisibility, Death's execute dash, Chariot knockback, time-stop circle.
- Card choice panel shows skill and next level together, so the pick reads as "where do I go next".
- Replace prompt appears when the spread is full, with a way back.

Bad
- Debug "grant card" was adding to the cards-taken list; fixed so the results screen only shows real picks.
- Skill name popups stack when casting all three at once.

Ideas
- Card-pair combos (Tower then Star = meteor shower) would make slot choice matter more.

## Milestone 3: level themes driven by the chosen card

Good
- Each theme reads at a glance: grey ruins, blue night meadow, fogged green forest, graveyard, red winding canyon, brown swamp with pools.
- The canyon is one long snaking gorge; chargers down a corridor feel right.
- Fog + hidden stalkers makes the forest tense.

Bad
- The player could end up hidden behind the skill cards at the bottom map edge. Fixed with a thicker wall border on every map (7 cells).
- Fog was nearly black past the light radius; lightened it a bit so silhouettes still show.

Ideas
- Theme hazards are mostly passive. The proposal in docs/core-loop.md (per-domain trials) would give each level a goal beyond "reach the exit".

## Milestone 4: The World and the full run loop

Good
- Full run works: pick, 3 levels themed by picks, pick before the boss, The World, results, restart.
- The boss arena takes the palette of your last pick, so even the final fight reflects your choices.
- Boss patterns are telegraphed (ring bullets, green blast circles, red dash lane); phase 2 at 50% summons husks and speeds up.

Bad
- Reaching the exit crashed the HUD on the same frame (level counter moved before the scene ended). Fixed.
- A bot that never dodges dies to the boss in ~14 s. A human who dodges should be fine, but boss damage needs a real playtest.
- Cards stop mattering in the boss fight if you picked Moon: enemies have a decoy target only for 4 s.

Ideas
- Give the boss one "tell" sound per pattern once audio is in.
- Try 2 levels + boss for shorter jam runs (change `REGULAR_LEVELS` in `src/run.ts`).

## v2 prototype: The Spread (2.5D, lit)

Good
- The 3/4 walls read as real blocks: the Fool walks behind a wall and its top fades so you never lose him.
- Dark rooms with torch pools feel tense. The Moon domain (no torches, small player light) is the strongest mood.
- Each trial changes how you play: running ahead of the Tower collapse, standing still for the Hanged Man, hunting corpses for Death.
- The reading between domains gives the run a story; the ending text is built from your three cards.
- Full chain tested: Reading, 3 domains, Reading with the World reveal, boss fight, ending, journal.

Bad
- Ambient light was so low that roofs looked like holes. Fixed with painted roof tiles, stone rims and a higher ambient.
- Offer cards on the table were too dark under the lights. Fixed: they are no longer lit.
- Long card names ran off the card. Fixed with a width limit.
- The Tower pits still look like a grid of squares.
- The bundle is 1.6 MB (Phaser). Fine for a jam.

Ideas
- Sound: a tell per boss pattern, a low hum for the Hanged Man stillness.
- Give each domain one unique prop to light (altar, grave, well) for more variety in the lit spots.
