// Copy .agents/skills (the source) to .claude/skills so Claude Code gets
// identical skills. No symlinks, so it works on Windows without admin rights.
// Never deletes skills that exist only in .claude/skills.
// Adapted from mr-mak-workspace scripts/sync-skills.mjs (MIT).
//
//   node tools/sync-skills.mjs          copy changed files
//   node tools/sync-skills.mjs --check  exit 1 if the copies differ
import { copyFile, mkdir, readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const source = path.join(root, '.agents/skills')
const destination = path.join(root, '.claude/skills')
const check = process.argv.includes('--check')
let files = 0
const differences = []

async function visit(relative = '') {
  for (const entry of await readdir(path.join(source, relative), { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') continue
    const name = path.join(relative, entry.name)
    if (entry.isDirectory()) { await visit(name); continue }
    if (!entry.isFile()) continue
    const from = path.join(source, name), to = path.join(destination, name)
    const a = await readFile(from), b = await readFile(to).catch(() => null)
    if (!b || !a.equals(b)) {
      if (check) differences.push(name)
      else { await mkdir(path.dirname(to), { recursive: true }); await copyFile(from, to) }
    }
    files++
  }
}

await visit()
if (differences.length) {
  console.error(`.claude/skills differs in ${differences.length} files:\n  ${differences.join('\n  ')}\nRun: node tools/sync-skills.mjs`)
  process.exitCode = 1
} else console.log(`${files} skill files ${check ? 'identical' : 'synchronized'} in .claude/skills.`)
