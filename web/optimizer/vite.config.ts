import { fileURLToPath } from 'node:url'
import { readdirSync } from 'node:fs'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// Static assets live in the plugin. Only the browser bundle is regenerated.
const icons = readdirSync(new URL('../../disc_optimizer/site/game-data/icons/', import.meta.url))
  .filter(file => file.endsWith('.webp')).sort()

export default defineConfig({
  plugins: [vue()],
  publicDir: fileURLToPath(new URL('../../disc_optimizer/site/', import.meta.url)),
  build: { copyPublicDir: false, license: { fileName: '.vite/dependencies.json' } },
  define: {
    __BUNDLED_WEBP__: JSON.stringify(icons),
    __DEV__: JSON.stringify(process.env.NODE_ENV !== 'production'),
  },
})
