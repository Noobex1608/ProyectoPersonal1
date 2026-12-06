import { createApp } from 'vue'
import { createPinia } from 'pinia'
// Figtree alojada con la app (sin peticiones a Google; el service worker la guarda para usarla sin conexión)
import '@fontsource-variable/figtree/wght.css'
import './style.css'
import App from './App.vue'
import router from './router'
import { useAuthStore } from './stores/auth'
import { listenForInstallPrompt } from './composables/useAppInstall'
import { installErrorReporter } from './utils/errorReporter'
import { installTheme } from './composables/useTheme'

// Tema claro/oscuro elegido en Perfil (index.html ya lo puso antes de pintar)
installTheme()

// El aviso de instalación llega al poco de cargar: se guarda para el botón del perfil
listenForInstallPrompt()

const app = createApp(App)

// Lo que falle en el dispositivo de alguien queda registrado en Supabase
installErrorReporter(app)
const pinia = createPinia()

// Configurar plugins
app.use(pinia)
app.use(router)

// Inicializar autenticación ANTES de montar la app (patrón encuestas)
const authStore = useAuthStore()
authStore.initialize().then(() => {
  app.mount('#app')
})
