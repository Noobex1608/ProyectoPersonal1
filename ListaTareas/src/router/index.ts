import { createRouter, createWebHistory, START_LOCATION } from 'vue-router'
import { watch } from 'vue'
import { useAuthStore } from '../stores/auth'
import { readPendingTelegramLink } from '../utils/telegramLinkResume'
import { installPageTransitions } from './transitions'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/login',
      name: 'login',
      component: () => import('../views/LoginView.vue'),
      meta: { requiresGuest: true }
    },
    {
      path: '/signup',
      name: 'signup',
      component: () => import('../views/SignupView.vue'),
      meta: { requiresGuest: true }
    },
    {
      path: '/forgot-password',
      name: 'forgot-password',
      component: () => import('../views/ForgotPasswordView.vue'),
      meta: { requiresGuest: true }
    },
    {
      // Llega desde el correo: abre una sesión de recuperación, así que no es solo para invitados
      path: '/reset-password',
      name: 'reset-password',
      component: () => import('../views/ResetPasswordView.vue')
    },
    {
      path: '/',
      name: 'dashboard',
      component: () => import('../views/DashboardView.vue'),
      meta: { requiresAuth: true }
    },
    {
      path: '/todos',
      name: 'todos',
      component: () => import('../views/TodosView.vue'),
      meta: { requiresAuth: true }
    },
    {
      path: '/expenses',
      name: 'expenses',
      component: () => import('../views/ExpensesView.vue'),
      meta: { requiresAuth: true }
    },
    {
      path: '/categories',
      name: 'categories',
      component: () => import('../views/CategoriesView.vue'),
      meta: { requiresAuth: true }
    },
    {
      path: '/profile',
      name: 'profile',
      component: () => import('../views/ProfileView.vue'),
      meta: { requiresAuth: true }
    },
    {
      path: '/concept-explanation',
      name: 'concept-explanation',
      component: () => import('../views/ConceptExplanationView.vue'),
      meta: { requiresAuth: true }
    },
    {
      path: '/study-mode',
      name: 'study-mode',
      component: () => import('../views/StudyModeView.vue'),
      meta: { requiresAuth: true }
    }
  ],
  scrollBehavior(_to, _from, savedPosition) {
    if (savedPosition) {
      return savedPosition
    } else {
      return { top: 0 }
    }
  }
})

// Guard de navegación con patrón encuestas
router.beforeEach(async (to, from, next) => {
  const authStore = useAuthStore()

  // Esperar a que loading termine antes de continuar (con timeout)
  if (authStore.loading) {
    await new Promise<void>((resolve) => {
      const timeout = setTimeout(() => {
        resolve()
      }, 5000)

      const stop = watch(
        () => authStore.loading,
        (loading) => {
          if (!loading) {
            clearTimeout(timeout)
            stop()
            resolve()
          }
        }
      )
    })
  }

  // Si hay user pero no hay profile, esperar un poco más
  if (authStore.user && !authStore.mfaPending && !authStore.profile && !authStore.loading) {
    await new Promise<void>((resolve) => {
      const timeout = setTimeout(() => {
        resolve()
      }, 3000)

      const stop = watch(
        () => authStore.profile,
        (profile) => {
          if (profile) {
            clearTimeout(timeout)
            stop()
            resolve()
          }
        }
      )
    })
  }

  const requiresAuth = to.matched.some(record => record.meta.requiresAuth)
  const requiresGuest = to.matched.some(record => record.meta.requiresGuest)
  const isAuthenticated = authStore.isAuthenticated

  // Si la ruta requiere autenticación y no está autenticado (o le falta el
  // código de la verificación en dos pasos, que se pide en /login)
  if (requiresAuth && !isAuthenticated) {
    return next({
      path: '/login',
      query: { redirect: to.fullPath }
    })
  }

  // La app se abre de nuevo en el inicio tras ir a Telegram a vincular la cuenta
  // (el sistema suele cerrarla mientras tanto): se vuelve al paso de Telegram
  if (
    from === START_LOCATION &&
    to.path === '/' &&
    Object.keys(to.query).length === 0 &&
    isAuthenticated &&
    authStore.user &&
    readPendingTelegramLink(authStore.user.id)
  ) {
    return next({ path: '/profile', replace: true })
  }

  // Si intenta acceder a Login/Signup estando autenticado
  if (requiresGuest && isAuthenticated) {
    // Evitar bucle de redirección
    if (from.path === '/') {
      return next(false)
    }
    return next({ path: '/' })
  }

  return next()
})

// Deslizamiento suave al cambiar de sección
installPageTransitions(router)

export default router
