import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // GitHub Pages（https://so03.github.io/boki3/）のサブパスで配信する。dev/preview も /boki3/ で開く
  base: '/boki3/',
})
