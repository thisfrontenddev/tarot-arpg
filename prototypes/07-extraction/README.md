# 07 · Extraction

The cards, enemies, dungeon effects and boss of [prototype 05](../05-rejected-cards/README.md) in an extraction run: bring cards you own into one large crypt, find more, and get out alive to keep them. Die and the dungeon has them on your next run. No new story or art: everything is low-poly and built in code.

The gameplay loop this prototype tests, and how it uses tarot: [LOOP.md](LOOP.md).

![An elite carrying The Star, with the arrow to the nearest exit](docs/cover.png)

![Choosing what to bring: owned, lost and unfound cards](docs/prep.png)

![The bag: six cards, four in use](docs/bag.png)

![Holding the exit circle](docs/exit.png)

![The Devil and the two cards he guards](docs/devil.png)

## Run

```
npm install
npm run dev
```

Open http://localhost:5179. `npm run build` type-checks and builds to `dist/`. The build uses relative paths, so it runs from any subfolder of a web server (itch.io does this). Fonts are bundled in `public/fonts/` with their licenses, so the game loads nothing from the network.

## Controls

| Input | Action |
| --- | --- |
| WASD | Move |
| Mouse | Aim |
| Hold left click | Sword combo (3 hits) |
| Space / Shift | Roll (i-frames) |
| Q E R F | Use the card in each slot |
| Tab | Open or close the bag. The game stops while it is open. |
| 1 to 6 or click, in the bag | Use a card, or rest it |

Chests open and cards are picked up when you walk up to them.

## The run

1. **Choose up to 3 owned cards.** A new player owns The Tower, Death and The Moon. If you own none, one random card is lent to you.
2. **Explore.** One crypt of 16 rooms and The Devil's hall, new each run. Both exits are over 100 m of walking from the start. The arrow points to the nearest one on foot.
3. **Find cards** in 5 chests and on elites. You carry up to 6, with 4 in use. Leave one on the floor to make room.
4. **Every 60 seconds** the dungeon draws a card nobody holds. Everything in it gets 15% more health, and an elite with 2 others comes for you.
5. **Escape:** stand in an exit circle for 8 seconds. Enemies within 40 m wake and more keep coming. Leaving the circle starts the timer over.

**The Devil** is optional. He sleeps in the hall next to one exit, with two cards on show. He wakes when you get close, and goes back to sleep at full health if you leave his hall for 4 seconds. Neither exit needs his hall.

| How it ends | Cards you carried | Cards you left at home |
| --- | --- | --- |
| Escape | Yours | Yours |
| Die | Lost: the dungeon starts the next run with them | Yours |

Lost cards start the next run on elites, with their effects active. Kill the elite and the effect stops at once. Pick the card up and escape with it to own it again. Lost cards you don't win back stay with the dungeon. If there are too few free cards, The Devil guards lost ones.

Light matters: standing in the dark doubles the damage you take. Your torch lights braziers when you walk past them.

## Saving

Owned and lost cards are saved in the browser (`localStorage`, key `arcana-crypt-07-extraction`) when a run ends. **Reset saved cards** on the first screen goes back to the three starting cards. Click it twice.

Closing or reloading the page during a run cancels the run: nothing is won or lost.

## Cards

What each card does for you is in [05's README](../05-rejected-cards/README.md#cards), and what it does for the dungeon is [just below that](../05-rejected-cards/README.md#what-the-dungeon-does). Same effects, with two changes:

- **Strength:** living enemies grow as soon as the dungeon gets it, and shrink back when it loses it.
- **The Sun:** at most 80 fires at once.

Tuning is at the top of `src/game/game.ts`: `RUN` (clock, exits, enemies, chests, boss) and `CURSE` (the dungeon's cards). Cooldowns are in `src/game/cards.ts`.

## Structure

```
src/
  main.ts           boot, window.__game
  game/game.ts      run, bag, exits, player, enemies, elites, dungeon cards, boss
  game/save.ts      owned and lost cards in the browser
  game/cards.ts     card data (skill and dungeon rule) and card-face drawing
  gen/crypt.ts      crypt generator: rooms, start, two exits, The Devil's hall
  render/crowd.ts   merged, reused enemy models (from 06)
  render/stage.ts   renderer, camera, torch, light pool
  render/level.ts   floor, walls, pillars, props, chests, exits
  render/models.ts  hero and enemy models
  render/devil.ts   the boss model
  render/fx.ts      particles, slashes, rings, orbs
  render/post.ts    bloom and color grade
  ui/hud.ts         clock, hearts, cards, exit timer and arrow, choice, bag and end screens
```

## Test hooks

In the browser console, `__game` exposes:

- `goto(place)`: `'start'`, `'exit1'` (next to The Devil), `'exit2'`, `'devil'`, `'chest'` or `'elite'`.
- `nextDraw()`: one second before the dungeon draws.
- `giveCard(id)`: a card in your bag. `giveDungeon(id)`: a card for the dungeon, on an elite. Both ignore cards that someone already holds.
- `killAll()` (not The Devil), `stats()`, `camZoom`, and `paused` + `sim(frames)` for stepping.

Ids: `tower`, `star`, `death`, `sun`, `moon`, `strength`, `hanged`, `wheel`.

## Visual references

None new. Prototype 05's are in [its README](../05-rejected-cards/README.md#visual-references).
