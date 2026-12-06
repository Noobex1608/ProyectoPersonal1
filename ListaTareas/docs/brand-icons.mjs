// Genera los iconos PNG de la app a partir de la marca (la misma de public/favicon.svg).
// Uso: node docs/brand-icons.mjs   (necesita Chrome, igual que las pruebas E2E)
import { chromium } from '@playwright/test'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const TOMATO = '#F06543'
const GLYPH = `<g fill="none" stroke="#fff" stroke-linecap="round" stroke-linejoin="round" transform="translate(-1 0)">
  <path d="M17 50 30 15 43 50" stroke-width="7"/><path d="M21.5 36.5 28 43 49 21" stroke-width="6"/></g>`

/** scale: tamaño de la letra respecto al icono; rounded: baldosa con esquinas o cuadrado entero */
function svg({ scale = 1, rounded = true, background = TOMATO }) {
  const offset = 32 - 32 * scale
  const bg = background ? `<rect width="64" height="64" ${rounded ? 'rx="16"' : ''} fill="${background}"/>` : ''
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="100%" height="100%">${bg}
  <g transform="translate(${offset} ${offset}) scale(${scale})">${GLYPH}</g></svg>`
}

const icons = [
  // Navegadores y escritorio: la baldosa redondeada, como el favicon
  { file: 'public/pwa-192x192.png', size: 192, svg: svg({}) },
  { file: 'public/pwa-512x512.png', size: 512, svg: svg({}) },
  // Android recorta con su forma: fondo entero y la letra dentro de la zona segura (círculo del 80 %)
  { file: 'public/maskable-512x512.png', size: 512, svg: svg({ rounded: false, scale: 0.7 }) },
  // iPhone redondea él solo: cuadrado entero
  { file: 'public/apple-touch-icon.png', size: 180, svg: svg({ rounded: false, scale: 0.84 }) },
  // Insignia de las notificaciones de Android: solo la silueta en blanco sobre transparente
  { file: 'public/badge-96x96.png', size: 96, svg: svg({ background: null, scale: 1.1 }) }
]

const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage({ deviceScaleFactor: 1 })
for (const icon of icons) {
  await page.setViewportSize({ width: icon.size, height: icon.size })
  await page.setContent(`<html><body style="margin:0;background:transparent">${icon.svg}</body></html>`)
  await page.screenshot({ path: path.join(root, icon.file), omitBackground: true })
  console.log('✓', icon.file)
}
await browser.close()
