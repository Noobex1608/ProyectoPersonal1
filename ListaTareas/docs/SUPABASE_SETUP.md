# Montar el proyecto de Supabase desde cero

Guía para crear un proyecto nuevo de Supabase con todo lo que necesita la app.
Todos los comandos se ejecutan desde la carpeta `ListaTareas/`.

## 1. Crear el proyecto

1. En el dashboard de Supabase, crea un proyecto nuevo y guarda la contraseña de la base de datos.
2. Copia el **Project ref** (el identificador de la URL `https://<ref>.supabase.co`).
3. En **Project Settings → API**, copia la URL y la clave `anon` / *publishable*.

## 2. Instalar el CLI y enlazar el proyecto

```bash
npx supabase login
npx supabase link --project-ref <ref>
```

## 3. Crear la base de datos

```bash
npx supabase db push
```

Aplica en orden todas las migraciones de `supabase/migrations/`:

| Migración | Qué crea |
|---|---|
| `20261204133931_base_schema.sql` | Tablas base (profiles, todos, categories, subtasks, tags, notifications, ai_*), RLS y el trigger que crea el perfil al registrarse |
| `20261204133932_add_moodle_columns.sql` | Columnas para Moodle |
| `20261204134017_add_study_mode.sql` | Modo estudio: sesiones, exámenes y resultados |
| `20261204134018_add_vector_embeddings.sql` | pgvector y `pdf_chunks` para RAG |
| `20260117_*` | Integración con Telegram |
| `20261204134024_security_fixes.sql` | RLS en `telegram_link_codes` y vistas con `security_invoker` |

## 4. Configurar los secrets de las Edge Functions

```bash
npx supabase secrets set \
  GEMINI_API_KEY=... \
  GROQ_API_KEY=... \
  TELEGRAM_BOT_TOKEN=... \
  TELEGRAM_WEBHOOK_SECRET=<cadena aleatoria larga> \
  APP_URL=https://<tu-app>.vercel.app
```

Opcionales:
- `GEMINI_MODEL` cambia el modelo que usa `ai-tutor` (por defecto `gemini-2.5-flash`).
- `APP_TIMEZONE` es la zona horaria en que `telegram-reminders` muestra las fechas límite y en la que se reinicia el límite diario de IA (por ejemplo `America/Bogota`; por defecto `UTC`).
- `ALLOWED_ORIGINS` limita qué webs pueden llamar a `ai-proxy`, `ai-tutor` y `sync-moodle` desde el navegador, separadas por comas (por ejemplo `https://<tu-app>.vercel.app`). `localhost` siempre se acepta. **Configúralo en producción**: sin él se acepta cualquier origen.
- `AI_DAILY_LIMIT` es el número de peticiones de IA (texto e imagen) por usuario y día; por defecto `60`. Lo comparten la web, el tutor y el bot de Telegram (en el bot cuenta un mensaje).
- `AI_DAILY_EMBED_LIMIT` es el número de embeddings por usuario y día; por defecto `1500`. Cada PDF del Modo Estudio genera uno por fragmento de unas 1000 letras.

El consumo se guarda en la tabla `ai_usage` (migración `20261205174825_ai_daily_quota.sql`). Para ver quién usa más IA hoy:

```sql
SELECT user_id, kind, calls FROM ai_usage WHERE day = current_date ORDER BY calls DESC;
```

- `FIREBASE_SERVICE_ACCOUNT` es el JSON de la cuenta de servicio de Firebase, entero. Con él, `telegram-reminders` avisa también en la app de Android (tabla `device_tokens`).

`SUPABASE_URL`, `SUPABASE_ANON_KEY` y `SUPABASE_SERVICE_ROLE_KEY` los inyecta Supabase automáticamente.

## 5. Desplegar las Edge Functions

```bash
npx supabase functions deploy ai-proxy
npx supabase functions deploy ai-tutor
npx supabase functions deploy sync-moodle
npx supabase functions deploy telegram-reminders
npx supabase functions deploy task-reminders
npx supabase functions deploy telegram-bot --no-verify-jwt
```

Los nombres deben coincidir con los que usa el frontend (`ai-proxy`, `ai-tutor`, `sync-moodle`).

- `telegram-bot` va **sin** verificación de JWT porque lo llama Telegram; se protege con `TELEGRAM_WEBHOOK_SECRET`.
- `telegram-reminders` envía por Telegram los avisos de tareas urgentes que vencen en 72 h. Solo acepta
  llamadas con la service role key (la clave `service_role` en formato JWT, de
  *Project Settings → API → Legacy API keys*), que es la que usa el cron del paso 7. Solo avisa a usuarios
  con Telegram vinculado y las notificaciones activadas.
