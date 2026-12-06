import { defineConfig, devices } from '@playwright/test'
import { localSupabase } from './e2e/local-supabase'

/**
 * Pruebas de extremo a extremo (npm run test:e2e).
 *
 * Necesitan el Supabase local en marcha (npx supabase start, con Docker): la app
 * se levanta con Vite apuntando a él, así que se prueban de verdad el login, las
 * políticas RLS, las migraciones y las funciones. Usan el Chrome instalado en el
 * equipo (en GitHub Actions viene de serie): no hace falta `playwright install`.
 */

const PORT = 4180
const supabase = localSupabase()

export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts',
  timeout: 30_000,
  expect: { timeout: 7_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    channel: 'chrome',
    locale: 'es-EC',
    timezoneId: 'America/Guayaquil',
    serviceWorkers: 'block',
    trace: 'retain-on-failure'
  },
  projects: [
    { name: 'escritorio', use: { ...devices['Desktop Chrome'], channel: 'chrome' } },
    { name: 'movil', use: { ...devices['Pixel 7'], channel: 'chrome' } }
  ],
  webServer: {
    command: `npx vite --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    // Las variables del proceso ganan a las de .env: nunca se usa el Supabase de producción
    env: {
      VITE_SUPABASE_URL: supabase.url,
      VITE_SUPABASE_ANON_KEY: supabase.anonKey
    }
  }
})
