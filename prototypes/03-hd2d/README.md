# Prototype 03: HD-2D (three.js)

Same core idea as 02, rebuilt in real 3D to get the HD-2D look: pixel sprites standing in a lit 3D world, with bloom, a tilt-shift depth of field and cast shadows. A full short run: three floors of **The Falling Keep** (The Tower), then **The World** boss, then your reading as the ending.

The gameplay loop this prototype tests, and how it uses tarot: [LOOP.md](LOOP.md).

## Run it

```
npm install
npm run dev        # http://localhost:5175
```

Controls: WASD move, mouse aim, left click attack, Space dodge, Q Lightning, E Homing Stars, R Reaping Dash.

The run:
1. **Floors 1 to 3, The Falling Keep.** After 5 seconds the keep collapses from where you entered. Tiles glow, shake, then fall. Reach the stairs (golden light) before the floor gives way. Falling costs a heart and drops you a bit ahead. Each floor collapses faster, and you heal 2 hearts between floors.
2. **The World, reversed.** A giant upside-down card in a round arena with pillars for cover. Three patterns in turn: Orbit (rings of orbs), Continents (blasts that land where you stand), Axis (it locks on, shows its lane, then dashes). At half health it turns: immune for a moment, summons, everything faster.
3. **The ending.** The Reader turns your three cards (Past, Present, Future) and reads them. Then you can walk again.

Dying at any point sends you back to floor 1.

## How the look is made

- **3D level:** the generated dungeon becomes real geometry. Back walls are 3 tiles tall; walls between the camera and a room are cut down low (the "dollhouse" cutaway), so the Fool is never hidden. Lone pillars use the column sprite on all sides.
- **Sprites in 3D:** characters, props and the sword are upright planes with the 0x72 pixels, lit by the same lights as the walls and casting real shadows.
- **Light:** cold moonlight casts the shadows; torches and braziers are warm point lights (the 12 nearest are live). Spells flash real light.
- **Post:** bloom on anything brighter than white, tilt-shift blur above and below the Fool, a warm/cool split tone, vignette and grain.
- **Atmosphere:** embers rising from every flame, dust in the air, slanted light shafts, fog.

Where things live:
- `src/render/level.ts`: dungeon to 3D (walls, cutaway, pillars, torches, props).
- `src/render/stage.ts`: camera, lights, embers, shafts.
- `src/render/post.ts`: bloom, tilt-shift and grade.
- `src/render/sprite.ts`: pixel sprite in 3D.
- `src/game/game.ts`: player, enemies, cards, the collapse trial, The World and the ending.
- `src/render/worldBoss.ts`: the boss model (card, ring, orbiting continents).
- `PLAYTEST.md`: what felt good or bad.

Art: 0x72 DungeonTileset II (CC0), see `public/assets/0x72/CREDITS.md`.