- `task-reminders` manda los recordatorios que cada usuario eligió para sus tareas («Recordarme» en el
  formulario) como notificación push y, si tiene el bot vinculado, por Telegram. También solo acepta la
  service role key; la llama cada minuto el cron del paso 7. Las tareas con recordatorios propios no
  reciben el aviso automático de 72 h.

## 6. Registrar el webhook de Telegram

```bash
curl "https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/setWebhook" \
  -d "url=https://<ref>.supabase.co/functions/v1/telegram-bot" \
  -d "secret_token=<TELEGRAM_WEBHOOK_SECRET>"
```

## 7. Aviso de tareas urgentes cada hora (sin GitHub Actions)

En el **SQL Editor** del dashboard, guarda la service role key en Vault y programa la llamada con `pg_cron`:

`timeout_milliseconds` evita que `pg_net` corte la llamada a los 5 s (su límite por defecto) si la función tarda en arrancar.
Las funciones comprueban que la clave sea de rol `service_role` preguntándole a Auth (`_shared/cronAuth.ts`), así que vale
tanto la `service_role` en formato JWT como una clave secreta nueva (`sb_secret_…`).

```sql
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

SELECT vault.create_secret('<SERVICE_ROLE_KEY>', 'service_role_key');

SELECT cron.schedule(
  'check-urgent-tasks',
  '0 * * * *',
  $$
  SELECT net.http_post(
    url := 'https://<ref>.supabase.co/functions/v1/telegram-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'service_role_key')
    ),
    timeout_milliseconds := 30000
  );
  $$
);
```

El resumen semanal de gastos y entregas sale el domingo a las 20:00 (hora de Ecuador, UTC-5, es decir, el lunes a la 01:00 UTC). Usa la misma función con otro cuerpo:

```sql
SELECT cron.schedule(
  'weekly-expense-summary',
  '0 1 * * 1',
  $$
  SELECT net.http_post(
    url := 'https://<ref>.supabase.co/functions/v1/telegram-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'service_role_key')
    ),
    body := '{"job": "weekly-summary"}'::jsonb,
    timeout_milliseconds := 30000
  );
  $$
);
```

Los recordatorios elegidos por tarea se revisan **cada minuto** (si no, uno de las 15:40 podría llegar a las 16:00):

```sql
SELECT cron.schedule(
  'task-reminders',
  '* * * * *',
  $$
  SELECT net.http_post(
    url := 'https://<ref>.supabase.co/functions/v1/task-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'service_role_key')
    ),
    timeout_milliseconds := 30000
  );
  $$
);
```

## 8. Conectar el frontend

En `.env` (local) y en las variables de entorno de Vercel:

```env
VITE_SUPABASE_URL=https://<ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon / publishable key>
```

Borra `VITE_GEMINI_API_KEY` y `VITE_GROQ_API_KEY` si siguen ahí: ahora viven en los secrets del paso 4.

## 9. Auth

En **Authentication → URL Configuration**, pon como *Site URL* la URL de Vercel y añade
`http://localhost:5173` a las *Redirect URLs* para desarrollo.

### Correos de cuenta

Las plantillas están en `supabase/templates/`. Para aplicarlas, en **Authentication → Emails → Templates**:

| Plantilla de Supabase | Asunto | Archivo |
|---|---|---|
| Confirm signup | `Confirma tu cuenta en Apunta` | `confirmacion.html` |
| Reset password | `Crea una contraseña nueva en Apunta` | `recuperar-contrasena.html` |

Pega el HTML completo en el cuerpo de cada una. El saludo usa el nombre que el usuario escribió al
registrarse (`{{ .Data.full_name }}`) y, si no hay, saluda sin nombre.

El servidor de correo que trae Supabase solo envía unos pocos correos por hora y solo a
direcciones del equipo del proyecto. Para usuarios reales hay que configurar un SMTP propio en
**Authentication → Emails → SMTP Settings** (por ejemplo Resend o Brevo, que tienen plan gratuito).

## Nota: pausa por inactividad

En el plan gratuito, Supabase pausa los proyectos tras un periodo sin actividad. Si no usas la app
durante semanas, entra al dashboard de vez en cuando o restaura el proyecto cuando se pause.
