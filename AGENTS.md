# Tarot ARPG: agent rules

Game jam repo: a top-down action roguelite where every skill is a tarot card. Four people, one month, each using their own AI harness. These rules apply to every agent.

## Read first

- `context/goals.md`: jam goals, scope and open decisions.
- `context/preferences.md`: how the team works.
- `knowledge/`: decisions already made. Don't re-propose a settled decision without saying why.
- `processes/`: step-by-step workflows (add a prototype, add a card). Follow them.
- `.agents/skills/`: project skills (Claude Code copies in `.claude/skills/`).

## Working rules

- Stored content in English.
- Each prototype is standalone in `prototypes/NN-name/`. Never add a root-level dependency a prototype needs to run.
- Every deliverable the team should see gets a card in `workspace/workspace.json`. Use the `workspace-authoring` skill. Bump the card's `updated` date after meaningful changes.
- After playtesting a prototype, add notes to its `PLAYTEST.md`, newest first.
- A decision the team settles goes in `knowledge/` (one file per topic: what, why, date).
- Edit skills in `.agents/skills/`, then run `node tools/sync-skills.mjs`.
- Keep secrets, `.env` files, logins and personal data out of Git.
- Don't stop or restart another person's running dev server or agent session.

## Repository map

| Path | What |
| --- | --- |
| `docs/` | Concept and core loop pages |
| `prototypes/` | One standalone game per folder |
| `workspace/` | Card registry (`workspace.json`) and shared report style |
| `tools/workspace/` | Local viewer for the cards (`npm run dev`, port 3009) |
| `context/`, `knowledge/`, `processes/` | Goals, decisions, workflows |
| `.agents/skills/` | Project skills |
