import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { AuthRepository } from '@/repositories'
import type { User, Session } from '@supabase/supabase-js'
import type { Profile } from '../interfaces'
import { isNetworkError, isOffline } from '@/utils/networkError'
import { isRetryableError } from '@/utils/outbox'
import {
  loadCachedProfile,
  loadPendingProfile,
  saveCachedProfile,
  savePendingProfile,
  withPending
} from '@/utils/offlineProfile'
import { useToast } from '@/composables/useToast'
import { usePushNotifications } from '@/composables/usePushNotifications'
import { needsSecondFactor } from '@/utils/mfa'

export const useAuthStore = defineStore('auth', () => {
  const repository = new AuthRepository()
  
  const user = ref<User | null>(null)
  const profile = ref<Profile | null>(null)
  const session = ref<Session | null>(null)
  const loading = ref(true)
  const fetchingProfile = ref(false) // Flag para evitar fetch concurrente

  /** Con verificación en dos pasos y solo la contraseña puesta: falta el código */
  const mfaPending = computed(() => needsSecondFactor(session.value))
  const isAuthenticated = computed(() => !!user.value && !mfaPending.value)

  // Una sola vez por carga de página: repetirlo duplicaría el listener de sesión
  let initPromise: Promise<void> | null = null

  function initialize() {
    if (!initPromise) initPromise = doInitialize()
    return initPromise
  }

  async function doInitialize() {
    loading.value = true
    try {
      session.value = await repository.getSession()
      user.value = session.value?.user ?? null

      // Sin el segundo paso, RLS no deja leer el perfil: se pide tras el código
      if (user.value && !mfaPending.value) {
        await fetchProfile()
      }

      // Listen for auth changes
      repository.onAuthStateChange(async (event, newSession) => {
        session.value = newSession
        user.value = newSession?.user ?? null
        
        if (event === 'SIGNED_OUT') {
          profile.value = null
        } else if (event === 'TOKEN_REFRESHED') {
          // No refetch profile, solo actualizar el user
        } else if (event === 'MFA_CHALLENGE_VERIFIED') {
          // Nada más: verifyMfa carga el perfil. Esperar aquí otra llamada a
          // Supabase bloquearía la sesión (supabase-js avisa de ese interbloqueo)
        } else if (event === 'SIGNED_IN') {
          // Solo refetch si no tenemos profile o es diferente
          if (!mfaPending.value && (!profile.value || user.value?.id !== profile.value?.id)) {
            if (user.value) {
              await fetchProfile()
            }
          }
        } else if (event === 'USER_UPDATED') {
          if (user.value && profile.value) {
            await fetchProfile()
          }
        }
      })
    } catch (error) {
      console.error('Error initializing auth:', error)
    } finally {
      loading.value = false
    }
  }

  async function fetchProfile() {
    if (!user.value) return

    // Si ya está cargando, retornar el profile actual
    if (fetchingProfile.value) {
      return profile.value
    }

    fetchingProfile.value = true
    
    const userId = user.value.id
    const pending = loadPendingProfile(userId)
    try {
      const fresh = await repository.getProfile(userId)
      saveCachedProfile(userId, fresh)
      // Lo del servidor, con lo que se cambió sin red encima
      profile.value = withPending(fresh, pending)
      if (pending) void syncProfile()
      return profile.value
    } catch (error) {
      console.error('Error fetching profile:', error)
      // Sin red se usa la última copia guardada en el dispositivo
      profile.value = withPending(loadCachedProfile(userId), pending)
      return profile.value
    } finally {
      fetchingProfile.value = false
    }
  }

  async function signUp(email: string, password: string, fullName?: string) {
    try {
      const data = await repository.signUp(email, password, fullName)
      return { data, error: null }
    } catch (error: any) {
      console.error('Error en signUp:', error)
      return { data: null, error }
    }
  }

  async function signIn(email: string, password: string) {
    try {
      const data = await repository.signIn(email, password)
      // Ya, sin esperar al evento: la pantalla de login necesita saber si pide el código
      session.value = data.session
      user.value = data.user
      return { data, error: null }
    } catch (error: any) {
      return { data: null, error }
    }
  }

  /** Que este dispositivo deje de recibir los avisos de la cuenta (sin bloquear si falla). */
  async function stopPushHere() {
    const { disable } = usePushNotifications()
    await Promise.race([disable().catch(() => {}), new Promise(resolve => setTimeout(resolve, 3000))])
  }

  /** Segundo paso al entrar: comprueba el código de la app autenticadora. */
  async function verifyMfa(code: string) {
    const factor = await repository.verifiedTotpFactor()
    if (!factor) throw new Error('Esta cuenta no tiene la verificación en dos pasos activada')
    await repository.verifyTotp(factor.id, code)
    session.value = await repository.getSession()
    user.value = session.value?.user ?? null
    if (user.value) await fetchProfile()
  }

  async function signOut() {
    try {
      await stopPushHere()
      await repository.signOut()
      // La copia del perfil es de esta cuenta; lo pendiente de subir se conserva
      if (user.value) saveCachedProfile(user.value.id, null)
      user.value = null
      profile.value = null
      session.value = null
      // Las lecturas guardadas para usar sin conexión son de esta cuenta: fuera
      if ('caches' in window) void caches.delete('supabase-data')
    } catch (error) {
      console.error('Error signing out:', error)
      throw error
    }
  }

  /**
   * Elimina la cuenta en el servidor y luego todo lo guardado en este dispositivo
   * (copias para usar sin red, cambios pendientes, PDFs compartidos).
   */
  async function deleteAccount() {
    const userId = user.value?.id
    if (!userId) throw new Error('Usuario no autenticado')
    // Antes de borrarla: después ya no hay sesión para quitar la suscripción
    await stopPushHere()
    await repository.deleteAccount()
    clearLocalData(userId)
    await repository.signOutLocal().catch(() => {})
    user.value = null
    profile.value = null
    session.value = null
  }

  function clearLocalData(userId: string) {
    try {
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith('apunta:') && key.includes(userId)) localStorage.removeItem(key)
      }
    } catch {
      // Sin acceso al almacenamiento: no hay nada que limpiar
    }
    if ('caches' in window) {
      void caches.delete('supabase-data')
      void caches.delete('apunta-shared')
    }
  }

  /** Cambio sin red: se ve ya y queda guardado para subirlo al volver la conexión. */
  function queueProfileUpdate(userId: string, updates: Partial<Profile>) {
    const pending = { ...(loadPendingProfile(userId) ?? {}), ...updates }
    savePendingProfile(userId, pending)
    profile.value = withPending(profile.value, updates)
    return { data: profile.value, error: null, queued: true }
  }

  async function updateProfile(updates: Partial<Profile>) {
    if (!user.value) return
    const userId = user.value.id
    if (isOffline()) return queueProfileUpdate(userId, updates)

    try {
      const data = await repository.updateProfile(userId, updates)
      saveCachedProfile(userId, data)
      profile.value = withPending(data, loadPendingProfile(userId))
      return { data, error: null, queued: false }
    } catch (error: any) {
      if (isNetworkError(error)) return queueProfileUpdate(userId, updates)
      return { data: null, error, queued: false }
    }
  }

  let syncingProfile = false

  /** Sube los cambios del perfil hechos sin conexión. */
  async function syncProfile() {
    if (!user.value || syncingProfile || isOffline()) return
    const userId = user.value.id
    const pending = loadPendingProfile(userId)
    if (!pending) return
    syncingProfile = true
    try {
      const data = await repository.updateProfile(userId, pending)
      // Si se cambió algo más mientras se subía, eso sigue pendiente
      const latest = loadPendingProfile(userId) ?? {}
      const rest = Object.fromEntries(
        Object.entries(latest).filter(([key, value]) => (pending as Record<string, unknown>)[key] !== value)
      ) as Partial<Profile>
      savePendingProfile(userId, rest)
      saveCachedProfile(userId, data)
      profile.value = withPending(data, rest)
      useToast().success('Se subieron los cambios del perfil hechos sin conexión')
    } catch (error) {
      console.error('Error sincronizando el perfil:', error)
      if (!isRetryableError(error, isNetworkError)) {
        savePendingProfile(userId, null)
        useToast().error('Un cambio del perfil hecho sin conexión no se pudo aplicar')
        void fetchProfile()
      }
    } finally {
      syncingProfile = false
    }
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => void syncProfile())
  }

  return {
    user,
    profile,
    session,
    loading,
    isAuthenticated,
    mfaPending,
    verifyMfa,
    initialize,
    fetchProfile,
    signUp,
    signIn,
    signOut,
    deleteAccount,
    updateProfile,
    syncProfile
  }
})
