import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from 'tailwindcss'
import autoprefixer from 'autoprefixer'
import { resolve } from 'path'
import { fileURLToPath } from 'url'

const __dirname = fileURLToPath(new URL('.', import.meta.url))

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
    },
  },
  css: {
    postcss: {
      plugins: [tailwindcss(), autoprefixer()],
    },
  },
  server: {
    port: 5173,
    // Sprint 45A: proxy API + SSE + health to the CCM server on :3456 so the
    // FE can use relative URLs (same approach as production single-port).
    // Eliminates CORS preflight overhead in dev + matches prod behaviour.
    proxy: {
      '/api': {
        target: process.env.VITE_CCM_API_BASE || 'http://127.0.0.1:3456',
        changeOrigin: true,
      },
      '/health': {
        target: process.env.VITE_CCM_API_BASE || 'http://127.0.0.1:3456',
        changeOrigin: true,
      },
      '/sse': {
        target: process.env.VITE_CCM_API_BASE || 'http://127.0.0.1:3456',
        changeOrigin: true,
      },
    },
  },
})
