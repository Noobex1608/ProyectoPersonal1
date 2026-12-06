# Apunta · app web

La app de Apunta: tareas y entregas, modo estudio con IA, gastos y avisos para estudiantes universitarios. La descripción general, el despliegue y la documentación están en el [README principal](../README.md).

**Stack**: Vue 3, TypeScript, Vite, Pinia, Vue Router y Tailwind 4; Supabase (Postgres, Auth y Edge Functions) en el backend; Vitest y Playwright para las pruebas.

## Inicio rápido

```bash
npm install
```

Crea un archivo `.env` en esta carpeta:

```env
VITE_SUPABASE_URL=https://<ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<clave anon / publishable>
```

Las claves de Gemini y Groq **no** van en el `.env` (todo lo que empieza por `VITE_` se publica en el navegador). Se guardan como secrets de Supabase y las usan las Edge Functions:

```bash
npx supabase secrets set GEMINI_API_KEY=tu_clave GROQ_API_KEY=tu_clave
npx supabase functions deploy ai-proxy
```

```bash
npm run dev
```

## Estructura

```
src/
├── components/   Componentes (auth/, expenses/, profile/, study/…) y BrandMark, el logo
├── views/        Pantallas: dashboard, tareas, estudio, gastos, categorías, perfil y acceso
├── stores/       Stores de Pinia
├── composables/  Lógica reutilizable
├── utils/        Funciones puras con sus pruebas
├── router/       Rutas y guardas de sesión
└── style.css     Tokens de diseño y estilos globales
supabase/
├── migrations/   Esquema, políticas RLS y triggers
└── functions/    Edge Functions
public/           Favicon, iconos de la app y service worker extra (push)
docs/             Documentación y el generador de iconos (brand-icons.mjs)
```

El sistema visual (colores, tipografía, componentes y logo) está en [DESIGN.md](DESIGN.md).

## Scripts

- `npm run dev`: modo desarrollo
- `npm run build`: tipos y build de producción (incluye el service worker)
- `npm run preview`: sirve `dist/` para probar la PWA
- `npm test`: pruebas unitarias (Vitest)
- `npm run typecheck`: comprobación de tipos
- `npm run test:e2e`: pruebas de extremo a extremo (Playwright)
- `node docs/brand-icons.mjs`: regenera los iconos PNG a partir del logo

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

## Derechos

© 2026 Steven Ernesto Magallanes Loor. Todos los derechos reservados. Consulta la sección «Derechos» del [README principal](../README.md#derechos).
