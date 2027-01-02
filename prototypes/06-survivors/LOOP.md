# Gameplay loop: 06 Survivors

The loop this prototype tests. One option, not the game's decided loop. It takes the cards and dungeon effects of [prototype 05](../05-rejected-cards/LOOP.md) and puts them in a survivors-style run.

## The run

1. Start in one open arena with no cards. The sword swings on its own at nearby enemies.
2. Enemies come from all sides, in growing numbers, and drop XP.
3. Each level-up stops the game and deals up to 3 cards. Keep 1. A card you own can come back and gets stronger, up to rank 3.
4. On every second level-up, the dungeon takes 1 new card you refused, at random. If you leave it nothing new, it takes nothing.
5. Every 60 seconds an elite appears with one of the dungeon's cards, if there is one left. Kill it and the card is yours at rank 1. Until then the card still works for the dungeon.
6. At 5:00 The Devil appears, with a second phase at half health. Beat him to end the run.
7. Winning or dying shows your time, kills, level and cards. Then you can restart.

The player moves, aims and rolls. Everything else is automatic. The mouse decides which nearby enemy gets hit first.

## How tarot is used

| Role | How |
| --- | --- |
| Powers | The cards you keep fire on their own, with ranks 1 to 3. |
| Dungeon rules | The cards the dungeon takes change every enemy, The Devil included, until you win them back. |
| Elite rewards | Elites carry the dungeon's cards. |
| Boss | The Devil. |

| Card | If you hold it | If the dungeon holds it |
| --- | --- | --- |
| The Tower | Lightning on nearby enemies | Ringed lightning hits the floor around you |
| The Star | Homing stars | Enemies slowly heal |
| Death | Your shade dashes through enemies and executes the weak | Enemies revive once at 30% health |
| The Sun | Fire burst around you | Some enemies leave trails of fire |
| The Moon | Slowing waves | Your torch light shrinks |
| Strength | Your shade leaps and slams | Enemies are bigger and tougher |
| The Hanged Man | Suspends enemies near you | Enemy hits slow you |
| Wheel of Fortune | Spinning blades | Enemies get random speed bursts |

Numbers are in the [README](README.md#cards).

## What it tests

- Is it fun with only moving, aiming and rolling?
- Do you ever keep a card mainly so the dungeon can't have it?
- Is an elite worth chasing for its card, or do you wait for it?
- Can you still feel each dungeon card in a crowd?
- Does the dungeon keep enough cards to matter late in the run?
