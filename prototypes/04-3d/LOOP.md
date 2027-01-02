# Gameplay loop: 04 Arcana Crypt

The loop this prototype tests. One option, not the game's decided loop.

## The run

1. Start with no cards.
2. Floors 1 to 4 (The Ossuary, The Drowned Halls, The Bone Chapel, The Deep Vault): procedural crypt. Kill every enemy to wake the altar.
3. At the altar, pick 1 of 3 cards you don't own. It fills the next slot and heals 2 hearts.
4. Floor 5, The Chamber Below: The Devil, with a second phase at half health.
5. The Reading: your 4 cards, in draw order, read as Root, Path, Trial and Crown.

Light matters: standing in the dark doubles the damage you take. Your torch lights braziers.

## How tarot is used

| Role | How |
| --- | --- |
| Skills | Each Major is a skill on Q / E / R / F, one per floor cleared. |
| Reward | The altar's 1-of-3 pick is the floor reward. |
| Ending | The reading of your 4 cards in four positions. |
| Boss | The Devil. |

Cards do not change the level here: floors are fixed crypt themes.

Cards: The Tower, The Star, Death, The Sun, The Moon, Strength, The Hanged Man, Wheel of Fortune (skills in the [README](README.md#cards)).

## What it tests

- Does full 3D with code-built low-poly models read well at game zoom?
- Does building up from zero cards feel like growing power?
