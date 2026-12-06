import { defineConfig, devices } from '@playwright/test'
import { ANON_KEY, SUPABASE_URL } from './e2e/supabase-mock'

/**
 * Pruebas de extremo a extremo (npm run test:e2e).
 *
 * Levantan la app con Vite apuntando a un Supabase ficticio que cada prueba
 * simula en el navegador (e2e/supabase-mock.ts). Usan el Chrome instalado en el
 * equipo (en GitHub Actions viene de serie), así que no hay que descargar
 * navegadores con `playwright install`.
 */

const PORT = 4180

export default defineConfig({
  testDir: './e2e',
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
    // Las variables del proceso ganan a las de .env: nunca se usa el Supabase real
    env: {
      VITE_SUPABASE_URL: SUPABASE_URL,
      VITE_SUPABASE_ANON_KEY: ANON_KEY
    }
  }
})
