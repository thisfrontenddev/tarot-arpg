# Project skills

Shared instructions for any agent working in this repo. `.agents/skills/` is the source. `.claude/skills/` holds identical copies for Claude Code.

After editing a skill here, run:

```
node tools/sync-skills.mjs
```

`node tools/sync-skills.mjs --check` fails if the two copies differ.

| Skill | Use it for |
| --- | --- |
| workspace-authoring | Add or update a card in `workspace/workspace.json` |
| plan | Turn a broad request into a short plan with deliverables and checks |
| feature-handoff | Hand a feature to another person or agent, or pick one up |
| gameplay-visual-review | Prove a visual change in the actual game with fair before/after captures |
| game-level-design | Level layouts, encounters, routes, then applying the chosen plan |
| game-ui-workflow | HUD and menus from mockup to live data and input |
| game-vfx-workflow | Effects: layers, timing, lifecycle, cleanup |
| game-audio-workflow | Sound events, takes, mixing limits |

All skills except `workspace-authoring` are copied unchanged from [mr-mak-workspace](https://github.com/witnesstodark/mr-mak-workspace) (MIT, see `tools/workspace/LICENSE-mr-mak`). `workspace-authoring` is adapted to this repo.
