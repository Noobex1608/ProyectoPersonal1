# Apunta

Gestor de tareas para estudiantes con herramientas de estudio asistidas por IA.

Una aplicación moderna de gestión de tareas construida con Vue 3, TypeScript, Pinia y Supabase.

## ✨ Características

- 🔐 **Autenticación**: Login y registro de usuarios con Supabase Auth
- ✅ **Gestión de Tareas**: Crear, editar, eliminar y completar tareas
- 📁 **Categorías**: Organiza tus tareas con categorías personalizadas
- 🏷️ **Etiquetas**: Agrega etiquetas para una mejor organización
- 📊 **Dashboard**: Vista general de tus tareas pendientes, completadas y vencidas
- ⏰ **Fechas límite**: Establece fechas de vencimiento para tus tareas
- 🎯 **Prioridades**: Clasifica tareas por prioridad (baja, media, alta, urgente)
- 📝 **Subtareas**: Divide tareas grandes en subtareas más pequeñas
- 🔔 **Notificaciones**: Sistema de notificaciones (configuración en perfil)
- 📱 **Responsive**: Diseño adaptable a todos los dispositivos
- 🎨 **UI Moderna**: Interfaz limpia y fácil de usar

## 🛠️ Tecnologías

- **Frontend**: Vue 3, TypeScript, Pinia, Vue Router, Vite
- **Backend**: Supabase (PostgreSQL)
- **Utilidades**: date-fns

## 🚀 Inicio Rápido

### 1. Instalar dependencias
```bash
npm install
```

### 2. Configurar Supabase

Crea un archivo `.env` en la raíz del proyecto:

```env
VITE_SUPABASE_URL=tu_supabase_url
VITE_SUPABASE_ANON_KEY=tu_supabase_anon_key
```

Las claves de Gemini y Groq **no** van en el `.env` (todo lo que empieza por `VITE_` se publica en el navegador). Se guardan como secrets de Supabase y las usa la Edge Function `ai-proxy`:

```bash
supabase secrets set GEMINI_API_KEY=tu_clave GROQ_API_KEY=tu_clave
supabase functions deploy ai-proxy
```

### 3. Ejecutar la aplicación

```bash
npm run dev
```

## 📁 Estructura del Proyecto

```
src/
├── components/          # Componentes reutilizables
├── views/              # Vistas/Páginas
├── stores/             # Stores de Pinia
├── composables/        # Composables reutilizables
├── interfaces/         # Tipos TypeScript
├── lib/                # Configuración
├── router/             # Vue Router
└── style.css           # Estilos globales
```

## 🗄️ Base de Datos

La aplicación requiere las siguientes tablas en Supabase:
- profiles, categories, todos, subtasks, tags, todo_tags, notifications
- ai_conversations, ai_messages, ai_actions (para futuras features)

## 📝 Scripts

- `npm run dev` - Modo desarrollo
- `npm run build` - Compilar para producción
- `npm run preview` - Vista previa de producción
- `npm test` - Pruebas unitarias (Vitest)
- `npm run test:e2e` - Pruebas de extremo a extremo (Playwright)

### Pruebas de extremo a extremo

Corren contra un Supabase local de verdad, en Docker, con las migraciones de
`supabase/migrations` aplicadas desde cero: login, políticas RLS, triggers y la
función `delete-account` incluidos. Cada prueba crea su propio usuario y lo borra
al terminar. Usan el Chrome instalado en el equipo.

```bash
npx supabase start   # la primera vez descarga las imágenes de Docker
npm run test:e2e
npx supabase stop    # al terminar
```

Nunca tocan el Supabase de producción: la app de pruebas se levanta con la URL y
las claves del stack local, que ganan a las del `.env`.
