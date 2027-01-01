Build a playable prototype of our game jam game in this folder. Read README.md first, then docs/concepts.html (variation I, "The Spread", is the base idea).

## The game
Top-down action roguelite, real-time combat (think Hades or Diablo-style view). Every skill comes from a Major Arcana tarot card. A run is a few levels and a final boss. After each level the player picks 1 of 3 Major cards. The card they pick is a new skill AND it shapes the next level, so the player's choices craft the adventure.

## Stack
Vite + TypeScript + Phaser 3 (pin an exact version). It runs in the browser so we can play-test fast. This prototype is to test whether the game is fun, not to choose our final engine, so keep it simple.

## Controls
- WASD to move, mouse to aim
- Left click: basic attack
- Space: dodge roll with short invulnerability
- Q / W / E: the 3 card skill slots. When all 3 are full, picking a new card asks which slot to replace.

## Cards (Major Arcana only, no suits)
Each card has a skill and a level theme. Keep cards data-driven (one file, one entry per card) so we can add more easily.
- The Tower: lightning strikes the cursor after 0.6 s, big area. Level: crumbling ruins, falling rock hazards.
- The Star: 5 homing stars. Level: open night meadow, wide spaces, more ranged enemies.
- The Moon: drop a decoy that enemies target, turn invisible for 2 s. Level: foggy forest, limited vision, ambush enemies.
- Death: dash through enemies, executing any under 20% health. Level: graveyard, enemies revive once unless executed.
- The Chariot: charge forward, knocking enemies back. Level: long winding canyon, fast charging enemies.
- The Hanged Man: freeze time in a circle for 2 s. Level: still swamp with slowing zones.

## Run structure
1. Start: pick 1 of 3 cards. The first level uses that card's theme.
2. Levels 1 to 3: reach the exit. Clearing all enemies is optional and gives a heal. At the exit, pick 1 of 3 new cards (not ones you already hold). Show each card's skill and its level theme on the choice screen, so the choice is visibly "where do I go next".
3. Level 4: boss arena. The boss is The World. It has 3 attack patterns and a second phase at 50% health.
4. Death or victory: a results screen that lists the cards taken, then a restart.

## Procedural levels that look natural
- No visible square or hex grid. Build organic shapes: noise plus cellular automata for the walkable area, smooth outlines (for example marching squares with smoothing), and props scattered with Poisson disk sampling with random rotation and scale.
- Keep only the largest connected region. Put the start and the exit far apart by path distance.
- Each theme changes the palette, props, hazards and enemy mix.
- Use a seeded RNG and show the seed in the debug overlay, so levels can be reproduced.

## Art
Placeholder art is fine: simple shapes with a distinct colour per theme, and drawn card faces showing the card name and numeral. Make combat readable: hit flash, small screen shake, damage numbers.

## Debug
Press F1 for an overlay: seed, FPS, god mode, skip level, grant any card.

## How to work
- Work through these milestones without stopping unless you're blocked:
  1. Movement, attack, dodge and 2 enemy types on one generated level.
  2. The card system: 6 cards, 3 slots, the 1-of-3 choice screen.
  3. Level themes driven by the chosen card.
  4. The boss and the full run loop.
- After each milestone, run the game, play it in the browser preview, fix what's broken, commit, and tell me in 3 lines or fewer what works.
- Keep a short PLAYTEST.md with what felt good or bad and ideas to try.

## Done when
I can play a full run: pick a card, play 3 generated levels whose look changes with my picks, fight The World, then win or die and restart. No console errors.
