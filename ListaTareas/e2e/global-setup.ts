import { localSupabase } from './local-supabase'

/**
 * Antes de las pruebas, una petición a cada Edge Function que usan: la primera
 * vez el runtime local las compila (y descarga sus dependencias), y con todas
 * las pruebas en paralelo eso puede pasar del tiempo de espera.
 */
export default async function globalSetup() {
  const { url } = localSupabase()
  await Promise.all(
    [
      `${url}/functions/v1/calendar-feed?token=calentar`,
      `${url}/functions/v1/delete-account`
    ].map(target => fetch(target, { method: target.includes('delete') ? 'OPTIONS' : 'GET' }).catch(() => null))
  )
}
