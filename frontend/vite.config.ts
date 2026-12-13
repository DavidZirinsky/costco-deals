import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'

const page = (path: string) => fileURLToPath(new URL(path, import.meta.url))

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    rolldownOptions: {
      // The app plus static content pages, each served at its folder path (e.g. /about/)
      input: {
        main: page('./index.html'),
        about: page('./about/index.html'),
        privacy: page('./privacy/index.html'),
        priceCodes: page('./costco-price-codes/index.html'),
      },
    },
  },
})
