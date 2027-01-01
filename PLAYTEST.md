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
