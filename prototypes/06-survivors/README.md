# 06 · Survivors

The cards, enemies and boss of [prototype 05](../05-rejected-cards/README.md) in a survivors-style run: one open arena, automatic attacks, growing crowds, and a card at every level-up. Every second level-up, the dungeon takes a card you refused and uses it against you. Elites let you win those cards back. At 5:00, **XV · The Devil**. No new art: everything is low-poly and built in code.

The gameplay loop this prototype tests, and how it uses tarot: [LOOP.md](LOOP.md).

![Two minutes in: enemies rise again because the dungeon holds Death](docs/cover.png)

![A level-up where the dungeon will take a card](docs/choice.png)

![The end screen: time, kills, level and cards](docs/end.png)

## Run

```
npm install
npm run dev
```

Open http://localhost:5178. `npm run build` type-checks and builds to `dist/`. The build uses relative paths, so it runs from any subfolder of a web server (itch.io does this). Fonts are bundled in `public/fonts/` with their licenses, so the game loads nothing from the network.

## Controls

| Input | Action |
| --- | --- |
| WASD | Move |
| Mouse | Aim: nearby enemies in front of you are hit first |
| Space / Shift | Roll (i-frames) |
| 1 2 3 or click | Keep a card, then skip the result screen |

The sword and the cards attack on their own. Two things differ from 05 because of that: swinging doesn't slow you down or pull you forward, and with Death and Strength your shade does the dash and the leap while you stay where you are.

## The run

| When | What |
| --- | --- |
| 0:00 | Skeletons, then ghouls. Cultists join at 1:00, brutes at 1:30. |
| Each level-up | Up to 3 cards, keep 1. Every second time, the dungeon takes 1 new card you refused. |
| Every 60 seconds | An elite, with one of the dungeon's cards if it has one. Its card floats above it, and an arrow points to it when it is off screen. |
| 5:00 | The Devil. Elites keep coming every minute after that. |

When the dungeon is due a card, the deal has two new cards and one you own. Otherwise it has two you own and one new. If either kind runs short, the other fills in. When every card you can be dealt is at rank 3, a level-up heals 1 heart and doesn't stop the game.

Light matters: standing in the dark doubles the damage you take. Your torch lights braziers when you walk past them.

## Cards

| Card | Power, ranks 1 / 2 / 3 | Every (seconds) |
| --- | --- | --- |
| XVI The Tower | 1 / 2 / 3 lightning bolts, 45 / 55 / 68 damage, short stun | 5 / 4.4 / 3.8 |
| XVII The Star | 5 / 7 / 9 homing stars, 14 / 17 / 20 damage each | 4 / 3.6 / 3.2 |
| XIII Death | Shade dash, 30 / 45 / 62 damage, kills anything under 30% health | 5 / 4.3 / 3.6 |
| XIX The Sun | Fire burst, 28 / 38 / 50 damage and burn, lights braziers | 8 / 7 / 6 |
| XVIII The Moon | 1 / 2 / 3 slowing waves, 24 / 31 / 38 damage | 4 / 3.6 / 3.2 |
| VIII Strength | Shade slam, 38 / 52 / 70 damage, stun | 6 / 5.3 / 4.6 |
| XII The Hanged Man | Suspends enemies for 2.5 / 3 / 3.5 seconds; they take 50% more damage | 10 / 9 / 8 |
| X Wheel of Fortune | 3 / 4 / 5 blades for 5 seconds, 9 / 12 / 15 damage per hit | 9 / 8 / 7 |

What the dungeon's cards do is in [05's README](../05-rejected-cards/README.md#what-the-dungeon-does). Same effects, with two changes for crowds:

- **The Sun:** about 1 enemy in 5 leaves fire, plus elites and The Devil, with 60 fires at most.
- **Strength:** living enemies grow as soon as the dungeon takes it, and shrink back if you win it.

## Keeping it smooth

- At most 55 living enemies, fewer early on, and 22 while The Devil is up.
- At most 6 cultists and 5 brutes, 160 XP gems (extra XP goes into the nearest gem), 6 hearts on the floor. Small damage numbers stop at 40 on screen.
- Each enemy type is merged into about 10 meshes and reused after death (`src/render/crowd.ts`).
- Enemies left far behind come back in from a new side.

Tuning is at the top of `src/game/game.ts`: `RUN` (time, crowds, elites, XP), `POWER` (your cards) and `CURSE` (the dungeon's). Cooldowns are in `src/game/cards.ts`.

## Structure

```
src/
  main.ts           boot, window.__game
  game/game.ts      run, spawning, player, auto attacks, enemies, dungeon cards, boss
  game/cards.ts     card data (ranks, cooldowns, dungeon rule) and card-face drawing
  gen/crypt.ts      the arena
  render/crowd.ts   merged, reused enemy models
  render/gems.ts    XP gems
  render/stage.ts   renderer, camera, torch, light pool
  render/level.ts   floor, walls, pillars, props
  render/models.ts  hero and enemy models
  render/devil.ts   the boss model
  render/fx.ts      particles, slashes, rings, orbs
  render/post.ts    bloom and color grade
  ui/hud.ts         clock, XP, hearts, both hands of cards, choice, end screen
```

## Test hooks

In the browser console, `__game` exposes:

- `gotoTime(seconds)`: `gotoTime(58)` is just before an elite, `gotoTime(298)` just before The Devil.
- `gainXp(n)`: `gainXp(5)` is the first level-up.
- `giveCard(id)`: a card, or one more rank. `giveDungeon(id)`: a card for the dungeon.
- `killAll()`, `stats()` (enemies, draw calls), `camZoom`, and `paused` + `sim(frames)` for stepping.

Ids: `tower`, `star`, `death`, `sun`, `moon`, `strength`, `hanged`, `wheel`.

## Visual references

None new. Prototype 05's are in [its README](../05-rejected-cards/README.md#visual-references).
