import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ command }) => ({
  plugins: [react()],
  // GitHub Pages（https://so03.github.io/boki3/）で配信するため、本番ビルドだけサブパスにする
  base: command === 'build' ? '/boki3/' : '/',
}))
