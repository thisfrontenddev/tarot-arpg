# Add or update a card

Quick way: run the viewer (`tools/workspace`, `npm run dev`). The status dot changes status, category and pin. **+ New card** makes an editable gallery or research card.

By hand, or for cards that point at existing files:

1. Open `workspace/workspace.json`. Reuse an existing card if the work belongs to it: add a tab to its `steps` instead of a new card.
2. New card: pick a stable kebab-case `id`, a `category`, and set `created` and `updated` to today.
3. Set `folder` to where the files already are, relative to the repo root. Only create `workspace/YYYY-MM-DD_slug/` if the files have no natural home.
4. Each tab in `steps` points to a file in that folder.
5. After a meaningful change to a card's content, set its `updated` to today.
6. Check the JSON validates against `workspace/workspace.schema.json` (most editors do this automatically through the `$schema` line).
