# Apunta

Apunta junta en un solo sitio lo que un estudiante universitario necesita durante la semana:

- **Tareas y entregas**: con prioridad, etiquetas y subtareas sugeridas por IA, y sincronización con Moodle.
- **Modo estudio**: explicación de temas, preguntas sobre tus PDFs, mapas mentales, exámenes de práctica y Pomodoro.
- **Gastos**: registro por categorías y presupuesto semanal.
- **Dashboard «Tu semana»**: junta las entregas y el presupuesto en un solo resumen.
- **Bot de Telegram**: crea tareas por texto o voz, manda recordatorios y envía un resumen semanal.

Se puede instalar como app (PWA) y abre sin conexión con lo último que se cargó.

**Stack**: Vue 3 + TypeScript + Vite + Pinia + Tailwind en el frontend; Supabase (Postgres, Auth y Edge Functions) en el backend. La IA es Gemini, con Groq de respaldo, y se llama siempre desde las Edge Functions con un límite diario por usuario.

## Estructura

```
ListaTareas/            App web (Vue) y proyecto de Supabase
  src/                  Vistas, componentes, stores y composables
  supabase/migrations/  Esquema de la base de datos
  supabase/functions/   Edge Functions: ai-proxy, ai-tutor, telegram-bot, telegram-reminders, sync-moodle
  docs/                 Documentación detallada
python-service/         Microservicio opcional de mapas mentales
```

## Ejecutarlo en local

Requisitos: Node 22 y un proyecto de Supabase con las migraciones aplicadas (ver [docs/SUPABASE_SETUP.md](ListaTareas/docs/SUPABASE_SETUP.md)).

```bash
cd ListaTareas
npm install
```

Crea `ListaTareas/.env` con:

```bash
VITE_SUPABASE_URL=https://<ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<clave anon / publishable>
# Opcional: botón «Vincular Telegram» del perfil
VITE_TELEGRAM_BOT_USERNAME=<usuario del bot>
```

Las claves de IA (`GEMINI_API_KEY`, `GROQ_API_KEY`) y la del bot no van en el frontend: son *secrets* de las Edge Functions (`npx supabase secrets set …`).

```bash
npm run dev        # servidor de desarrollo en http://localhost:5173
npm test           # pruebas (Vitest)
npm run typecheck  # comprobación de tipos
npm run build      # build de producción en dist/ (incluye el service worker)
npm run preview    # sirve dist/ para probar la PWA
```

El service worker solo se genera en el build. Para probar la instalación o el modo sin conexión, usa `npm run build && npm run preview`.

## Despliegue

- **Frontend**: Vercel; la configuración está en `ListaTareas/vercel.json`.
- **Backend**: `npx supabase db push` para la base de datos y `npx supabase functions deploy` para las funciones.
- **CI**: GitHub Actions ejecuta tipos, pruebas y build en cada push y en cada PR.

## Documentación

Toda la documentación detallada está en [`ListaTareas/docs`](ListaTareas/docs):

- [SUPABASE_SETUP.md](ListaTareas/docs/SUPABASE_SETUP.md): montar Supabase desde cero (migraciones, funciones, secrets).
- [TELEGRAM_BOT.md](ListaTareas/docs/TELEGRAM_BOT.md) y [TELEGRAM_BOT_DEPLOYMENT.md](ListaTareas/docs/TELEGRAM_BOT_DEPLOYMENT.md): el bot y su despliegue.
- [RAG_IMPLEMENTATION.md](ListaTareas/docs/RAG_IMPLEMENTATION.md): cómo funcionan las preguntas sobre PDFs.
- [c4-model.puml](ListaTareas/docs/c4-model.puml): diagrama de arquitectura (C4).
