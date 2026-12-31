import { defineConfig } from 'vite'
import { cpSync } from 'node:fs'
import { resolve } from 'node:path'
export default defineConfig({
  base: './',
  plugins: [
    {
      name: 'offline-pdf',
      writeBundle(options) {
        for (const [folder, name] of [
          ['cmaps', 'cmaps'],
          ['standard_fonts', 'fonts'],
        ])
          cpSync(resolve('node_modules/pdfjs-dist', folder), resolve(options.dir!, name), { recursive: true })
      },
    },
  ],
})
