import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import pkg from './package.json' with { type: 'json' }

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Ayarlar → Hakkında'daki sürüm.
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  // Paketin büyük kısmı Firebase SDK'sı (sıkıştırılmış ~270 KB); tek sayfa için kabul edilebilir.
  build: { chunkSizeWarningLimit: 1000 },
  test: {
    include: ['src/**/*.test.ts', 'tools/**/*.test.ts'],
  },
})
