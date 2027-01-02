# Tarot ARPG (game jam)

A tarot-themed action game. Four-person team, one-month jam.

**The core concept and gameplay loop are still open.** Each prototype tries its own loop, documented in its `LOOP.md`. Tarot doesn't have to mean "cards are skills": other uses are on the table.

Early brainstorm (five variations, not decided): [docs/concepts.html](docs/concepts.html) (hosted copy: https://claude.ai/artifact/VmFJoEZPGspaU6s8KWMRVh)

## Team workspace

Every deliverable has a card in [workspace/workspace.json](workspace/workspace.json) (format: [workspace/README.md](workspace/README.md)). See them all in the local viewer:

```
cd tools/workspace
npm install
npm run dev
```

Agent rules for every harness: [AGENTS.md](AGENTS.md). Agents also read [context/](context), [knowledge/](knowledge), [processes/](processes) and the skills in [.agents/skills/](.agents/skills).

## Prototype goal

A full run: a few levels, then an end boss. When that works, the prototype is done.

## Fixed so far

- Feature freeze on day 22.

## Open decisions

- Core concept and gameplay loop
- What tarot does in the game (skills, levels, rewards, story, something else)
- Scope targets (content counts depend on the concept)
- Meta-progression (the brainstorm said none for the jam)
- Engine
- Art style

## Prototypes

Each prototype is a standalone game in its own folder under `prototypes/`, with its own `package.json`, dependencies, README, LOOP (its gameplay loop) and PLAYTEST notes. Nothing at the repo root is needed to run one.

| Folder | What it tries | Loop | Port |
| --- | --- | --- | --- |
| [prototypes/01-topdown](prototypes/01-topdown) | Flat top-down roguelite, 6 Majors, pick 1 of 3, The World boss | [LOOP.md](prototypes/01-topdown/LOOP.md) | 5173 |
| [prototypes/02-spread-25d](prototypes/02-spread-25d) | Core loop proposal (Reader, Past / Present / Future, trials), 3/4 view, dark and lit | [LOOP.md](prototypes/02-spread-25d/LOOP.md) | 5174 |
| [prototypes/03-hd2d](prototypes/03-hd2d) | HD-2D look in three.js: pixel sprites in a lit 3D world, bloom, tilt-shift. 3 floors of The Falling Keep, The World boss, ending | [LOOP.md](prototypes/03-hd2d/LOOP.md) | 5175 |
| [prototypes/04-3d](prototypes/04-3d) | Full 3D in three.js, code-built models, dark crypt lit by torch and braziers. Start with 0 arcana, pick 1 of 3 after each floor, 4 floors, The Devil boss, ending | [LOOP.md](prototypes/04-3d/LOOP.md) | 5176 |
| [prototypes/05-rejected-cards](prototypes/05-rejected-cards) | Prototype 04 plus "rejected cards shape the dungeon": keep 1 of 3, the dungeon takes 1 you refused and uses it on every later floor. 3 deals, 4 floors, The Devil boss, ending | [LOOP.md](prototypes/05-rejected-cards/LOOP.md) | 5177 |
| [prototypes/06-survivors](prototypes/06-survivors) | Prototype 05's cards in a survivors-style run: one arena, automatic attacks, a card at each level-up. The dungeon takes a card every second level-up, elites give them back, The Devil at 5:00 | [LOOP.md](prototypes/06-survivors/LOOP.md) | 5178 |
| [prototypes/07-extraction](prototypes/07-extraction) | Prototype 05's cards in an extraction run: bring up to 3 owned cards into a large crypt, find more, hold an exit for 8 seconds to keep them. Die and the dungeon has them next run. The Devil is optional | [LOOP.md](prototypes/07-extraction/LOOP.md) | 5179 |

Run one:

```
cd prototypes/02-spread-25d
npm install
npm run dev
```

New prototype: follow [processes/add-a-prototype.md](processes/add-a-prototype.md).
