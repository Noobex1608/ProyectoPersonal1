<template>
  <nav class="navbar" aria-label="Principal">
    <div class="nav-container">
      <div class="nav-brand">
        <router-link to="/">
          <BrandMark class="logo-icon" />
          <h1>Apunta</h1>
        </router-link>
      </div>

      <div id="nav-menu" class="nav-menu" :class="{ active: menuOpen }">
        <router-link to="/" class="nav-link" @click="closeMenu">
          <ChartBarIcon class="nav-icon" aria-hidden="true" />
          Dashboard
        </router-link>
        <router-link to="/todos" class="nav-link" @click="closeMenu">
          <CheckCircleIcon class="nav-icon" aria-hidden="true" />
          Tareas
        </router-link>
        <router-link to="/study-mode" class="nav-link" @click="closeMenu">
          <AcademicCapIcon class="nav-icon" aria-hidden="true" />
          Modo Estudio
        </router-link>
        <router-link to="/expenses" class="nav-link" @click="closeMenu">
          <BanknotesIcon class="nav-icon" aria-hidden="true" />
          Gastos
        </router-link>
        <router-link to="/categories" class="nav-link" @click="closeMenu">
          <FolderIcon class="nav-icon" aria-hidden="true" />
          Categorías
        </router-link>
        <router-link to="/profile" class="nav-link" @click="closeMenu">
          <UserCircleIcon class="nav-icon" aria-hidden="true" />
          Perfil
        </router-link>
        <!-- En el móvil, cerrar sesión va al final del menú desplegable -->
        <button v-if="user" type="button" class="nav-link nav-signout" @click="handleSignOut">
          <ArrowRightOnRectangleIcon class="nav-icon" aria-hidden="true" />
          Cerrar sesión
        </button>
      </div>

      <div class="nav-actions">
        <button v-if="user" @click="handleSignOut" class="btn-signout">
          <ArrowRightOnRectangleIcon class="btn-icon" aria-hidden="true" />
          Cerrar sesión
        </button>
        <button
          ref="menuToggle"
          type="button"
          class="menu-toggle"
          :aria-label="menuOpen ? 'Cerrar el menú' : 'Abrir el menú'"
          :aria-expanded="menuOpen"
          aria-controls="nav-menu"
          @click="toggleMenu"
        >
          <Bars3Icon v-if="!menuOpen" class="menu-icon" aria-hidden="true" />
          <XMarkIcon v-else class="menu-icon" aria-hidden="true" />
        </button>
      </div>
    </div>
    <OfflineBanner />
  </nav>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import { useToast } from '../composables/useToast'
import { useEscapeKey } from '../composables/useEscapeKey'
import OfflineBanner from './OfflineBanner.vue'
import BrandMark from './BrandMark.vue'
import { 
  ChartBarIcon,
  CheckCircleIcon,
  FolderIcon,
  BanknotesIcon,
  AcademicCapIcon,
  UserCircleIcon,
  ArrowRightOnRectangleIcon,
  Bars3Icon,
  XMarkIcon
} from '@heroicons/vue/24/outline'

const router = useRouter()
const authStore = useAuthStore()
const { success, error } = useToast()

const menuOpen = ref(false)
const menuToggle = ref<HTMLButtonElement | null>(null)

// En el móvil, Escape cierra el menú y devuelve el foco al botón que lo abrió
useEscapeKey(() => {
  closeMenu()
  menuToggle.value?.focus()
}, () => menuOpen.value)

const user = computed(() => authStore.user)

function toggleMenu() {
  menuOpen.value = !menuOpen.value
}

function closeMenu() {
  menuOpen.value = false
}

async function handleSignOut() {
  try {
    await authStore.signOut()
    success('Sesión cerrada exitosamente')
    router.push('/login')
  } catch (err) {
    error('Error al cerrar sesión')
  }
}
</script>

<style scoped>
.navbar {
  background: var(--color-surface);
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
  position: sticky;
  top: 0;
  z-index: 100;
  /* App instalada en Android/iOS: la página llega bajo la barra de estado */
  padding-top: var(--safe-top);
  /* Se queda quieta mientras la página cambia (router/transitions.ts) */
  view-transition-name: site-nav;
}

