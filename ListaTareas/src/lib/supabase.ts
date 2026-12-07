import { createClient } from '@supabase/supabase-js'
import { offlineAwareStorage } from '@/utils/offlineSession'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!supabaseUrl || !supabaseAnonKey) {
  console.warn('⚠️ Faltan las credenciales de Supabase. Por favor, configura VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY en tu archivo .env')
}

export const supabase = createClient(
  supabaseUrl || 'https://placeholder.supabase.co', 
  supabaseAnonKey || 'placeholder-key',
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      // Sin red no intenta renovar la sesión caducada: la app abre igual (utils/offlineSession)
      storage: typeof window !== 'undefined' ? offlineAwareStorage(window.localStorage) : undefined,
      flowType: 'pkce', // Más seguro para SPAs
    },
    db: {
      schema: 'public',
    },
    global: {
      headers: {
        'X-Client-Info': 'lista-tareas@1.0.0',
      },
    },
    // Timeout reducido para operaciones
    realtime: {
      timeout: 10000,
    },
  }
)

// Al volver a la pestaña tras un rato fuera, actualizar las tareas en segundo plano.
// La sesión no hace falta refrescarla a mano: autoRefreshToken ya lo hace al volver.
const STALE_AFTER_MS = 60_000

if (typeof document !== 'undefined') {
  let hiddenAt = 0

  document.addEventListener('visibilitychange', async () => {
    if (document.hidden) {
      hiddenAt = Date.now()
      return
    }
    if (!hiddenAt || Date.now() - hiddenAt < STALE_AFTER_MS) return
    hiddenAt = 0

    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return
      // Importar dinámicamente para evitar dependencias circulares
      const { useTodosStore } = await import('../stores/todos')
      await useTodosStore().fetchTodos({ silent: true })
    } catch (err) {
      console.error('Error actualizando tareas al volver:', err)
    }
  })
}

// Al volver la red, renovar ya la sesión que se aplazó sin conexión en lugar de
// esperar al siguiente tic de autoRefreshToken (cada 30 s)
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    void supabase.auth.getSession().catch(() => {})
  })
}
