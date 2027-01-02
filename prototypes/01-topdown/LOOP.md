# Gameplay loop: 01 Top-down

The loop this prototype tests. It is one option, not the game's decided loop.

## The run

1. Pick 1 of 3 Major cards. The first level uses that card's theme.
2. Levels 1 to 3: generated caves. Reach the exit. Clearing every enemy is optional and heals.
3. At each exit, pick 1 of 3 new cards. The choice screen shows each card's skill and the level it leads to.
4. Level 4: The World, a boss with 3 patterns and a second phase at half health.
5. Death or victory: a results screen with the cards taken, then restart.

## How tarot is used

| Role | How |
| --- | --- |
| Skills | Each Major is a skill on Q / E / R. Three slots; a fourth card replaces one. |
| Level theme | The card you pick sets the next level's look, hazards and enemy mix. |
| Boss | The World. |

Cards: The Tower, The Star, The Moon, Death, The Chariot, The Hanged Man (skills and themes in `src/data/cards.ts`).

## What it tests

- Is "the card you pick is where you go next" a readable, fun choice?
- Do cards-as-skills carry the combat on their own?

Source: built from [PROMPT.md](PROMPT.md).
