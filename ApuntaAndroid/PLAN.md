# Apunta para Android: inventario y plan

Migración de la PWA (`../ListaTareas`) a una app nativa en Kotlin, solo Android. Se copia la estética de la PWA
(`ListaTareas/DESIGN.md` y `src/style.css` mandan) y se reutiliza el backend de Supabase tal cual.

Estados: ✅ hecho · 🔜 pendiente (con su fase) · ❓ espera una decisión · ➖ no aplica en nativo

## Inventario y equivalencia

### Acceso y cuenta

| PWA | En Android | Estado |
|---|---|---|
| Iniciar sesión (`LoginView`) con la semana de ejemplo | Igual, con supabase-kt | ✅ Fase 1 |
| Código de verificación en dos pasos al entrar (`MfaCodeForm`) | Igual | ✅ Fase 1 |
| Crear cuenta (`SignupView`) | Igual. El correo de confirmación abre la web; luego se entra en la app | ✅ Fase 1 |
| Pedir enlace de recuperación (`ForgotPasswordView`) | Igual | ✅ Fase 1 |
| Contraseña nueva desde el correo (`ResetPasswordView`) | La pantalla existe y la app acepta el enlace. Android lo abre en la app porque la web publica `assetlinks.json`; sin la app, abre la web | ✅ Fases 1 y 7 |
| Abrir la app sin red con la sesión caducada (`offlineSession`) | La sesión guardada basta para entrar; se renueva al volver la red | ✅ Fase 1 |
| Activar o quitar la verificación en dos pasos (`SecurityCard`) | Igual; el QR viene de Supabase | ✅ Fase 5 |
| Eliminar la cuenta (función `delete-account`) | Igual | ✅ Fase 5 |

### Tareas

| PWA | En Android | Estado |
|---|---|---|
| Lista agrupada por día, cuenta atrás, prioridad, categoría, subtareas, «Sin subir» | Igual | ✅ Fase 1 |
| Apuntar rápido, pestañas, búsqueda, completar, borrar, borrar completadas | Igual | ✅ Fase 1 |
| Formulario: categoría, prioridad, estado, fecha, etiquetas, recordatorios | Igual, con los selectores de fecha y hora del sistema | ✅ Fase 1 |
| Cola de cambios sin conexión (`outbox`, `offlineTodos`) y última copia visible | Igual, en archivos privados de la app | ✅ Fase 1 |
| Vibración al completar | `HapticFeedback` | ✅ Fase 1 |
| Vista de mes (`TaskCalendar`) | Igual | ✅ Fase 3 |
| Filtro por categoría | Igual; se abre desde Categorías | ✅ Fase 3 |
| Categorías: crear, editar, borrar, iconos, sin conexión | Igual. Para «Otro color», tres barras (tono, intensidad y claridad): Android no trae selector de color | ✅ Fase 3 |
| Dashboard: resumen semanal, lo siguiente, filtros, atrasadas, «Estudiar 25 min» | Igual; es la pantalla de inicio. Para editar se toca la tarjeta, así que sobra el lápiz | ✅ |
| Asistente IA (productividad, subtareas, resumen, conflictos) y botones ✨ del formulario | Igual, por `ai-proxy`. «Detallar con IA» añade a la descripción en vez de borrarla, y las etiquetas que propone se eligen | ✅ |

### Lo que no es una pantalla

