<template>
  <section v-if="currentPlatform() === 'android'" class="card" aria-labelledby="android-title">
    <h2 id="android-title" class="card-title">Apunta para Android</h2>
    <p class="card-lead">
      Con widgets en la pantalla de inicio y recordatorios que suenan sin conexión. Entras con esta misma cuenta.
    </p>
    <div class="card-actions">
      <a class="btn btn-primary" :href="APK_URL">
        <ArrowDownTrayIcon class="btn-icon" aria-hidden="true" />
        Descargar la app
      </a>
    </div>
    <p class="card-note">
      Al abrir el archivo, Android te pedirá permiso para instalar apps desde el navegador. Necesitas Android 8 o posterior.
    </p>
  </section>
</template>

<script setup lang="ts">
import { ArrowDownTrayIcon } from '@heroicons/vue/24/outline'
import { currentPlatform } from '@/utils/device'

/** Tarjeta «Apunta para Android» del perfil, solo en Android: descarga el APK de la última versión publicada en GitHub. */

// La misma dirección que public/android.json, que es lo que mira la app para avisar de una versión nueva
const APK_URL = 'https://github.com/Noobex1608/ProyectoPersonal1/releases/latest/download/apunta.apk'
</script>

<style scoped src="./profile-ui.css"></style>
<style scoped src="./settings-card.css"></style>

<style scoped>
a.btn {
  text-decoration: none;
}
</style>
