// Local API for the workspace viewer, run inside the Vite dev server.
//
// Replaces the part of mr-mak-workspace's desktop service (desktop/service/
// server.mjs, workspace.mjs, card-documents.mjs) that the Workspace window
// needs. Everything else in that service (chats, terminals, voice, mobile)
// is left out on purpose.
//
// Routes:
//   GET   /files/<path>                          any file in the repo (read-only)
//   GET   /api/workspace                         workspace/workspace.json
//   PATCH /api/workspace/entities/:id            { status?, category?, pinned? }
//   POST  /api/workspace/cards                   { title, template } -> new editable card
//   GET   /api/workspace/cards/:id/:step         editable card + revision
//   PUT   /api/workspace/cards/:id/:step         { document, revision }
//   POST  /api/workspace/cards/:id/:step/images  raw image bytes -> { image }
//
// Writes only touch workspace/workspace.json and .card.json files (plus their
// media/ images). Git is the backup: review and commit what changed.

import { createHash, randomUUID } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdir, readFile, realpath, rename, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { CARD_FORMAT, CARD_MAX_BYTES, CARD_VERSION, cardTemplates, localCardPath, validateCard } from '../src/shared/card-schema.mjs'

const STATUSES = ['active', 'done', 'archived']
const CATEGORIES = ['design', 'prototype', 'art', 'audio', 'research', 'tech']
const MAX_IMAGE_BYTES = 16 * 1024 * 1024
const BLOCKED = new Set(['.git', 'node_modules', '.env'])
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.md': 'text/markdown; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.gif': 'image/gif', '.webp': 'image/webp', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg',
  '.wav': 'audio/wav', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.pdf': 'application/pdf',
}

const hash = source => createHash('sha256').update(source).digest('hex')
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }) }
const sourceOf = value => JSON.stringify(value, null, 2) + '\n'