| PWA | En Android | Estado |
|---|---|---|
| Recordatorios por tarea (`todos.reminders`) | **Alarma local** calculada en el teléfono: suena sin red, con la app cerrada y tras reiniciar. Lo creado en la web o por Telegram llega con la app cerrada en un minuto más o menos (mensaje silencioso de Firebase) o, si ese mensaje falla, en una hora | ✅ Fase 2 |
| Avisos automáticos por push (`push_subscriptions`, VAPID) | Por Firebase (proyecto `apunta-avisos-1608`): la tabla `device_tokens` guarda los teléfonos y `telegram-reminders` les manda el aviso de 72 h. `task-reminders` no manda avisos aquí, porque suenan en el teléfono: solo le pide que sincronice cuando cambia una tarea (`device_tokens.stale`), y así el widget se pone al día | ✅ 1.1.0 |
| **Widgets de inicio** (pedido por el usuario el 1-ene-2027) | Ver las próximas tareas y marcarlas sin abrir la app (Glance). Usa la letra del sistema: un widget no admite Figtree | ✅ Fase 2, nuevo |
| **Notificaciones con acciones** (pedido por el usuario el 1-ene-2027) | «Completar» y «Posponer 1 h» en cada recordatorio. Posponer añade el recordatorio a la tarea, así que también se ve en la web | ✅ Fase 2, nuevo |
| Accesos directos del icono: nueva tarea, apuntar gasto | `ShortcutManager` | ✅ Fases 2 y 4 |
| Compartir texto o enlaces hacia la app | `ACTION_SEND` → tarea nueva rellenada | ✅ Fase 2 |
| Compartir un PDF hacia la app | `ACTION_SEND` `application/pdf` → Estudio | ✅ |
| Número en el icono (`useAppBadge`) | Android solo pone número o punto según el lanzador y las notificaciones activas: sale con cada recordatorio, no con las tareas de hoy | ✅ parcial |
| Tema claro, oscuro o automático | Los dos temas ya están y siguen al sistema; elegirlo a mano va en Perfil | ✅ Fase 5 |
| Franja «Sin conexión» y avisos (toasts) | Igual | ✅ Fase 1 |
| Registro de errores (`client_errors`) | Igual, con las excepciones sin capturar. Las trazas salen ofuscadas: hay que guardar el `mapping.txt` de cada versión publicada | ✅ Fase 5 |
| Instalar la app, aviso de versión nueva, service worker | No hacen falta | ➖ |
| Aviso de versión nueva (`UpdatePrompt`) | La app lee `android.json` de la web al abrirse, como mucho cada hora. Avisa abajo y, tras «Luego», queda el enlace en el perfil | ✅ Fase 7 |

### Gastos

| PWA | En Android | Estado |
|---|---|---|
| Semana o mes, total, comparación, barras por día | Igual. Sin conexión se ven este mes y el anterior; los más antiguos piden red | ✅ Fase 4 |
| Apuntar, editar, borrar, sin conexión; por categoría; presupuesto semanal | Igual, pero el formulario se abre encima en vez de estar al final de la página | ✅ Fase 4 |

### Perfil e integraciones

| PWA | En Android | Estado |
|---|---|---|
| Nombre, avisos y pasos de puesta a punto | Igual. Los avisos automáticos llegan por Firebase y por Telegram; el resumen del domingo, solo por Telegram, como en la web; los recordatorios de cada tarea suenan en el teléfono | ✅ Fase 5 |
| Vincular Telegram y **retomarlo al volver** (`telegramLinkResume`, 10 min) | Igual: se guarda el código y se reabre el paso aunque el sistema cierre la app | ✅ Fase 5 |
| Moodle: URL del calendario e importación (`sync-moodle`) | Igual | ✅ Fase 5 |
| Calendario suscribible (`calendar-feed`) | Igual: copiar, o abrir en Google Calendar | ✅ Fase 5 |
| Exportar tareas y gastos en CSV | Guardar con el selector de archivos del sistema | ✅ Fase 5 |

### Estudio

| PWA | En Android | Estado |
|---|---|---|
| Pomodoro en toda la app, pantalla encendida, aviso al terminar | Notificación con cuenta atrás y Pausar, y alarma exacta al final: avisa aunque la app esté cerrada, sin servicio en primer plano | ✅ |
| Mesa de estudio y explicaciones | Igual. `ai-tutor` y `/concept-explanation` no se portan: en la PWA ninguna pantalla lleva a ellos | ✅ |
| PDF: lectura y análisis | Texto con `pdfbox-android`; el archivo se sube a `study-pdfs`. Las preguntas al PDF (RAG) no se portan: en la PWA no tienen pantalla | ✅ |
| Mapas mentales guardados (`mind_maps`) | Dibujados con Compose: plegar, acercar, explicar un concepto, PNG y copiar el código Mermaid | ✅ |
| Exámenes, resultados e historial | Igual | ✅ |
| Fórmulas y diagramas (KaTeX, Mermaid) | No hace falta vista web: la PWA no usa KaTeX y Mermaid solo dibujaba los mapas | ➖ |

