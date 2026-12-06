import { computed, ref } from 'vue'
import { supabase } from '@/lib/supabase'
import { base64UrlToBytes, pushSupport, subscriptionRow, VAPID_PUBLIC_KEY, type PushSupport } from '@/utils/push'

/**
 * Notificaciones push en este dispositivo: pedir permiso, suscribirse y guardar
 * la suscripción en push_subscriptions para que telegram-reminders mande los
 * avisos también aquí. El estado es compartido (lo usan Perfil y el cierre de
 * sesión).
 */

export type PushState = 'checking' | 'unsupported' | 'ios-install' | 'denied' | 'off' | 'on'

const state = ref<PushState>('checking')
const busy = ref(false)

function support(): PushSupport {
  if (typeof window === 'undefined') return 'unsupported'
  return pushSupport({
    userAgent: navigator.userAgent,
    hasServiceWorker: 'serviceWorker' in navigator,
    hasPushManager: 'PushManager' in window,
    hasNotification: 'Notification' in window,
    standalone: matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
  })
}

/** El service worker de la app, sin esperar para siempre si no hay (modo dev). */
async function registration(): Promise<ServiceWorkerRegistration | null> {
  const reg = await navigator.serviceWorker.getRegistration()
  if (!reg) return null
  if (reg.active) return reg
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<null>(resolve => setTimeout(() => resolve(null), 5000))
  ])
}

async function savedForMe(endpoint: string): Promise<boolean> {
  const { data } = await supabase.from('push_subscriptions').select('id').eq('endpoint', endpoint).maybeSingle()
  return !!data
}

async function refresh() {
  const kind = support()
  if (kind !== 'supported') {
    state.value = kind
    return
  }
  if (Notification.permission === 'denied') {
    state.value = 'denied'
    return
  }
  const reg = await registration()
  const sub = await reg?.pushManager.getSubscription()
  // La suscripción del navegador cuenta solo si está guardada a nombre de esta cuenta
  state.value = sub && Notification.permission === 'granted' && (await savedForMe(sub.endpoint)) ? 'on' : 'off'
}

/** Pide permiso, se suscribe y la guarda. Devuelve un mensaje de error o null. */
async function enable(): Promise<string | null> {
  busy.value = true
  try {
    const permission = await Notification.requestPermission()
    if (permission !== 'granted') {
      state.value = permission === 'denied' ? 'denied' : 'off'
      return permission === 'denied' ? null : 'Necesitas permitir las notificaciones.'
    }
    const reg = await registration()
    if (!reg) return 'Las notificaciones funcionan en la app publicada, no en el modo de desarrollo.'

    // Una suscripción de otra cuenta en este navegador no se puede reutilizar
    const existing = await reg.pushManager.getSubscription()
    if (existing && !(await savedForMe(existing.endpoint))) await existing.unsubscribe()

    const sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlToBytes(VAPID_PUBLIC_KEY) }))

    const { error } = await supabase
      .from('push_subscriptions')
      .upsert(subscriptionRow(sub.toJSON(), navigator.userAgent), { onConflict: 'endpoint' })
    if (error) throw error
    state.value = 'on'
    return null
  } catch (err) {
    console.error('Error activando las notificaciones push:', err)
    // Con el permiso concedido, el navegador rechaza la suscripción en modo
    // incógnito (Chrome) o si no puede usar su servicio de push
    if (err instanceof DOMException && err.name === 'AbortError') {
      return 'Este navegador no deja recibir notificaciones aquí. Si estás en modo incógnito o privado, ábrela en una ventana normal o instala la app.'
    }
    return 'No se pudieron activar las notificaciones. Inténtalo de nuevo.'
  } finally {
    busy.value = false
  }
}

/** Deja de recibir avisos en este dispositivo (también al cerrar sesión). */
async function disable(): Promise<void> {
  if (support() !== 'supported') return
  busy.value = true
  try {
    const reg = await registration()
    const sub = await reg?.pushManager.getSubscription()
    if (sub) {
      await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint)
      await sub.unsubscribe()
    }
    state.value = Notification.permission === 'denied' ? 'denied' : 'off'
  } finally {
    busy.value = false
  }
}

export function usePushNotifications() {
  return {
    state,
    busy,
    isOn: computed(() => state.value === 'on'),
    refresh,
    enable,
    disable
  }
}
