// Jam categories. Keep in sync with workspace/workspace.schema.json and
// server/workspace-api.mjs.
export const CATEGORY_ICONS: Record<string, string> = {
  'design': '\u{1F4DC}',
  'prototype': '\u{1F3AE}',
  'art': '\u{1F3A8}',
  'audio': '\u{1F3B5}',
  'research': '\u{1F50D}',
  'tech': '\u{1F6E0}\u{FE0F}',
}

export function categoryIcon(category: string): string {
  return CATEGORY_ICONS[category] ?? '\u{1F4C1}'
}
