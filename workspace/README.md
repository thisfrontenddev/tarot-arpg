# Workspace

The team's board of work in progress. Every deliverable the team wants to see (design pages, prototypes, art studies, research) gets a **card** in [workspace.json](workspace.json).

Format adapted from [mr-mak-workspace](https://github.com/witnesstodark/mr-mak-workspace) (MIT). We keep its registry and drop its chat harness.

## Cards

A card is one project or task. Fields (full list in [workspace.schema.json](workspace.schema.json)):

| Field | Meaning |
| --- | --- |
| `id` | Stable kebab-case id. Never rename it. |
| `title`, `description` | What the home card shows. |
| `category` | `design`, `prototype`, `art`, `audio`, `research` or `tech`. |
| `status` | `active`, `done` or `archived`. |
| `pinned` | Keeps the card on top and never hides it. |
| `created`, `updated` | Dates as `YYYY-MM-DD`. Bump `updated` when the content changes meaningfully. |
| `folder` | Where the card's files are, **relative to the repo root**. |
| `steps` | The card's tabs. Each points to a file in `folder`: `.html`, `.md`, an image, or a `.card.json`. |
| `phase`, `progress`, `cover` | Optional: a chip ("Proposal"), a bar (`{ "done": 3, "total": 8 }`), a home image. |

Cards not updated for 7 days drop off the home grid unless pinned.

## Where files live

Cards point at files where they already are: `docs/`, `prototypes/NN-name/`. Nothing moves into this folder just to get a card. A new deliverable with no natural home goes in `workspace/YYYY-MM-DD_slug/`.

Difference from mr-mak: there, `folder` is relative to `workspace/`. Here it is relative to the repo root.

## See it

```
cd tools/workspace
npm install
npm run dev
```

Opens http://localhost:3009. Details in [tools/workspace/README.md](../tools/workspace/README.md).

## Editable cards (`.card.json`)

A gallery or research page the team edits from the viewer (**+ New card**, then **Edit**). Register the tab with `"viewer": "card"`:

```json
{ "name": "References", "path": "content.card.json", "viewer": "card" }
```

The file:

```json
{
  "format": "mrmak-card",
  "version": 1,
  "template": "gallery",
  "title": "Crypt references",
  "summary": "Markdown intro.",
  "items": [
    {
      "id": "torch-light",
      "title": "Torch light",
      "body": "Markdown notes.",
      "image": "media/torch.webp",
      "alt": "A corridor lit by one torch",
      "prompt": "Optional saved prompt",
      "url": "https://example.com/source",
      "linkLabel": "Source",
      "status": "idea"
    }
  ]
}
```

- `template`: `gallery` or `research`.
- `status`: `idea`, `in-progress`, `review` or `done`.
- `id`: stable, letters, numbers, `-` and `_`.
- Images live in the card's `media/` folder.
- Rules: [card-schema.mjs](../tools/workspace/src/shared/card-schema.mjs).

## Shared report style

New HTML reports link [_shared/report.css](_shared/report.css) and [_shared/report.js](_shared/report.js) (dark/light themes, image zoom and download). Template in [processes/workspace-authoring.md](../processes/workspace-authoring.md).
