# Prototype 02: The Spread (2.5D, lit)

It follows the [core loop proposal](docs/core-loop.md): the Fool sits with the Reader, draws Past / Present / Future, and each card opens a domain with its own trial. The World is the last card.

The gameplay loop this prototype tests, and how it uses tarot: [LOOP.md](LOOP.md).

## Run it

```
npm install
npm run dev        # http://localhost:5174
```

Controls: WASD move, mouse aim, left click attack, Space dodge, Q / E / R cards, F1 debug (god mode, skip, play any domain or The World, reversed toggle).

What is new compared to 01:
- **2.5D look:** 3/4 view with tall wall blocks (front face + roof), the Fool walks behind walls, drop shadows, things that fly or fall cast a shadow on the ground, foreground chains in parallax.
- **Finished sprites:** 0x72 DungeonTileset II (CC0), see `public/assets/0x72/CREDITS.md`.
- **Dark, lit scenes:** Phaser Light2D with normal maps. Only torches, braziers, the Fool's light and spells light the world.
- **One trial per domain:** the Tower collapses behind you, the Moon asks you to light lanterns in the dark, Death wants executions, the Star drops stars to catch, the Chariot sends a pursuer, the Hanged Man only lets you hit seals while you stand still.
- **Reversed cards** (stronger skill, harder trial), **card pairs** (two linked cards in a row give a combo skill), **repick = upgrade**, and **the reading is the ending**.
- **Fun switches** on the title screen (keys 1-5) and a journal that remembers endings and pairs.

Where things live:
- `src/data/cards.ts`: every card (skill, domain look, trial text, reading lines).
- `src/game/trials.ts`: one trial per domain.
- `src/world/world.ts`: 2.5D walls, torches, depth sorting.
- `src/scenes/ReadingScene.ts`: the table with the Reader between domains.
- `PLAYTEST.md`: what felt good or bad.
