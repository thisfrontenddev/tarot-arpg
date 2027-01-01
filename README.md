# Tarot ARPG (game jam)

Top-down action roguelite where every skill is a tarot card. Four-person team, one-month jam.

Concept page: [docs/concepts.html](docs/concepts.html) (hosted copy: https://claude.ai/artifact/VmFJoEZPGspaU6s8KWMRVh)
Core loop proposal: [docs/core-loop.md](docs/core-loop.md), visual page [docs/core-loop.html](docs/core-loop.html) (hosted copy: https://claude.ai/artifact/WGbhwX27cpa8MWHyxLaBMT)

## Current direction

- **Major Arcana only, for now.** Each Major card is a skill. Suits are parked.
- **3 skill slots** on Q/W/E, plus basic attack and dodge.
- **Rewards:** at the end of each level, pick 1 of 3 Major cards, like a roguelike bonus choice.
- **The card you pick shapes the next level** (its look, hazards and enemies). The player's choices craft the adventure.
- **Levels are procedurally generated but look natural:** organic shapes, no visible square or hex grid.
- **No meta-progression** for the jam.
- Undecided: a 3-card reading at the start of a run. Suits as modifiers (parked).

## Prototype goal

A full run: a few levels, then an end boss. When that works, the prototype is done.

## Scope targets

Jam version: 10 Majors, 6 enemy types, 2 bosses. Feature freeze on day 22.

## Open decisions

- Team vote on the variation
- Engine
- Art style

## Run the prototype

```
npm install
npm run dev        # http://localhost:5173  (add ?seed=123 to replay a run)
```

Controls: WASD move, mouse aim, left click attack, Space dodge, Q / E / R cast your three cards, F1 debug overlay (seed, FPS, god mode, skip level, grant card).

Where things live:
- `src/data/cards.ts`: every Major Arcana card, one entry each (skill + level theme). Add a card here.
- `src/gen/levelgen.ts`: noise + cellular automata, marching squares, Poisson disk.
- `src/gen/paint.ts`: bakes each level's look from its theme.
- `src/game/boss.ts`: The World.
- `PLAYTEST.md`: what felt good or bad.

## Prototype v2: "The Spread" (2.5D, lit)

Lives in `v2/`. It follows the core loop proposal: the Fool sits with the Reader, draws Past / Present / Future, and each card opens a domain with its own trial. The World is the last card.

```
cd v2
npm install
npm run dev        # http://localhost:5174
```

Controls: WASD move, mouse aim, left click attack, Space dodge, Q / E / R cards, F1 debug (god mode, skip, play any domain or The World, reversed toggle).

What is new compared to v1:
- **2.5D look:** 3/4 view with tall wall blocks (front face + roof), the Fool walks behind walls, drop shadows, things that fly or fall cast a shadow on the ground, foreground chains in parallax.
- **Finished sprites:** 0x72 DungeonTileset II (CC0), see `v2/public/assets/0x72/CREDITS.md`.
- **Dark, lit scenes:** Phaser Light2D with normal maps. Only torches, braziers, the Fool's light and spells light the world.
- **One trial per domain:** the Tower collapses behind you, the Moon asks you to light lanterns in the dark, Death wants executions, the Star drops stars to catch, the Chariot sends a pursuer, the Hanged Man only lets you hit seals while you stand still.
- **Reversed cards** (stronger skill, harder trial), **card pairs** (two linked cards in a row give a combo skill), **repick = upgrade**, and **the reading is the ending**.
- **Fun switches** on the title screen (keys 1-5) and a journal that remembers endings and pairs.

Where things live:
- `v2/src/data/cards.ts`: every card (skill, domain look, trial text, reading lines).
- `v2/src/game/trials.ts`: one trial per domain.
- `v2/src/world/world.ts`: 2.5D walls, torches, depth sorting.
- `v2/src/scenes/ReadingScene.ts`: the table with the Reader between domains.