export function workspaceApi(repo) {
  const registryFile = path.join(repo, 'workspace', 'workspace.json')
  let queue = Promise.resolve()
  // One write at a time, so two quick clicks never interleave on workspace.json.
  const serial = operation => { const run = queue.catch(() => {}).then(operation); queue = run.catch(() => {}); return run }

  // Resolve a repo-relative path and refuse anything outside the repo or in a blocked folder.
  async function inRepo(relative) {
    const parts = relative.split('/').filter(Boolean)
    if (parts.some(part => part === '..' || BLOCKED.has(part) || part.startsWith('.env'))) fail('Not found.', 404)
    const root = await realpath(repo)
    let file
    try { file = await realpath(path.join(root, ...parts)) } catch { fail('Not found.', 404) }
    if (file !== root && !file.startsWith(root + path.sep)) fail('Not found.', 404)
    return file
  }

  async function readRegistry() {
    const source = await readFile(registryFile, 'utf8')
    return { source, registry: JSON.parse(source) }
  }

  async function saveFile(file, text) {
    const temp = `${file}.${randomUUID().slice(0, 8)}.tmp`
    await writeFile(temp, text)
    await rename(temp, file)
  }

  function changeRegistry(update) {
    return serial(async () => {
      const { registry } = await readRegistry()
      const result = update(registry)
      await saveFile(registryFile, sourceOf(registry))
      return result
    })
  }

  async function resolveCard(id, step) {
    const { registry } = await readRegistry()
    const entity = registry.entities.find(item => item.id === id)
    const selected = entity?.steps?.[step]
    if (!entity || selected?.viewer !== 'card' || !localCardPath(entity.folder) || !localCardPath(selected.path) || !selected.path.endsWith('.card.json')) fail('This tab is not an editable card.', 404)
    const file = await inRepo(`${entity.folder}/${selected.path}`)
    const info = await stat(file)
    if (!info.isFile() || info.size > CARD_MAX_BYTES) fail('Choose an editable card of up to 1 MB.')
    return { entity, file }
  }

  async function readCard(id, step) {
    const { file } = await resolveCard(id, step)
    const source = await readFile(file, 'utf8')
    let document
    try { document = JSON.parse(source) } catch { fail('This card contains invalid JSON.') }
    return { document: validateCard(document), revision: hash(source) }
  }

  function saveCard(id, step, body) {
    const { document, revision } = body ?? {}
    if (typeof revision !== 'string') fail('Reopen the card to get its current revision.')
    const replacement = sourceOf(validateCard(document))
    if (Buffer.byteLength(replacement) > CARD_MAX_BYTES) fail('Keep this card under 1 MB.')
    return serial(async () => {
      const { entity, file } = await resolveCard(id, step)
      if (hash(await readFile(file, 'utf8')) !== revision) fail('This card changed on disk. Your draft is kept. Review the latest version before saving.', 409)
      await saveFile(file, replacement)
      const { registry } = await readRegistry()
      const listed = registry.entities.find(item => item.id === entity.id)
      if (listed) {
        listed.updated = today()
        if (listed.steps.length === 1) {
          listed.title = document.title
          listed.description = (document.summary || '').replace(/\s+/g, ' ').slice(0, 240)
        }
        await saveFile(registryFile, sourceOf(registry))
      }
      return { document: JSON.parse(replacement), revision: hash(replacement) }
    })
  }

  function createCard(body) {
    const { title, template } = body ?? {}
    if (typeof title !== 'string' || !title.trim() || title.length > 200 || !cardTemplates.includes(template)) fail('Enter a title and choose Gallery or Research.')
    return serial(async () => {
      const document = { format: CARD_FORMAT, version: CARD_VERSION, template, title: title.trim(), summary: '', items: [] }
      const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || template
      const id = `${slug}-${randomUUID().slice(0, 6)}`
      const folder = `workspace/${today()}_${slug}`
      await mkdir(path.join(repo, folder), { recursive: true })
      await writeFile(path.join(repo, folder, 'content.card.json'), sourceOf(document), { flag: 'wx' })
      const entity = {
        id, title: document.title, description: '', type: 'standalone', category: template === 'gallery' ? 'art' : 'research',
        created: today(), updated: today(), folder,
        steps: [{ name: template === 'gallery' ? 'Gallery' : 'Research', path: 'content.card.json', viewer: 'card' }],
        defaultStep: 0, status: 'active',
      }
      const { registry } = await readRegistry()
      registry.entities.push(entity)
      await saveFile(registryFile, sourceOf(registry))
      return { entity, document, revision: hash(sourceOf(document)) }
    })
  }

  async function addImage(id, step, request, name) {
    const { file } = await resolveCard(id, step)
    const chunks = []
    let length = 0
    for await (const chunk of request) {
      length += chunk.length
      if (length > MAX_IMAGE_BYTES) fail('Choose an image of up to 16 MB.', 413)
      chunks.push(chunk)
    }
    const bytes = Buffer.concat(chunks)
    const extension = bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ? 'png'
      : bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 ? 'jpg'
        : /^GIF8[79]a$/.test(bytes.subarray(0, 6).toString('ascii')) ? 'gif'
          : bytes.subarray(0, 4).toString('ascii') === 'RIFF' && bytes.subarray(8, 12).toString('ascii') === 'WEBP' ? 'webp' : null
    if (!extension) fail('Choose a PNG, JPEG, WebP or GIF image.')
    const media = path.join(path.dirname(file), 'media')
    await mkdir(media, { recursive: true })
    const stem = path.basename(String(name || 'image')).replace(/\.[^.]*$/, '').replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 60) || 'image'
    const filename = `${stem}-${randomUUID().slice(0, 8)}.${extension}`
    await writeFile(path.join(media, filename), bytes, { flag: 'wx' })
    return { image: `media/${filename}` }
  }

  function patchEntity(id, body) {
    const patch = {}
    if (body?.status !== undefined) { if (!STATUSES.includes(body.status)) fail('Choose Active, Done or Archived.'); patch.status = body.status }
    if (body?.category !== undefined) { if (!CATEGORIES.includes(body.category)) fail(`Category must be one of: ${CATEGORIES.join(', ')}.`); patch.category = body.category }
    if (body?.pinned !== undefined) { if (typeof body.pinned !== 'boolean') fail('Pinned must be true or false.'); patch.pinned = body.pinned }
    if (!Object.keys(patch).length) fail('Nothing to change.')
    return changeRegistry(registry => {
      const entity = registry.entities.find(item => item.id === id)
      if (!entity) fail('Card not found.', 404)
      Object.assign(entity, patch)
      if (!patch.pinned && entity.pinned === false) delete entity.pinned
      return { entity }
    })
  }

  async function jsonBody(request) {
    let text = ''
    for await (const chunk of request) { text += chunk; if (text.length > 2 * 1024 * 1024) fail('Request too large.', 413) }
    if (!text) return {}
    try { return JSON.parse(text) } catch { fail('Send JSON.') }
  }

  async function serveFile(relative, response) {
    const file = await inRepo(decodeURIComponent(relative))
    const info = await stat(file)
    if (!info.isFile()) fail('Not found.', 404)
    response.writeHead(200, {
      'Content-Type': TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream',
      'Content-Length': info.size,
      'Cache-Control': 'no-store',
    })
    createReadStream(file).pipe(response)
  }

  return {
    name: 'workspace-api',
    configureServer(server) {
      server.middlewares.use(async (request, response, next) => {
        const url = new URL(request.url ?? '/', 'http://localhost')
        const send = (status, value) => { response.writeHead(status, { 'Content-Type': 'application/json' }); response.end(JSON.stringify(value)) }
        try {
          if (request.method === 'GET' && url.pathname.startsWith('/files/')) return await serveFile(url.pathname.slice('/files/'.length), response)
          if (!url.pathname.startsWith('/api/workspace')) return next()
          const method = request.method
          if (method === 'GET' && url.pathname === '/api/workspace') return send(200, (await readRegistry()).registry)
          if (method === 'POST' && url.pathname === '/api/workspace/cards') return send(201, await createCard(await jsonBody(request)))
          const entity = /^\/api\/workspace\/entities\/([^/]+)$/.exec(url.pathname)
          if (method === 'PATCH' && entity) return send(200, await patchEntity(decodeURIComponent(entity[1]), await jsonBody(request)))
          const card = /^\/api\/workspace\/cards\/([^/]+)\/(\d+)$/.exec(url.pathname)
          if (method === 'GET' && card) return send(200, await readCard(decodeURIComponent(card[1]), Number(card[2])))
          if (method === 'PUT' && card) return send(200, await saveCard(decodeURIComponent(card[1]), Number(card[2]), await jsonBody(request)))
          const image = /^\/api\/workspace\/cards\/([^/]+)\/(\d+)\/images$/.exec(url.pathname)
          if (method === 'POST' && image) return send(200, await addImage(decodeURIComponent(image[1]), Number(image[2]), request, url.searchParams.get('name')))
          send(404, { error: 'Unknown route.' })
        } catch (error) {
          if (!response.headersSent) send(error.status ?? 500, { error: error.message })
        }
      })
    },
  }
}
