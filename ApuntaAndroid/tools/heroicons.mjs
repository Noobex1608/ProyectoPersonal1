// Convierte los Heroicons que usa la PWA en VectorDrawable: node tools/heroicons.mjs plus trash …
// Sin argumentos rehace los que ya hay en res/drawable.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'

const root = new URL('..', import.meta.url)
const drawable = new URL('app/src/main/res/drawable/', root)
const source = new URL('../ListaTareas/node_modules/@heroicons/vue/24/outline/', root)

const names = process.argv.length > 2
  ? process.argv.slice(2)
  : readdirSync(drawable).filter(f => f.startsWith('hi_')).map(f => f.slice(3, -4).replaceAll('_', '-'))

for (const name of names) {
  const component = name.split('-').map(w => w[0].toUpperCase() + w.slice(1)).join('') + 'Icon.js'
  const js = readFileSync(new URL(component, source), 'utf8')
  const paths = [...js.matchAll(/\bd: "([^"]+)"/g)].map(m => `
  <path
    android:pathData="${m[1]}"
    android:strokeColor="#000"
    android:strokeWidth="1.5"
    android:strokeLineCap="round"
    android:strokeLineJoin="round" />`)
  if (!paths.length) throw new Error(`${name}: sin trazos`)
  writeFileSync(new URL(`hi_${name.replaceAll('-', '_')}.xml`, drawable), `<vector xmlns:android="http://schemas.android.com/apk/res/android"
  android:width="24dp"
  android:height="24dp"
  android:viewportWidth="24"
  android:viewportHeight="24">${paths.join('')}
</vector>
`)
}
