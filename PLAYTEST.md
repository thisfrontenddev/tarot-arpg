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