## Fases

1. **Base de principio a fin** ✅: proyecto, tema, acceso completo, tareas y trabajo sin conexión.
2. **Lo que solo puede hacer una app nativa** ✅: recordatorios con alarma local, notificaciones con Completar y
   Posponer, widgets de inicio, acceso directo «Nueva tarea» y compartir texto.
3. **Organización** ✅: dashboard, categorías, filtro y vista de mes.
4. **Gastos** ✅, y sus dos enlaces del dashboard.
5. **Perfil e integraciones** ✅: Telegram, Moodle, calendario, seguridad, tema, CSV, errores y eliminar la cuenta.
6. **Estudio e IA** ✅, y «Estudiar 25 min» en el dashboard.
7. **Salida** ✅ (1.0.0, publicada el 1-ene-2027): firma, `assetlinks.json`, aviso de versión nueva y, en el perfil de la web, **un apartado para descargar la app** (pedido por el
   usuario el 1-ene-2027). Va al final porque necesita un APK firmado que ofrecer.

## Decisiones del usuario

Tomadas el 1-ene-2027:

1. **Nombre del paquete:** `apunta.apunta` (Android exige al menos un punto). Después de publicar ya no se puede
   cambiar.
2. **Distribución:** un APK que se descarga desde la web, no Play Store. Android avisa al instalarlo y las versiones
   nuevas se instalan a mano. Por eso la app puede usar `USE_EXACT_ALARM`, que Play Store revisaría.
3. **Avisos automáticos del servidor:** por Firebase. La clave del servidor es el secreto `FIREBASE_SERVICE_ACCOUNT`.
4. **Enlaces del correo:** se publicará `assetlinks.json` en la web con la firma definitiva, avisando antes de subirlo.
5. **La PWA no se retira.**

Tomadas por defecto, y fáciles de discutir: Jetpack Compose (es lo que Google recomienda hoy) y Android 8.0 o
posterior (API 26), que da las fechas modernas de Java y los iconos adaptables sin código de compatibilidad.

## Lo que dependía de la web

- **Claves:** la app solo lleva la URL y la clave pública de Supabase, las mismas que ya publica la PWA. Las de IA y
  la `service_role` siguen en el servidor.
- **Cerrar sesión** cierra también las demás sesiones de la cuenta, igual que en la PWA.
- **`site_url`** de Supabase sigue apuntando a la web: no hay que tocar nada en producción para la fase 1.

## Qué se probó de la fase 1 (1-ene-2027)

En un emulador con Android 16, contra el Supabase **local** (nunca el de producción):

- Entrar con contraseña buena y mala, verificación en dos pasos, crear cuenta, pedir el enlace de recuperación,
  contraseña nueva (también con dos pasos y con el enlace ya usado), cerrar sesión y volver a abrir la app.
- Tareas: apuntar, crear con fecha, editar con etiqueta y recordatorios, completar, borrar una y borrar las completadas.
- Sin conexión: abrir con la sesión caducada, crear, editar y borrar, cerrar la app y subirlo todo al volver la red.
- Comparación con la PWA a tamaño de móvil (entrada, lista y formulario), tema oscuro y letra al 150 %.
- La versión minimizada (R8): entrar con dos pasos, cargar y crear. 11 pruebas unitarias.

Sin probar: un teléfono real, Android anterior al 16, TalkBack, la vibración, el Supabase de producción y el aviso de
«confirma tu correo» (el Supabase local confirma las cuentas solo).

## Qué se probó de la fase 2 (1-ene-2027)

En el mismo emulador y contra el Supabase **local**:

- Recordatorios: la alarma exacta suena con el proceso muerto y sin red, y sigue puesta tras reiniciar sin abrir la app.
  Cerrar sesión la quita.
- Notificación: tocarla abre la tarea; «Posponer 1 h» sin red se guarda y se sube al volver; «Completar» con el proceso
  muerto llega al servidor en unos 2 s.
