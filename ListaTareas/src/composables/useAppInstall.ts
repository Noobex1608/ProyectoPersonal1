import { computed, ref } from 'vue'

/**
 * Instalar Apunta. Chrome y Edge avisan con «beforeinstallprompt» al poco de
 * cargar, así que se escucha desde main.ts (listenForInstallPrompt) y el botón
 * del perfil lo usa cuando haga falta. Safari en iPhone no tiene ese aviso: allí
 * solo se puede explicar cómo añadirla a la pantalla de inicio.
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

function onIos() {
  if (typeof navigator === 'undefined') return false
  // El iPad con iPadOS se presenta como Mac, pero con pantalla táctil
  return /iPhone|iPad|iPod/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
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
  const isIos = onIos()

  /** «prompt»: hay botón; «ios»: hay que explicar los pasos; null: no se ofrece nada */
  const mode = computed<'prompt' | 'ios' | null>(() => {
    if (installed.value) return null
    if (promptEvent.value) return 'prompt'
    if (isIos) return 'ios'
    return null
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
