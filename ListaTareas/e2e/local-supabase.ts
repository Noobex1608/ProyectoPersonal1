import { execSync } from 'node:child_process'
import { test as base } from '@playwright/test'

/**
 * Acceso al Supabase local (`npx supabase start`, en Docker) para las pruebas.
 *
 * Es el stack de verdad: Auth, PostgREST con las políticas RLS y las
 * migraciones de supabase/migrations aplicadas desde cero. Cada prueba crea su
 * propio usuario con la API de administración y lo borra al terminar (sus datos
 * se van en cascada), así que las pruebas no se pisan aunque corran en paralelo.
 */

export interface LocalSupabase {
  url: string
  anonKey: string
  serviceKey: string
}

let cached: LocalSupabase | undefined

/** URL y claves del stack local, leídas de `supabase status`. */
export function localSupabase(): LocalSupabase {
  if (cached) return cached
  let raw: string
  try {
    raw = execSync('npx supabase status -o json', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  } catch {
    throw new Error('El Supabase local no está en marcha. Arráncalo con: npx supabase start')
  }
  const status = JSON.parse(raw.slice(raw.indexOf('{'))) as Record<string, string>
  const url = status.API_URL
  const anonKey = status.PUBLISHABLE_KEY ?? status.ANON_KEY
  const serviceKey = status.SECRET_KEY ?? status.SERVICE_ROLE_KEY
  if (!url || !anonKey || !serviceKey) throw new Error(`supabase status no devolvió URL y claves: ${Object.keys(status).join(', ')}`)
  cached = { url, anonKey, serviceKey }
  return cached
}

type Row = Record<string, unknown>

/** Consultas con la clave de servicio (se salta RLS): para preparar datos y comprobarlos. */
export function admin() {
  const { url, serviceKey } = localSupabase()
  const headers = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' }

  async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
    const res = await fetch(`${url}${path}`, { ...init, headers: { ...headers, ...init.headers } })
    const text = await res.text()
    if (!res.ok) throw new Error(`${init.method ?? 'GET'} ${path} → ${res.status}: ${text}`)
    return (text ? JSON.parse(text) : null) as T
  }

  return {
    createUser: (email: string, password: string, fullName: string) =>
      call<{ id: string }>('/auth/v1/admin/users', {
        method: 'POST',
        body: JSON.stringify({ email, password, email_confirm: true, user_metadata: { full_name: fullName } })
      }),
    deleteUser: (id: string) => call(`/auth/v1/admin/users/${id}`, { method: 'DELETE' }),
    insert: (table: string, rows: Row | Row[]) =>
      call<Row[]>(`/rest/v1/${table}`, { method: 'POST', body: JSON.stringify(rows), headers: { Prefer: 'return=representation' } }),
    /** `query` en sintaxis de PostgREST, p. ej. `user_id=eq.123&select=title`. */
    select: (table: string, query = '') => call<Row[]>(`/rest/v1/${table}?${query}`)
  }
}

export interface TestUser {
  id: string
  email: string
  password: string
}

/** `test` con un usuario nuevo y confirmado por prueba, que se borra al acabar. */
export const test = base.extend<{ user: TestUser }>({
  user: async ({}, use, testInfo) => {
    const api = admin()
    const email = `camila+${testInfo.testId}-${Date.now()}@example.test`.toLowerCase()
    const password = 'contraseña-de-prueba-123'
    const { id } = await api.createUser(email, password, 'Camila')
    await use({ id, email, password })
    // La prueba de eliminar la cuenta ya lo borró
    await api.deleteUser(id).catch((err: Error) => {
      if (!err.message.includes('user_not_found')) throw err
    })
  }
})

export { expect } from '@playwright/test'
