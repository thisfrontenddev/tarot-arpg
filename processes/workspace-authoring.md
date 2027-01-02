# Authoring a workspace card

1. Read `workspace/workspace.json` and reuse the relevant card.
2. Point `folder` at where the files already are. Create `workspace/YYYY-MM-DD_slug/` only for a new deliverable with no natural home.
3. Write in English. Use stable tab names and relative paths.
4. Editable gallery or research: a `.card.json` file with `viewer: "card"` (format in `workspace/README.md`).
5. New HTML report: start from the template below. Markdown needs no wrapper.
6. Make every image clickable and downloadable. Videos need native controls.
7. Bump `updated`. Keep `created`.
8. Open every changed tab in the viewer at wide and narrow widths.

New HTML reports in `workspace/YYYY-MM-DD_slug/` can begin with:

```html
<!doctype html>
<html lang="en" data-mak-report="document">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Report title</title>
  <link rel="stylesheet" href="../_shared/report.css">
  <link rel="stylesheet" href="../_shared/examples.css">
  <script defer src="../_shared/report.js"></script>
</head>
<body><main class="container"><h1>Report title</h1></main></body>
</html>
```

From `docs/`, the paths are `../workspace/_shared/…`. Adjust for deeper folders.