- Sincronización de fondo: una tarea creada fuera de la app pone su alarma (trabajo lanzado a mano, no se esperó la hora).
- Widget: añadirlo, marcar, abrir una tarea, tarea nueva, desplazarlo, tema oscuro y sin sesión.
- Acceso directo, compartir texto, y el permiso de notificaciones aceptado y denegado dos veces (lleva a Ajustes).
- Widget, reinicio, sincronización, acceso directo y permiso se probaron en la versión minimizada (R8); la alarma, los
  botones del aviso y compartir, en la normal. 15 pruebas unitarias.

Sin probar: un teléfono real (algunas marcas, como Xiaomi o Huawei, frenan las apps en segundo plano y pueden retrasar
avisos), Android anterior al 16, compartir desde el menú de otra app y el widget en otros lanzadores.

## Qué se probó de la fase 3 (1-ene-2027)

En el mismo emulador y contra el Supabase **local**:

- Categorías: crear, crear con un color propio, las sugeridas de un toque, editar, borrar (sus tareas se quedan), nombre
  vacío y Atrás con el editor abierto.
- Sin conexión: crear una categoría, cambiarle nombre, color e icono, apuntarle una tarea y borrar otra categoría; al
  volver la red todo llegó al servidor, la categoría antes que su tarea.
- Filtro por categoría, vista de mes (día y semana cargados, cambiar de mes, «Hoy», añadir en un día) y que se recuerde.
- Dashboard: resumen con gastos y presupuesto, «Ya la hice» y los contadores por plazo.
- Android cerrando la pantalla con el editor a medias, compartir un texto estando en otra sección y cerrar sesión.
- Comparación con la PWA a tamaño de móvil, tema oscuro y letra al 150 %. Estos dos, las sugeridas, compartir y cerrar
  sesión se vieron en la versión minimizada (R8); el resto, en la normal. 21 pruebas unitarias.

Sin probar: un teléfono real, Android anterior al 16, TalkBack y el dashboard con presupuesto pasado o sin él (esos
textos solo los cubren en parte las pruebas unitarias). Si una categoría se borra en la web mientras se edita sin conexión en el teléfono,
al volver la red se crea otra vez, sin sus tareas.

## Qué se probó de la fase 4 (1-ene-2027)

En el mismo emulador y contra el Supabase **local**:

- Apuntar (con coma decimal e importe vacío), editar un gasto del bot sin que pierda su origen ni su hora, cambiarle el
  día a otro y quitar el presupuesto.
- Sin conexión: apuntar, editar, borrar y cambiar el presupuesto; cerrar la app a la fuerza y volver a abrirla; al volver
  la red todo llegó al servidor.
- Semana y mes, periodos anteriores, un mes antiguo sin red, filtro por categoría, y presupuesto holgado, al 86 % y pasado.
- «Ver gastos», «Pon un presupuesto semanal» y la pantalla que abre el acceso directo «Apuntar gasto».
- Comparación con la PWA, tema oscuro y letra al 150 %. Estos dos, el filtro, el cambio de día, quitar el presupuesto y el
  mes sin red se vieron en la versión minimizada (R8); el resto, en la normal. 26 pruebas unitarias.

Sin probar: un teléfono real, Android anterior al 16, TalkBack y pulsar el acceso directo desde el icono (sí está
registrado y su pantalla se abrió con la misma orden). Si un gasto se borra en la web o en el bot mientras se edita sin
conexión en el teléfono, al volver la red se crea otra vez.

## Qué se probó de la fase 5 (1-ene-2027)

En el mismo emulador y contra el Supabase **local**, con sus funciones reales (`sync-moodle`, `calendar-feed`, `delete-account`):

- Telegram: código, cierre de la app a la fuerza y vuelta al mismo paso, vinculación detectada sola y desvincular. El bot se
  simuló escribiendo en la base de datos local.
- Moodle: dirección no válida, 102 entregas de un calendario público, repetir sin duplicar y desconectar.
- Calendario: crear, leerlo con las entregas dentro, cambiarlo (el anterior da 404) y quitarlo.
- Dos pasos: el QR se leyó con un lector, el alta sigue tras cerrar la app, código malo, activar, entrar con código y desactivar.
- CSV guardado con el selector del sistema y abierto; nombre; avisos; tema; estados sin conexión; eliminar la cuenta.
- CSV de gastos, registro de errores (con un cierre forzado) y letra al 150 %.

