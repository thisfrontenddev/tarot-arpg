# 04 · Arcana Crypt (3D)

A full 3D take on the core loop, in three.js. You start with **no arcana**. Clear a floor, step on the altar, and pick **1 of 3** Major cards. Four floors of crypt, then the boss: **XV · The Devil**. Everything is low-poly and built in code: faceted, flat-shaded characters lofted from cross-sections, walls of chamfered stone blocks, hand-cut flagstones. No asset files, no textures on stone or bodies.

The gameplay loop this prototype tests, and how it uses tarot: [LOOP.md](LOOP.md).

![Floor 2](docs/floor.png)

![A fight on floor 3](docs/fight.png)

## Run

```
npm install
npm run dev
```

Open http://localhost:5176. `npm run build` type-checks and builds to `dist/`.

## Controls

| Input | Action |
| --- | --- |
| WASD | Move |
| Mouse | Aim |
| Hold left click | Sword combo (3 hits) |
| Space / Shift | Roll (i-frames) |
| Q E R F | Cast the arcana in each slot |
| 1 2 3 or click | Pick a card at the altar |

## The run

1. **Floors 1 to 4** (The Ossuary, The Drowned Halls, The Bone Chapel, The Deep Vault). Procedural rooms and corridors. Kill every enemy to wake the altar.
2. **The altar** deals 3 cards you don't own. The pick fills the next slot and heals 2 hearts.
3. **Floor 5: The Chamber Below.** The Devil wakes when you enter the hall. Fireball fans, stomp shockwaves, lane charges, meteor rain, imp summons. Phase 2 at half health.
4. **The Reading.** Your 4 cards, in the order you drew them, read as Root, Path, Trial and Crown.

Light matters: standing in the dark doubles the damage you take. Your torch lights braziers when you walk past them.

## Cards

| Card | Skill |
| --- | --- |
| XVI The Tower | Lightning strike after a short telegraph, stuns, lights braziers |
| XVII The Star | 5 homing star orbs |
| XIII Death | Dash through enemies, executes those under 30% |
| XIX The Sun | Fire nova with burn, lights braziers in range |
| XVIII The Moon | Crescent wave that slows |
| VIII Strength | Leap and slam |
| XII The Hanged Man | Suspends enemies; they take 50% more damage |
| X Wheel of Fortune | 3 spinning blades around you |

## Structure

```
src/
  main.ts           boot, window.__game
  game/game.ts      states, player, enemies, cards, boss, run flow
  game/cards.ts     card data and card-face drawing
  gen/crypt.ts      floor generator (rooms, corridors, pillars, braziers, spikes) and boss arena
  render/lowpoly.ts low-poly kit: loft, limbs, domes, chamfered blocks, hash jitter, merged builders
  render/stage.ts   renderer, camera, torch, light pool
  render/level.ts   flagstones, block walls, pillars, props, altar, see-through walls
  render/models.ts  hero, skeleton, ghoul, imp, cultist, brute (low-poly rigs)
  render/devil.ts   the boss model
  render/fx.ts      particles, slashes, rings, orbs
  render/post.ts    bloom and color grade
  ui/hud.ts         hearts, card slots, choice screen, boss bar, overlays
```

## Test hooks

In the browser console, `__game` exposes `giveCard(id)`, `killAll()`, `gotoFloor(n)` (5 is the boss), `camZoom` (force a close camera), and `paused` + `sim(frames)` for stepping. `__models` holds the model builders, for close-up lineups.

## Visual references

Looked at gameplay screenshots before building, for mood only (nothing copied):

- Diablo IV: dark caves with one light pool, a cold-lit boss arena, crypt arches and candle piles. [RPGFan gallery](https://www.rpgfan.com/gallery/diablo-iv-screenshots), [GamingBible](https://www.gamingbible.com/features/diablo-4-beta-evolved-visuals-same-old-gameplay-094282-20230320)
- SurrounDead (model style): faceted low-poly characters and props, flat matte colours, chunky proportions, chipped stone and stakes. [Steam page](https://store.steampowered.com/app/1645820), [Synty case study](https://syntystore.com/blogs/blog/made-with-synty-surroundead)
- Curse of the Dead Gods: pitch black with a torchlight circle, braziers you light, spike traps, a choice of 3 glowing rewards. [Steam page](https://store.steampowered.com/app/1123770), [PC Gamer](https://www.pcgamer.com/curse-of-the-dead-gods-is-a-fast-bloody-action-roguelike-with-a-striking-visual-style), [PlayStation Blog](https://blog.playstation.com/?p=346485), [Xbox Wire](https://news.xbox.com/en-us/2021/02/23/curse-of-the-dead-gods-available-now/), [Push Square](https://pushsquare.com/reviews/ps4/curse-of-the-dead-gods)
