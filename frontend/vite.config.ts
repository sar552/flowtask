import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'
import path from 'node:path'

// `yarn dev` serves the app on :8080 and forwards server calls to the bench web server.
const bench = 'http://127.0.0.1:8000'

export default defineConfig({
  plugins: [vue(), tailwindcss()],
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
  build: {
    outDir: '../flowtask/public/frontend',
    emptyOutDir: true,
    target: 'es2022',
    chunkSizeWarningLimit: 600,
  },
  server: {
    port: 8080,
    proxy: {
      '^/(api|assets|files|private|login|socket.io)': { target: bench, ws: true, changeOrigin: false },
    },
  },
  // main.css is let through (as raw text) so the contrast test reads the real tokens.
  // e2e/ holds the Playwright browser tests (yarn e2e), not unit tests
  test: { environment: 'jsdom', globals: false, css: { include: [/styles\/main\.css/] }, exclude: ['**/node_modules/**', 'e2e/**'] },
})
