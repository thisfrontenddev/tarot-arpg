# 05 · Rejected Cards

[Prototype 04](../04-3d/README.md) with one new mechanic: **the cards you refuse matter**. The altar deals 3 Major cards. You keep 1, the dungeon takes 1 you refused at random, and the last returns to the deck. The dungeon uses its cards against you on every later floor. Four floors of crypt, then the boss: **XV · The Devil**. Everything is low-poly and built in code: faceted, flat-shaded characters lofted from cross-sections, walls of chamfered stone blocks, hand-cut flagstones. No asset files, no textures on stone or bodies.

The gameplay loop this prototype tests, and how it uses tarot: [LOOP.md](LOOP.md).

![Floor 3 with The Tower, The Sun and Strength in the dungeon's hand](docs/cover.png)

![The altar: both outcomes on each card](docs/choice.png)

![The result: what you keep, what the dungeon takes](docs/result.png)

## Run

```
npm install
npm run dev
```

Open http://localhost:5177. `npm run build` type-checks and builds to `dist/`. The build uses relative paths, so it runs from any subfolder of a web server (itch.io does this). Fonts are bundled in `public/fonts/` with their licenses, so the game loads nothing from the network.

## Controls

| Input | Action |
| --- | --- |
| WASD | Move |
| Mouse | Aim |
| Hold left click | Sword combo (3 hits) |
| Space / Shift | Roll (i-frames) |
| Q E R | Cast the arcana in each slot |
| 1 2 3 or click | Keep a card at the altar, then skip the result screen |

## The run

1. **Floors 1 to 4** (The Ossuary, The Drowned Halls, The Bone Chapel, The Deep Vault). Procedural rooms and corridors. Kill every enemy to wake the altar.
2. **The altar**, after floors 1, 2 and 3, deals 3 cards that neither you nor the dungeon holds. The one you keep fills the next slot and heals 2 hearts. The dungeon takes one of the other two. After floor 4 it only heals 2 hearts.
3. **Floor 5: The Chamber Below.** The Devil wakes when you enter the hall. Fireball fans, stomp shockwaves, lane charges, meteor rain, imp summons. Phase 2 at half health.
4. **The Reading.** Your 3 cards, in the order you kept them, read as Root, Trial and Crown, and the cards the dungeon held.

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

## What the dungeon does

The dungeon's cards show at the top right, upside down, with their rule. The numbers are in `CURSE` at the top of `src/game/game.ts`.

| Card | Every later floor |
| --- | --- |
| XVI The Tower | Every 2.4 to 4 seconds, up to two purple rings appear: one on you, one nearby. Lightning hits them about a second later for half a heart. |
| XVII The Star | Hurt enemies heal 3% of their health per second (the Devil 0.25%) |
| XIII Death | Enemies fall, then rise once after 1.5 seconds at 30% health. So does the Devil, at once. |
| XIX The Sun | Moving enemies leave fire for 2.6 seconds. Standing in it costs half a heart. |
| XVIII The Moon | Your torch reaches half as far and burns half as bright |
| VIII Strength | Enemies are 30% bigger with 40% more health (the Devil 15% and 20%) |
| XII The Hanged Man | An enemy hit slows your walk to 55% for 1.8 seconds. Rolling is not slowed. |
| X Wheel of Fortune | Enemies nearly double their walking speed for 1.2 seconds, at random |

Darkness doubles lightning and fire damage too. Spikes, fire and lightning do not trigger The Hanged Man.

## Structure

```
src/
  main.ts           boot, window.__game
  game/game.ts      states, player, enemies, cards, dungeon cards, boss, run flow
  game/cards.ts     card data (skill and dungeon rule) and card-face drawing
  gen/crypt.ts      floor generator (rooms, corridors, pillars, braziers, spikes) and boss arena
  render/lowpoly.ts low-poly kit: loft, limbs, domes, chamfered blocks, hash jitter, merged builders
  render/stage.ts   renderer, camera, torch, light pool
  render/level.ts   flagstones, block walls, pillars, props, altar, see-through walls
  render/models.ts  hero, skeleton, ghoul, imp, cultist, brute (low-poly rigs)
  render/devil.ts   the boss model
  render/fx.ts      particles, slashes, rings, orbs
  render/post.ts    bloom and color grade
  ui/hud.ts         hearts, card slots, dungeon cards, choice and result screens, boss bar, overlays
```

## Test hooks

In the browser console, `__game` exposes `giveCard(id)`, `giveDungeon(id)`, `killAll()` (for good, no revives), `gotoFloor(n)` (5 is the boss), `camZoom` (force a close camera), and `paused` + `sim(frames)` for stepping. `__models` holds the model builders, for close-up lineups.

To try one dungeon card: `__game.giveDungeon('tower'); __game.gotoFloor(2)`. Ids: `tower`, `star`, `death`, `sun`, `moon`, `strength`, `hanged`, `wheel`. A card you or the dungeon already holds is ignored.

## Visual references

Looked at gameplay screenshots before building, for mood only (nothing copied):

- Diablo IV: dark caves with one light pool, a cold-lit boss arena, crypt arches and candle piles. [RPGFan gallery](https://www.rpgfan.com/gallery/diablo-iv-screenshots), [GamingBible](https://www.gamingbible.com/features/diablo-4-beta-evolved-visuals-same-old-gameplay-094282-20230320)
- SurrounDead (model style): faceted low-poly characters and props, flat matte colours, chunky proportions, chipped stone and stakes. [Steam page](https://store.steampowered.com/app/1645820), [Synty case study](https://syntystore.com/blogs/blog/made-with-synty-surroundead)
- Curse of the Dead Gods: pitch black with a torchlight circle, braziers you light, spike traps, a choice of 3 glowing rewards. [Steam page](https://store.steampowered.com/app/1123770), [PC Gamer](https://www.pcgamer.com/curse-of-the-dead-gods-is-a-fast-bloody-action-roguelike-with-a-striking-visual-style), [PlayStation Blog](https://blog.playstation.com/?p=346485), [Xbox Wire](https://news.xbox.com/en-us/2021/02/23/curse-of-the-dead-gods-available-now/), [Push Square](https://pushsquare.com/reviews/ps4/curse-of-the-dead-gods)
