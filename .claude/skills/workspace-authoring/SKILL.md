---
name: workspace-authoring
description: Create or update team workspace cards in workspace/workspace.json, with report tabs, Markdown deliverables and editable .card.json galleries. Use whenever a deliverable the team should see is added or changes.
---

# Workspace authoring

Read `AGENTS.md`, [the card format](../../../workspace/README.md) and
[the workflow](../../../processes/workspace-authoring.md). Keep authored content
in English. Put related iterations in an existing card (a new tab in `steps`)
rather than creating several cards for one task. Do not reorganize unrelated cards.

## Registry

Every card in `workspace/workspace.json` has a stable `id`, a `category`
(`design`, `prototype`, `art`, `audio`, `research` or `tech`), a `folder`
**relative to the repo root**, a readable title, `created` and `updated` dates
and its `steps`. The file must validate against `workspace/workspace.schema.json`.
Bump `updated` after meaningful changes and keep `created`.

Point cards at files where they already live (`docs/`, `prototypes/NN-name/`).
Create `workspace/YYYY-MM-DD_slug/` only for a deliverable with no natural home.

Optional home card fields: `cover` (PNG, JPEG, WebP or GIF inside the card
folder, up to 8 MB), `phase` (up to 80 characters) and `progress`
(`{ "done": 3, "total": 8, "label": "M1" }`, with `total` > 0 and
0 <= `done` <= `total`). A value that breaks these rules is ignored.

## Editable cards

For a gallery or research page the team edits directly, use a `.card.json`
file (format in `workspace/README.md`) and register its step with
`viewer: "card"`. Keep stable entry IDs, relative local images in `media/` and
Markdown notes. Validate with `tools/workspace/src/shared/card-schema.mjs`
(`validateCard`) before saving. Reread the file before each edit. The viewer
renders it, so do not create a second HTML copy of the same data.

## HTML reports

Use `workspace/_shared/report.css` and `report.js` in every new HTML report,
with `data-mak-report="document"` on the root element. Use the shared tokens
and layout instead of a new visual theme. An intentionally independent design,
such as a game demo or the existing `docs/*.html` pages, keeps its own palette
with `data-mak-theme="custom"` on the root element. Do not invert or recolor media.

Every image must be clickable, preview at full size and offer a download
(`report.js` does this). Use relative paths, meaningful alt text and lazy
loading. Videos need native controls. Wide tables scroll inside the report.

## Check

Open every changed tab in the viewer (`tools/workspace`, `npm run dev`) at wide
and narrow widths (390 px). Check media, links and Markdown rendering. Report
what you actually checked and what remains.
