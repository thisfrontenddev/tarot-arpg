import { defineConfig } from 'vite';

export default defineConfig({
  // Relative asset paths: itch.io serves the game from a subfolder.
  base: './',
  server: { port: 5177 },
  build: { chunkSizeWarningLimit: 2000 },
});
