import { defineConfig } from 'vite'

export default defineConfig({
  root: 'web',
  envDir: '..',
  server: {
    fs: { allow: ['web', 'node_modules'] },
    proxy: { '/api': 'http://127.0.0.1:3000' },
  },
  build: { outDir: '../dist', emptyOutDir: true, target: ['es2022', 'safari15.4'] },
})
