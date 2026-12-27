import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    // Keep the browser's Host header: Django's CSRF check compares it with the origin.
    proxy: { '/api': { target: 'http://127.0.0.1:8000', changeOrigin: false } },
  },
  // The server's security policy only allows files, so nothing is embedded in the CSS.
  build: { assetsInlineLimit: 0 },
  test: { environment: 'jsdom', globals: true, setupFiles: './src/test/setup.ts' },
})
