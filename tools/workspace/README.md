# Workspace viewer

A local web page that shows the team's cards from [workspace/workspace.json](../../workspace/workspace.json). Standalone: its own `package.json`, nothing at the repo root needed.

```
cd tools/workspace
npm install
npm run dev
```

Opens http://localhost:3009.

## What you can do

- See every card, pinned first, then newest. Cards not updated for 7 days hide unless pinned (**Show archive** brings them back).
- Open a card: its tabs show HTML pages, Markdown, images or editable galleries.
- Click a card's status dot: change status, category, or pin it. This writes `workspace/workspace.json`.
- **+ New card**: makes a Gallery or Research card in `workspace/YYYY-MM-DD_slug/`.
- Edit a gallery or research card: entries, notes, images (copied into the card's `media/` folder), drag to reorder.
- Search with `/`, hide the sidebar with `[`, switch theme in **Settings**.

Every change is a normal file change. Review it with `git diff` and commit it like code.

## How it works

- `src/` is the React app.
- `server/workspace-api.mjs` is a Vite plugin. It serves repo files under `/files/` (read-only; `.git`, `node_modules` and `.env*` are blocked) and a small API under `/api/workspace` for the edits above.
- Only runs on your machine (`localhost`). There is no build or hosted version.

## Origin

Adapted from [mr-mak-workspace](https://github.com/witnesstodark/mr-mak-workspace) (MIT, see [LICENSE-mr-mak](LICENSE-mr-mak)): its Workspace window only. Left out: chats and terminals, desktop app (Tauri), mobile access, voice, the 3D model comparison view and Markdown editing. `server/workspace-api.mjs` replaces the desktop service. `src/lib/client.ts` replaces its desktop client. `src/shared/*.mjs` are copied from its `desktop/service/`.
