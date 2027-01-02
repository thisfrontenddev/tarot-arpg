# Gameplay loop: 05 Rejected Cards

The loop this prototype tests. One option, not the game's decided loop. It is [prototype 04](../04-3d/LOOP.md) plus one mechanic: the dungeon takes a card you refused.

## The run

1. Start with no cards. The dungeon has none either.
2. Floors 1 to 4 (The Ossuary, The Drowned Halls, The Bone Chapel, The Deep Vault): procedural crypt. Kill every enemy to wake the altar.
3. After floors 1, 2 and 3, the altar deals 3 cards nobody holds and heals 2 hearts:
   - you keep 1, as a skill;
   - the dungeon takes 1 of the 2 you refused, at random;
   - the last one returns to the deck and can be dealt again.
4. After floor 4 there are no cards. The altar only heals 2 hearts.
5. Floor 5, The Chamber Below: The Devil, with a second phase at half health.
6. The Reading: your 3 cards, in the order you kept them, read as Root, Trial and Crown. It also lists what the dungeon held.

You reach the Devil with 3 skills against 3 dungeon cards. Each dungeon card lasts for every later floor, and they stack.

## How tarot is used

| Role | How |
| --- | --- |
| Skills | The card you keep is a skill on Q / E / R. |
| Dungeon rules | The card the dungeon takes changes every later floor, the Devil's included. |
| Ending | The reading of your 3 cards. |
| Boss | The Devil. |

| Card | If you keep it | If the dungeon takes it |
| --- | --- | --- |
| The Tower | Lightning where you aim | Ringed lightning hits the floor around you. It does not hurt enemies. |
| The Star | 5 homing stars | Enemies slowly heal |
| Death | Dash that executes the weak | Enemies revive once at 30% health |
| The Sun | Fire nova | Enemies leave trails of fire |
| The Moon | Slowing wave | Your torch light shrinks |
| Strength | Leap and slam | Enemies are bigger and tougher |
| The Hanged Man | Suspends enemies | Enemy hits slow you |
| Wheel of Fortune | 3 spinning blades | Enemies get random speed bursts |

The Devil counts as an enemy, so every card applies to him too, in a milder form for The Star and Strength. Numbers are in the [README](README.md#what-the-dungeon-does).

## What it tests

- Does a refused card matter enough to change which card you keep?
- Is the random pick between the two refused cards tense, or just unfair?
- Can you feel each dungeon card while playing, without reading the panel?
- Are 3 skills enough against 3 stacked dungeon cards?
