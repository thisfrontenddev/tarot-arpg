# Tarot ARPG: agent rules

Game jam repo for a tarot-themed action game. Four people, one month, each using their own AI harness. The core concept and gameplay loop are not decided yet. These rules apply to every agent.

## Jam rules come first

Before any work, read `context/jam-rules.md`. If a request would break one of those rules, stop: do not start the work. Tell the user which rule it breaks and why, and wait for their answer. If you are not sure whether it breaks a rule, ask first.

When you use an AI tool, add it to `AI-TOOLS.md`. When you add third-party work (assets, fonts, libraries, code), add it to `CREDITS.md`.

## Read first

- `context/jam-rules.md`: the jam's rules. Required.
- `context/goals.md`: jam goals, scope and open decisions.
- `context/preferences.md`: how the team works.
- `knowledge/`: decisions already made. Don't re-propose a settled decision without saying why.
- `workspace/ideas/ideas.card.json`: ideas the team wants to test. Add new game ideas there, with status `idea`.
- `processes/`: step-by-step workflows (add a prototype, add a card). Follow them.
- `.agents/skills/`: project skills (Claude Code copies in `.claude/skills/`).

## Working rules

- Stored content in English.
- Each prototype is standalone in `prototypes/NN-name/`. Never add a root-level dependency a prototype needs to run.
- Each prototype's gameplay loop lives in its `LOOP.md`. Don't present one prototype's loop (for example "cards are skills") as the game's concept.
- Every deliverable the team should see gets a card in `workspace/workspace.json`. Use the `workspace-authoring` skill. Bump the card's `updated` date after meaningful changes.
- After playtesting a prototype, add notes to its `PLAYTEST.md`, newest first.
- A decision the team settles goes in `knowledge/` (one file per topic: what, why, date).
- Edit skills in `.agents/skills/`, then run `node tools/sync-skills.mjs`.
- Keep secrets, `.env` files, logins and personal data out of Git.
- Don't stop or restart another person's running dev server or agent session.

## Repository map

| Path | What |
| --- | --- |
| `docs/` | Early concept brainstorm (not decided) |
| `prototypes/` | One standalone game per folder, each with README, LOOP and PLAYTEST |
| `workspace/` | Card registry (`workspace.json`) and shared report style |
| `tools/workspace/` | Local viewer for the cards (`npm run dev`, port 3009) |
| `context/`, `knowledge/`, `processes/` | Jam rules and goals, decisions, workflows |
| `CREDITS.md`, `AI-TOOLS.md` | Third-party work and AI tools used, for the submission |
| `.agents/skills/` | Project skills |
