# Tarot ARPG (game jam)

Top-down action roguelite where every skill is a tarot card. Four-person team, one-month jam.

Concept page: [docs/concepts.html](docs/concepts.html) (hosted copy: https://claude.ai/artifact/VmFJoEZPGspaU6s8KWMRVh)
Core loop proposal: [docs/core-loop.md](docs/core-loop.md), visual page [docs/core-loop.html](docs/core-loop.html) (hosted copy: https://claude.ai/artifact/WGbhwX27cpa8MWHyxLaBMT)

## Team workspace

Every deliverable has a card in [workspace/workspace.json](workspace/workspace.json) (format: [workspace/README.md](workspace/README.md)). See them all in the local viewer:

```
cd tools/workspace
npm install
npm run dev
```

Agent rules for every harness: [AGENTS.md](AGENTS.md). Agents also read [context/](context), [knowledge/](knowledge), [processes/](processes) and the skills in [.agents/skills/](.agents/skills).

## Current direction

- **Major Arcana only, for now.** Each Major card is a skill. Suits are parked.
- **3 skill slots** on Q/W/E, plus basic attack and dodge.
- **Rewards:** at the end of each level, pick 1 of 3 Major cards, like a roguelike bonus choice.
- **The card you pick shapes the next level** (its look, hazards and enemies). The player's choices craft the adventure.
- **Levels are procedurally generated but look natural:** organic shapes, no visible square or hex grid.
- **No meta-progression** for the jam.
- Undecided: a 3-card reading at the start of a run. Suits as modifiers (parked).

## Prototype goal

A full run: a few levels, then an end boss. When that works, the prototype is done.

## Scope targets

Jam version: 10 Majors, 6 enemy types, 2 bosses. Feature freeze on day 22.

## Open decisions

- Team vote on the variation
- Engine
- Art style

## Prototypes

Each prototype is a standalone game in its own folder under `prototypes/`, with its own `package.json`, dependencies, README and PLAYTEST notes. Nothing at the repo root is needed to run one.

| Folder | What it tries | Port |
| --- | --- | --- |
| [prototypes/01-topdown](prototypes/01-topdown) | Flat top-down roguelite, 6 Majors, pick 1 of 3, The World boss | 5173 |
| [prototypes/02-spread-25d](prototypes/02-spread-25d) | Core loop proposal (Reader, Past / Present / Future, trials), 3/4 view, dark and lit | 5174 |
| [prototypes/03-hd2d](prototypes/03-hd2d) | HD-2D look in three.js: pixel sprites in a lit 3D world, bloom, tilt-shift. 3 floors of The Falling Keep, The World boss, ending | 5175 |
| [prototypes/04-3d](prototypes/04-3d) | Full 3D in three.js, code-built models, dark crypt lit by torch and braziers. Start with 0 arcana, pick 1 of 3 after each floor, 4 floors, The Devil boss, ending | 5176 |

Run one:

```
cd prototypes/02-spread-25d
npm install
npm run dev
```

New prototype: make a new folder `prototypes/NN-name/` with its own `package.json`, and give it a free port in `vite.config.ts`.
