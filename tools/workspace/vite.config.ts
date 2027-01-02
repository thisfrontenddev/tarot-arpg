import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'node:path'
import { workspaceApi } from './server/workspace-api.mjs'

// The repo root: this tool lives in tools/workspace/.
const repo = path.resolve(import.meta.dirname, '../..')

export default defineConfig({
  plugins: [react(), workspaceApi(repo)],
  server: {
    port: 3009,
    open: true,
    // The shared report CSS is imported from workspace/_shared.
    fs: { allow: [repo] },
  },
})
