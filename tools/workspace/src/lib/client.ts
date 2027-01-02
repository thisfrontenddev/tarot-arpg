// Replaces mr-mak-workspace's src/desktop/client.ts (chat sessions, terminals,
// websocket, auth token). The viewer only needs to call the local API that the
// Vite dev server provides (server/workspace-api.mjs).

/** The local dev server can write workspace.json and cards, so editing is always on. */
export const canEdit = true

/** Repo files are served under /files/. Kept as a function so call sites stay as in upstream. */
export const contentUrl = (relative: string) => relative

/** Shape used by the Markdown and report viewers for a previewed file. */
export interface Preview { path: string; name: string; size: number; kind: 'document' | 'image' | 'video' | 'audio' | 'text' | 'unsupported'; url?: string; text?: string; revision?: string; reason?: string }

export async function api<T>(path: string, data?: unknown, method?: string): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method: method || (data === undefined ? 'GET' : 'POST'),
    headers: data === undefined ? {} : { 'Content-Type': 'application/json' },
    body: data === undefined ? undefined : JSON.stringify(data),
  })
  const value = await response.json()
  if (!response.ok) throw new Error(value.error || `Request failed (${response.status})`)
  return value as T
}

export async function uploadCardImage(entityId: string, step: number, file: File): Promise<{ image: string }> {
  const response = await fetch(`/api/workspace/cards/${encodeURIComponent(entityId)}/${step}/images?name=${encodeURIComponent(file.name)}`, {
    method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file,
  })
  const value = await response.json()
  if (!response.ok) throw new Error(value.error || 'The image could not be added.')
  return value
}
