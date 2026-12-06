import { computed, ref } from 'vue'

/**
 * Instalar Apunta. Chrome y Edge avisan con «beforeinstallprompt» al poco de
 * cargar, así que se escucha desde main.ts (listenForInstallPrompt) y el botón
 * del perfil lo usa cuando haga falta. Safari (iPhone y Mac), Samsung Internet y
 * Firefox no lo lanzan (Samsung pone su propio icono en la barra de direcciones),
 * y Chrome tampoco si la app ya está instalada: entonces se explican los pasos
 * del navegador que se está usando.
 */

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

const promptEvent = ref<InstallPromptEvent | null>(null)
const installed = ref(false)

function runningStandalone() {
  if (typeof window === 'undefined') return false
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

export type InstallBrowser = 'ios' | 'samsung' | 'brave-android' | 'firefox-android' | 'android' | 'safari-mac'

/** El navegador, para saber qué pasos explicar cuando no hay botón. Null si no se sabe cómo. */
export function installBrowser(userAgent: string, maxTouchPoints = 0, isBrave = false): InstallBrowser | null {
  // El iPad con iPadOS se presenta como Mac, pero con pantalla táctil
  if (/iPhone|iPad|iPod/i.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)) return 'ios'
  if (/SamsungBrowser/i.test(userAgent)) return 'samsung'
  if (/Android/i.test(userAgent)) {
    // Brave en Android solo crea un acceso directo en el inicio (con su logo), no
    // una app: no sale en el menú de aplicaciones ni en «Compartir». Su
    // userAgent es igual al de Chrome; se reconoce por navigator.brave
    if (isBrave) return 'brave-android'
    return /Firefox/i.test(userAgent) ? 'firefox-android' : 'android'
  }
  // Safari 17+ en Mac: Archivo → Añadir al Dock. Chrome y Edge en Mac también dicen «Safari»
  if (/Macintosh/.test(userAgent) && /Version\/(1[7-9]|[2-9]\d)[.\d]* Safari/.test(userAgent) && !/Chrome|Chromium|Edg/.test(userAgent)) {
    return 'safari-mac'
  }
  return null
}

export function listenForInstallPrompt() {
  if (typeof window === 'undefined') return
  installed.value = runningStandalone()
  window.addEventListener('beforeinstallprompt', event => {
    // Sin esto el navegador pone su propio aviso; el botón queda para cuando el usuario quiera
    event.preventDefault()
    promptEvent.value = event as InstallPromptEvent
  })
  window.addEventListener('appinstalled', () => {
    installed.value = true
    promptEvent.value = null
  })
}

export function useAppInstall() {
  const browser =
    typeof navigator === 'undefined'
      ? null
      : installBrowser(navigator.userAgent, navigator.maxTouchPoints, 'brave' in navigator)

  /** «prompt»: hay botón; si no, el navegador cuyos pasos hay que explicar; null: no se ofrece nada */
  const mode = computed<'prompt' | InstallBrowser | null>(() => {
    if (installed.value) return null
    // En Brave para Android el botón también acabaría en un simple acceso directo
    if (browser === 'brave-android') return browser
    if (promptEvent.value) return 'prompt'
    return browser
  })

  async function install() {
    const event = promptEvent.value
    if (!event) return false
    await event.prompt()
    const { outcome } = await event.userChoice
    // El aviso solo se puede usar una vez
    promptEvent.value = null
    if (outcome === 'accepted') installed.value = true
    return outcome === 'accepted'
  }

  return { mode, install }
}
