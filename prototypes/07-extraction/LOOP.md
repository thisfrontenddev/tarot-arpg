# Gameplay loop: 07 Extraction

The loop this prototype tests. One option, not the game's decided loop. It uses [prototype 05](../05-rejected-cards/LOOP.md)'s cards and combat, but the cards you own carry over from run to run.

## The loop

1. Choose up to 3 cards you own. Anything you bring can be lost.
2. Enter a large crypt. The two exits are far from the start.
3. Find cards in chests and on elites. Carry 6, use 4.
4. Every 60 seconds the dungeon draws a card nobody holds and gets stronger.
5. Leave with what you have, or stay for more. The Devil guards two cards near one exit.
6. Stand in an exit for 8 seconds while enemies close in.
7. Escape and keep everything you carry. Die and the dungeon holds it next run, on elites you can win it back from.

With 8 cards in the deck, owning all of them is the natural goal. Nothing happens yet when you do.

## How tarot is used

| Role | How |
| --- | --- |
| Skills | The 4 cards in use are skills on Q / E / R / F. |
| Collection | Cards are what you own, risk, lose and win back. |
| Dungeon rules | Each card the dungeon holds changes every enemy, The Devil included, until you win it. |
| Elite rewards | Elites carry the dungeon's cards. |
| Boss | The Devil, optional. |

| Card | If you hold it | If the dungeon holds it |
| --- | --- | --- |
| The Tower | Lightning where you aim | Ringed lightning hits the floor around you |
| The Star | 5 homing stars | Enemies slowly heal |
| Death | Dash that executes the weak | Enemies revive once at 30% health |
| The Sun | Fire nova | Enemies leave trails of fire |
| The Moon | Slowing wave | Your torch light shrinks |
| Strength | Leap and slam | Enemies are bigger and tougher |
| The Hanged Man | Suspends enemies | Enemy hits slow you |
| Wheel of Fortune | 3 spinning blades | Enemies get random speed bursts |

## What it tests

- Do you ever leave a good card at home because you fear losing it?
- Is "one more chest, or leave now?" a real question?
- Is holding the exit for 8 seconds the best moment of the run?
- After dying, do you want your cards back, or to start over?
- Is The Devil worth the risk for two cards?
