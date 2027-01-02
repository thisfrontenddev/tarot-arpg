# Add a prototype

1. Make a folder `prototypes/NN-name/`, with `NN` the next free number.
2. Give it its own `package.json`, `README.md`, `LOOP.md` and `PLAYTEST.md`. `LOOP.md` describes the run, how tarot is used, and what the prototype tests (copy the layout of an existing one).
3. Give it a free dev port in `vite.config.ts` (used so far: 5173 to 5178).
4. Add a row to the Prototypes table in the root `README.md`.
5. Save a gameplay screenshot as `docs/cover.png` in the prototype folder.
6. Add a card to `workspace/workspace.json`: category `prototype`, `folder` = the prototype folder, `"cover": "docs/cover.png"`, tabs for README, Gameplay loop (`LOOP.md`) and PLAYTEST. See [add a card](add-a-card.md).
