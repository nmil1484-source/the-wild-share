import path from 'path'
import { fileURLToPath } from 'url'
import { defineConfig, mergeConfig } from 'vite'
import site from '../vite.config.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const source = path.resolve(here, '../src')

const SWAPS = [
  [/'https:\/\/tiles\.openfreemap\.org\/styles\/liberty'/g, 'preview.mapStyle'],
  [/\bwindow\.location\b/g, 'preview.location'],
  [/\bwindow\.history\b/g, 'preview.history'],
  [/\blocalStorage\b/g, 'preview.storage'],
  [/\bnavigator\.geolocation\b/g, 'preview.geolocation'],
  [/\bnavigator\.share\b/g, 'preview.share'],
  [/\bwindow\.(open|prompt)\(/g, 'preview.$1('],
  [/(?<![.\w])(alert|confirm|fetch)\(/g, 'preview.$1('],
]

export default mergeConfig(site, defineConfig({
  root: here,
  base: './',
  publicDir: path.resolve(here, 'public'),
  resolve: { alias: { '@stripe/stripe-js': path.resolve(here, 'no-stripe.js') } },
  plugins: [{
    name: 'preview-browser',
    enforce: 'pre',
    transform(code, id) {
      // Tailwind looks for class names next to index.html, so point it at the website too
      if (id === path.resolve(source, 'App.css')) return code.replace('@import "tailwindcss";', '@import "tailwindcss" source("./");')
      if (!id.startsWith(source) || !/\.jsx?$/.test(id)) return null
      return SWAPS.reduce((text, [from, to]) => text.replace(from, to), code)
    },
  }],
  build: { outDir: path.resolve(here, 'dist') },
}))
