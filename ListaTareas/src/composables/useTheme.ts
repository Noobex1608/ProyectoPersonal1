import { ref } from 'vue'

/**
 * Tema de la app: claro, oscuro o automático (el del sistema).
 *
 * Se guarda en este dispositivo y se aplica poniendo data-theme en <html>, que
 * es lo que mira style.css. index.html hace lo mismo antes de pintar nada, para
 * que al abrir la app no se vea un destello del tema equivocado; esto mantiene
 * el valor al día cuando se cambia en Perfil o cambia el tema del sistema.
 */

export type ThemePreference = 'auto' | 'light' | 'dark'
export type ResolvedTheme = 'light' | 'dark'

export const THEME_KEY = 'apunta:theme'

/** Color de la barra del sistema: el de --color-surface en cada tema. */
export const THEME_BAR_COLOR: Record<ResolvedTheme, string> = { light: '#ffffff', dark: '#1d1f21' }

export function readPreference(storage: Pick<Storage, 'getItem'> | undefined): ThemePreference {
  try {
    const saved = storage?.getItem(THEME_KEY)
    return saved === 'light' || saved === 'dark' ? saved : 'auto'
  } catch {
    return 'auto'
  }
}

export function resolveTheme(preference: ThemePreference, systemDark: boolean): ResolvedTheme {
  if (preference === 'auto') return systemDark ? 'dark' : 'light'
  return preference
}

const preference = ref<ThemePreference>('auto')
const resolved = ref<ResolvedTheme>('light')
let media: MediaQueryList | null = null

function apply() {
  resolved.value = resolveTheme(preference.value, media?.matches ?? false)
  const root = document.documentElement
  root.dataset.theme = resolved.value
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_BAR_COLOR[resolved.value])
}

/** Se llama una vez al arrancar (main.ts). */
export function installTheme() {
  if (typeof window === 'undefined') return
  media = window.matchMedia('(prefers-color-scheme: dark)')
  preference.value = readPreference(window.localStorage)
  apply()
  media.addEventListener('change', apply)
  // Si se cambia en otra pestaña
  window.addEventListener('storage', (event) => {
    if (event.key !== THEME_KEY) return
    preference.value = readPreference(window.localStorage)
    apply()
  })
}

export function useTheme() {
  function setPreference(value: ThemePreference) {
    preference.value = value
    try {
      if (value === 'auto') localStorage.removeItem(THEME_KEY)
      else localStorage.setItem(THEME_KEY, value)
    } catch {
      // Sin almacenamiento (modo privado estricto): vale para esta sesión
    }
    apply()
  }

  return { preference, resolved, setPreference }
}
