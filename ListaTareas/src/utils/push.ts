/**
 * Piezas puras de las notificaciones push (Web Push).
 *
 * La clave pública VAPID no es secreta: va en el código para no tener que
 * configurarla en Vercel. Su pareja privada está en los secretos de las Edge
 * Functions (VAPID_PRIVATE_KEY, ver supabase/functions/.env). Si se cambian
 * las claves, hay que cambiar las dos y los dispositivos se vuelven a suscribir.
 */
export const VAPID_PUBLIC_KEY =
  import.meta.env.VITE_VAPID_PUBLIC_KEY ||
  'BNzxk_O97FC338RnzKZWrpWHdHS8r1CZjgnjyUeuS2Zi6I8XjxXydUrq9QOWwVrGiBeQJSMG5_uSnV3M-ElqcvY'

/** base64url → bytes, como pide pushManager.subscribe(). */
export function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.length / 4) * 4, '=')
  const binary = atob(base64)
  const bytes = new Uint8Array(new ArrayBuffer(binary.length))
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

export type PushSupport = 'supported' | 'ios-install' | 'unsupported'

interface PushEnv {
  userAgent: string
  hasServiceWorker: boolean
  hasPushManager: boolean
  hasNotification: boolean
  standalone: boolean
}

/**
 * Si este dispositivo puede recibir push. En iPhone y iPad solo funciona con la
 * app instalada en la pantalla de inicio (iOS 16.4 o posterior).
 */
export function pushSupport(env: PushEnv): PushSupport {
  const ios = /iPhone|iPad|iPod/i.test(env.userAgent)
  if (env.hasServiceWorker && env.hasPushManager && env.hasNotification) return 'supported'
  if (ios && !env.standalone) return 'ios-install'
  return 'unsupported'
}

/** Lo que se guarda de una suscripción en push_subscriptions. */
export function subscriptionRow(json: PushSubscriptionJSON, userAgent: string) {
  const { endpoint, keys } = json
  if (!endpoint || !keys?.p256dh || !keys?.auth) throw new Error('Suscripción push incompleta')
  return { endpoint, p256dh: keys.p256dh, auth: keys.auth, user_agent: userAgent.slice(0, 300) }
}