.nav-container {
  max-width: 1400px;
  margin: 0 auto;
  padding: 0.75rem 2rem;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 2rem;
}

.nav-brand {
  flex-shrink: 0;
}

.nav-brand h1 {
  margin: 0;
  font-size: 1.25rem;
  color: var(--color-gray-900);
  white-space: nowrap;
}

.nav-brand a {
  text-decoration: none;
  color: inherit;
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.logo-icon {
  width: 1.75rem;
  height: 1.75rem;
}

.nav-menu {
  display: flex;
  gap: 0.5rem;
  align-items: center;
  flex: 1;
  justify-content: center;
}

.nav-link {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  text-decoration: none;
  color: var(--color-gray-500);
  font-weight: 500;
  font-size: 0.875rem;
  transition: all 0.2s;
  padding: 0.625rem 0.875rem;
  border-radius: 8px;
  white-space: nowrap;
}

/* Al pasar, solo se aclara: el color queda para la sección en la que estás */
.nav-link:hover {
  color: var(--color-gray-900);
  background: var(--color-surface-muted);
}

.nav-link.router-link-active {
  color: var(--color-accent-ink);
  background: var(--color-accent-wash);
}

.nav-signout {
  display: none;
  border: none;
  background: none;
  font-family: inherit;
  text-align: left;
  cursor: pointer;
}

.nav-icon {
  width: 1.25rem;
  height: 1.25rem;
}

.nav-actions {
  display: flex;
  align-items: center;
  gap: 1rem;
}

/* Discreto: se usa poco y no debe competir con la acción principal. El rojo aparece solo al pasar */
.btn-signout {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.5625rem 0.875rem;
  background: transparent;
  color: var(--color-gray-600);
  border: 1px solid var(--color-line);
  border-radius: 8px;
  font-family: inherit;
  font-weight: 500;
  font-size: 0.875rem;
  cursor: pointer;
  transition: color 0.2s, background 0.2s, border-color 0.2s;
  white-space: nowrap;
  flex-shrink: 0;
}

.btn-signout:hover {
  color: var(--color-error-ink);
  background: var(--color-error-wash);
  border-color: var(--color-error-tint);
}

.btn-icon {
  width: 1.25rem;
  height: 1.25rem;
}

.menu-toggle {
  display: none;
  background: none;
  border: none;
  cursor: pointer;
  padding: 0.5rem;
}

.menu-icon {
  width: 1.75rem;
  height: 1.75rem;
  color: var(--color-gray-900);
}

@media (max-width: 1024px) {
  .nav-menu {
    gap: 0.25rem;
  }

  .nav-link {
    padding: 0.5rem 0.75rem;
    font-size: 0.875rem;
  }

  .nav-brand h1 {
    font-size: 1.125rem;
  }

  .btn-signout {
    padding: 0.5rem 0.875rem;
    font-size: 0.875rem;
  }
}

@media (max-width: 768px) {
  .nav-container {
    padding: 1rem;
  }

  .menu-toggle {
    display: flex;
  }

  .nav-menu {
    position: absolute;
    top: 100%;
    left: 0;
    right: 0;
    background: var(--color-surface);
    flex-direction: column;
    padding: 1rem;
    box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1);
    transform: translateY(-100%);
    opacity: 0;
    visibility: hidden;
    pointer-events: none;
    transition: transform 0.3s, opacity 0.3s, visibility 0.3s;
  }

  .nav-menu.active {
    transform: translateY(0);
    opacity: 1;
    visibility: visible;
    pointer-events: all;
  }

  .nav-link {
    width: 100%;
    justify-content: flex-start;
  }

  .btn-signout {
    display: none;
  }

  .nav-signout {
    display: flex;
    margin-top: 0.5rem;
    border-top: 1px solid var(--color-line);
    border-radius: 0 0 8px 8px;
    color: var(--color-error-deep);
  }

  .nav-signout:hover {
    color: var(--color-error-deep);
    background: var(--color-error-wash);
  }
}
</style>