Sin probar: el bot de Telegram de verdad, una app autenticadora real y añadir el enlace en Google Calendar.

## Qué se probó de la fase 6 (1-ene-2027)

En el mismo emulador y contra el Supabase **local**. **Las respuestas de la IA fueron simuladas**: en local no hay claves, así
que un servidor de prueba contestó en lugar de `ai-proxy`. El formato de las peticiones se contrastó con el código de la función.

- Explicación, los avisos de límite diario, saturación, caída y respuesta ilegible, y el paso a Gemini cuando Groq responde mal.
- Mapa: crear, guardar, plegar, PNG. La PWA abre el mapa y el examen hechos en Android.
- PDF compartido desde otra app: bueno (se analiza y se sube), escaneado, falso y de más de 5 MB.
- Examen completo con nota y revisión.
- Pomodoro: notificación con cuenta atrás, y aviso de fin con la app cerrada.
- Las cuatro herramientas del asistente y los tres botones ✨ del formulario.
- Sin conexión, tema oscuro, letra al 150 %, examen sin tiempo (se corrige solo) y cerrar sesión con un Pomodoro a medias.
- Con la versión minificada: explicación, PDF, examen, mapa y el registro de errores de la fase 5.

Sin probar: la IA real, un PDF con contraseña y los gestos de pellizco del mapa.

Diferencias con la PWA: el mapa se dibuja como árbol de izquierda a derecha, no en círculo, porque se lee mejor en vertical; y
«Enviar y corregir» está al final del examen en vez de fijo abajo.

## Qué se probó de la fase 7 (1-ene-2027)

- APK firmado: su huella es la de `assetlinks.json`, se instala y se abre. Pruebas unitarias de las dos apps.
- Aviso de versión nueva con un `android.json` de prueba: barra, «Luego», enlace del perfil y abrir el navegador.
- Web: la descarga sale en Android, y no en ordenador ni en iPhone (lo pidió el usuario). Todas las pruebas e2e.

Ya publicada: el APK descargado de GitHub se instala, y Android verifica el dominio y abre en la app el enlace de recuperación.

Sin probar: un teléfono físico, instalar una versión encima de otra y un correo de recuperación real.

## Qué se probó de Firebase (1-ene-2027)

Con el Supabase **local** y el Firebase real, en el emulador: registro al entrar, aviso de 72 h con la app cerrada, «Completar»
desde el aviso, y que al cerrar sesión el servidor borre el teléfono y no dé la tarea por avisada. En la base de datos: un teléfono
solo avisa a la última cuenta, y nadie puede leer la tabla ni registrarse sin sesión o sin el segundo paso.

En producción, el aviso llegó al teléfono del usuario con la 1.1.0. Sin probar: un teléfono sin los servicios de Google; ahí, el perfil dice que los avisos no llegan.

## Publicar una versión

La firma está en `C:\Users\vindi\Documents\Apunta-firma`, fuera del repositorio; `local.properties` la señala con
`signing.properties=…`. **Sin esa carpeta no se pueden publicar actualizaciones**: hay que tener una copia aparte.

1. Subir `versionCode` y `versionName` en `app/build.gradle.kts`.
2. `./gradlew testDebugUnitTest assembleRelease`, y guardar `app/build/outputs/mapping/release/mapping.txt` con la firma.
3. Crear la versión en GitHub con `app-release.apk` adjunto y llamado `apunta.apk`. Tiene que ser la más reciente del
   repositorio: la descarga usa `releases/latest`.
4. Después, y no antes, poner la misma versión en `ListaTareas/public/android.json` y subir la web: es lo que avisa a los
   teléfonos.

## Compilar

Hace falta JDK 21 (`JAVA_HOME`), el SDK de Android en `local.properties` y `app/google-services.json`, que se baja de Firebase. La URL y la clave pública salen de
`../ListaTareas/.env`; para usar el Supabase local desde el emulador:

`./gradlew assembleDebug -PsupabaseUrl=http://10.0.2.2:54321 -PsupabaseAnonKey=<clave pública local>`
