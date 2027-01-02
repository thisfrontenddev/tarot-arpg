# Gameplay loop: 02 The Spread

The loop this prototype tests. It implements the [core loop proposal](docs/core-loop.md) ([visual page](docs/core-loop.html)). One option, not the game's decided loop.

## The run

1. Title screen: turn the five fun switches on or off (keys 1 to 5).
2. The Reading: the Fool sits at the Reader's table. Pick 1 of 3 cards for **Past**.
3. The card opens its domain: a level with its own trial. Reach the end.
4. Back at the table: pick **Present**, then its domain. Then **Future**.
5. The Reader reveals The World, reversed: the boss.
6. The ending: the Reader reads your three cards. The journal keeps readings and pairs found.

## How tarot is used

| Role | How |
| --- | --- |
| Skills | Each Major is a skill on Q / E / R. Picking a card you hold upgrades it. |
| Domains and trials | Each card opens a domain with its own trial (below). |
| Spread positions | The three picks fill Past, Present and Future. |
| Orientation | Reversed: stronger skill, harder trial. |
| Card pairs | Two linked cards cast within 2 s give a combo skill. |
| Ending | The reading of your three cards is the ending text. |
| Characters | You are the Fool. The Reader narrates. The World is the boss. |

| Card | Trial |
| --- | --- |
| The Tower | The level collapses behind you. |
| The Moon | Darkness. Light lanterns to open the exit. |
| Death | Enemies rise again unless executed. |
| The Star | Catch falling stars. |
| The Chariot | A champion chases you. |
| The Hanged Man | Seals can only be hit while you stand still. |

Reversed cards, pairs, upgrades and the Reader's story can each be turned off with the fun switches.

Pairs: Meteor Shower (Tower → Star), Silent Reaping (Moon → Death), Thunder Charge (Chariot → Tower), Frozen Constellation (Hanged Man → Star).

## What it tests

The five kinds of fun from the proposal, as switches: mastery, discovery, story, power fantasy, push your luck.
