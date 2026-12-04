/**
 * Webhook del bot de Telegram de Apunta.
 *
 * - /start CODIGO y /link CODIGO vinculan la cuenta con un código temporal.
 * - Un mensaje de texto o un audio (nota de voz o archivo) se convierte en una o varias
 *   tareas, con su categoría si encaja; los audios se transcriben antes con Groq Whisper.
 * - Una foto (pizarra, programa de la asignatura, calendario) se lee con Gemini y sus
 *   entregas se convierten en tareas.
 * - Las preguntas («¿qué tengo el jueves?», «¿cuánto me queda de Cálculo?») se responden
 *   con la lista de tareas que encajan.
 * - Cada tarea creada llega con botones para corregir título, fecha y prioridad, o deshacerla.
 * - /hoy y /semana listan lo pendiente con un botón para marcar cada tarea como hecha.
 * - Responder a la tarjeta de una tarea («pásala al viernes y ponla urgente») la corrige.
 * - Un PDF se guarda como apunte (Storage study-pdfs + study_sessions); sus fechas se
 *   apuntan como tareas. Después se le puede preguntar y /quiz genera encuestas de repaso.
 *
 * Telegram reenvía la misma actualización mientras el webhook no responda 200,
 * así que esta función SIEMPRE responde 200 a una petición autenticada: los
 * fallos se le cuentan al usuario por el chat y se registran en los logs.
 *
 * Secrets: TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET, GROQ_API_KEY, GEMINI_API_KEY,
 * APP_TIMEZONE (opcional, por defecto UTC), APP_URL (opcional).
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const TELEGRAM_BOT_TOKEN = Deno.env.get('TELEGRAM_BOT_TOKEN') ?? ''
const TELEGRAM_WEBHOOK_SECRET = Deno.env.get('TELEGRAM_WEBHOOK_SECRET') ?? ''
const GROQ_API_KEY = Deno.env.get('GROQ_API_KEY') ?? ''
const GEMINI_API_KEY = Deno.env.get('GEMINI_API_KEY') ?? ''
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const APP_TIMEZONE = Deno.env.get('APP_TIMEZONE') ?? 'UTC'
const APP_URL = (Deno.env.get('APP_URL') ?? '').replace(/\/$/, '')

// Se prueban en orden; si el primero no está disponible se usa el siguiente.
// Groq retiró los modelos Llama 3.x en agosto de 2026.
const GROQ_CHAT_MODELS = ['openai/gpt-oss-120b', 'openai/gpt-oss-20b']
const WHISPER_MODEL = 'whisper-large-v3'
const GEMINI_MODEL = 'gemini-2.5-flash'

// Telegram corta el webhook si tarda demasiado; los audios largos no compensan
const MAX_AUDIO_SECONDS = 120
const MAX_TEXT_CHARS = 1000
const MAX_LIST_ITEMS = 15
const MAX_TASKS_PER_MESSAGE = 10
// Gemini acepta la imagen en línea hasta ~20 MB; las fotos de Telegram pesan mucho menos
const MAX_PHOTO_BYTES = 8 * 1024 * 1024
// Gemini acepta ~20 MB por petición y el PDF viaja en base64 (+33 %)
const MAX_PDF_BYTES = 14 * 1024 * 1024
const MAX_GEMINI_INLINE_BYTES = 14 * 1024 * 1024
const MAX_NOTES_PER_ANSWER = 3
const QUIZ_QUESTIONS = 5
const STUDY_BUCKET = 'study-pdfs'

// En Supabase la función puede seguir trabajando después de responder a Telegram
declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void }

const TODO_SELECT = 'id, user_id, title, description, due_date, priority, status, category_id, category:categories(name)'

// Enlace oculto en el mensaje de «escribe el nuevo título»: al responderlo, Telegram
// devuelve ese mensaje con sus enlaces y de ahí se saca qué tarea se está editando.
const EDIT_LINK_BASE = `${APP_URL || 'https://example.com'}/todos?editar=`

type Priority = 'low' | 'medium' | 'high' | 'urgent'
const PRIORITIES: Priority[] = ['low', 'medium', 'high', 'urgent']
const PRIORITY_LABEL: Record<Priority, string> = {
  low: 'Baja',
  medium: 'Media',
  high: 'Alta',
  urgent: 'Urgente'
}

interface TelegramAudio {
  file_id: string
  duration: number
  mime_type?: string
}

interface TelegramPhotoSize {
  file_id: string
  width: number
  height: number
  file_size?: number
}

interface TelegramDocument {
  file_id: string
  file_name?: string
  mime_type?: string
  file_size?: number
}

interface TelegramEntity {
  type: string
  url?: string
}

interface TelegramMessage {
  message_id: number
  from?: { id: number; first_name: string; username?: string; is_bot?: boolean }
  chat: { id: number; type: string }
  text?: string
  entities?: TelegramEntity[]
  voice?: TelegramAudio
  audio?: TelegramAudio
  photo?: TelegramPhotoSize[]
  document?: TelegramDocument
  caption?: string
  reply_to_message?: TelegramMessage
  reply_markup?: { inline_keyboard?: InlineKeyboard }
}

interface TelegramCallbackQuery {
  id: string
  from: { id: number }
  message?: TelegramMessage
  data?: string
}

interface TelegramUpdate {
  update_id: number
  message?: TelegramMessage
  callback_query?: TelegramCallbackQuery
}

interface ExtractedTask {
  title: string
  description: string | null
  due_day: string | null
  priority: Priority
  category_id: string | null
}

interface ExtractedQuestion {
  from: string | null
  to: string | null
  category_id: string | null
  search: string | null
  label: string | null
}

type Extraction =
  | { intent: 'tasks'; tasks: ExtractedTask[] }
  | { intent: 'question'; question: ExtractedQuestion }
  | { intent: 'study'; study: { query: string; document_id: string | null } }
  | { intent: 'other' }

interface CategoryRef {
  id: string
  name: string
}

interface TodoRow {
  id: string
  user_id: string
  title: string
  description: string | null
  due_date: string | null
  priority: Priority
  status: string
  category_id: string | null
  category?: { name: string } | null
}

type TaskChanges = Partial<Pick<TodoRow, 'title' | 'due_date' | 'priority' | 'category_id' | 'status'>> & {
  completed_at?: string | null
}

type InlineKeyboard = { text: string; callback_data: string }[][]
type ReplyMarkup = { inline_keyboard: InlineKeyboard } | { force_reply: true; input_field_placeholder?: string }

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)

const ok = () =>
  new Response(JSON.stringify({ ok: true }), {
    headers: { 'Content-Type': 'application/json' }
  })

// Una vez por instancia: menú de comandos y webhook preparado para los botones
let setupPromise: Promise<void> | null = null

async function setupBot() {
  try {
    await telegram('setMyCommands', {
      commands: [
        { command: 'hoy', description: 'Lo que vence hoy y lo atrasado' },
        { command: 'semana', description: 'Lo que vence en los próximos 7 días' },
        { command: 'apuntes', description: 'Tus PDFs guardados' },
        { command: 'quiz', description: 'Repasar con preguntas tipo test' },
        { command: 'help', description: 'Cómo usar el bot' },
        { command: 'link', description: 'Vincular tu cuenta con un código' }
      ]
    })
    // Si el webhook se registró solo para mensajes, los botones nunca llegarían
    const info = await telegram('getWebhookInfo', {})
    const allowed: string[] | undefined = info?.allowed_updates
    if (info?.url && allowed && allowed.length > 0 && !allowed.includes('callback_query')) {
      await telegram('setWebhook', {
        url: info.url,
        secret_token: TELEGRAM_WEBHOOK_SECRET,
        allowed_updates: [...new Set([...allowed, 'message', 'callback_query'])]
      })
      console.log('Webhook actualizado para recibir botones')
    }
  } catch (error) {
    console.error('Configuración inicial del bot falló:', error)
  }
}

Deno.serve(async (req) => {
  if (!TELEGRAM_WEBHOOK_SECRET || req.headers.get('X-Telegram-Bot-Api-Secret-Token') !== TELEGRAM_WEBHOOK_SECRET) {
    return new Response('Unauthorized', { status: 401 })
  }

  let update: TelegramUpdate
  try {
    update = await req.json()
  } catch {
    return ok()
  }

  setupPromise ??= setupBot()
  await setupPromise

  if (update.callback_query) {
    await inBackground(handleCallback(update.callback_query))
    return ok()
  }

  const message = update.message
  // Solo chats privados: en un grupo cualquiera podría crear tareas en tu cuenta
  if (!message || !message.from || message.chat.type !== 'private') return ok()

  await inBackground((async () => {
    try {
      await handleMessage(message)
    } catch (error) {
      console.error(`Error procesando la actualización ${update.update_id}:`, error)
      await sendTelegramMessage(
        message.chat.id,
        '😕 No pude procesar ese mensaje. Inténtalo de nuevo en un momento; si sigue fallando, crea la tarea desde la app.'
      )
    }
  })())
  return ok()
})

// Leer un PDF puede tardar más de lo que Telegram espera; si no responde a tiempo,
// reenvía el mensaje y se procesaría dos veces. Se responde ya y se sigue trabajando.
function inBackground(task: Promise<void>): Promise<void> {
  if (typeof EdgeRuntime !== 'undefined') {
    EdgeRuntime.waitUntil(task)
    return Promise.resolve()
  }
  return task
}

async function handleMessage(message: TelegramMessage) {
  const chatId = message.chat.id
  const telegramUserId = message.from!.id
  const text = message.text?.trim() ?? ''
  const command = text.startsWith('/') ? text.split(/\s+/)[0].split('@')[0].toLowerCase() : ''

  if (command === '/start') {
    const code = text.split(/\s+/)[1]
    if (code) {
      // El deep link trae un código temporal (igual que /link), nunca un ID de usuario
      await linkWithCode(code, telegramUserId, chatId)
      return
    }
    await sendTelegramMessage(chatId, [
      '👋 ¡Hola! Soy el asistente de <b>Apunta</b>.',
      '',
      'Para vincular tu cuenta:',
      '1. Abre Apunta y entra a tu Perfil',
      '2. Pulsa «Vincular con Telegram»',
      '3. Sigue las instrucciones',
      '',
      'Después podrás crear tareas escribiéndome o con notas de voz 🎤'
    ].join('\n'))
    return
  }

  if (command === '/help' || command === '/ayuda') {
    await sendTelegramMessage(chatId, [
      '📖 <b>Ayuda</b>',
      '',
      '<b>Crear tareas</b>',
      'Escríbeme o mándame una nota de voz 🎤, por ejemplo:',
      '• «Entregar el informe de física el viernes»',
      '• «Examen de cálculo mañana y exposición de historia el martes»',
      '📷 O mándame una foto de la pizarra o del programa de la asignatura.',
      'Si algo no sale bien, corrígelo con los botones o respondiendo a la tarea: «pásala al viernes y ponla urgente».',
      '',
      '<b>Preguntar</b>',
      '• «¿Qué tengo el jueves?»',
      '• «¿Cuánto me queda de Cálculo?»',
      '',
      '<b>Estudiar</b>',
      '📄 Mándame un PDF y lo guardo en tus apuntes; si trae fechas, las apunto.',
      '• «¿Qué es una derivada según mis apuntes?»',
      '/quiz: preguntas tipo test del último PDF, o <code>/quiz tema</code>',
      '/apuntes: tus PDFs guardados',
      '',
      '<b>Ver lo pendiente</b>',
      '/hoy: lo que vence hoy y lo atrasado',
      '/semana: lo que vence en los próximos 7 días',
      '',
      '<b>Vincular cuenta</b>',
      'Usa el enlace desde tu Perfil en Apunta o envía <code>/link CODIGO</code>'
    ].join('\n'))
    return
  }

  if (command === '/link') {
    const code = text.split(/\s+/)[1]
    if (!code) {
      await sendTelegramMessage(chatId, 'Envía el código así: <code>/link 123456</code>')
      return
    }
    await linkWithCode(code, telegramUserId, chatId)
    return
  }

  const profileId = await findProfileId(telegramUserId)
  if (!profileId) {
    await sendTelegramMessage(chatId, '🔗 Aún no has vinculado tu cuenta. Hazlo desde tu Perfil en Apunta o envía /help para ver cómo.')
    return
  }

  if (command === '/hoy' || command === '/semana') {
    const scope = command === '/hoy' ? 'h' : 'w'
    const view = await renderTaskList(profileId, scope)
    await sendTelegramMessage(chatId, view.text, view.markup)
    return
  }

  if (command === '/apuntes') {
    await listNotes(chatId, profileId)
    return
  }

  if (command === '/quiz') {
    const topic = truncate(text.split(/\s+/).slice(1).join(' '), 100)
    // «/quiz historia» busca primero un PDF con ese nombre
    const documents = topic ? await listDocuments(profileId) : []
    const match = documents.find(d => d.name.toLowerCase().includes(topic.toLowerCase()))
    await runQuiz(chatId, profileId, { topic: match ? null : topic || null, document_id: match?.id ?? null })
    return
  }

  if (command) {
    await sendTelegramMessage(chatId, 'No conozco ese comando. Envía /help para ver lo que puedo hacer.')
    return
  }

  // Respuesta al «escribe el nuevo título» de una tarea
  const editingId = editTargetFrom(message.reply_to_message)
  if (editingId && text) {
    await applyTitleEdit(chatId, profileId, editingId, text)
    return
  }

  // Respuesta a la tarjeta de una tarea: «pásala al viernes y ponla urgente»
  const cardId = cardTaskFrom(message.reply_to_message)
  if (cardId && text) {
    await applyNaturalEdit(chatId, profileId, cardId, text)
    return
  }

  if (message.document?.mime_type === 'application/pdf') {
    await handlePdf(chatId, profileId, message.document, message.caption?.trim() ?? '')
    return
  }

  const photo = pickPhoto(message)
  const audio = message.voice ?? message.audio
  if (!photo && !audio && !text) {
    await sendTelegramMessage(chatId, '✍️ Escríbeme la tarea, mándame una nota de voz o una foto de la pizarra o del programa de la asignatura.')
    return
  }

  const categories = await listCategories(profileId)
  let extraction: Extraction
  let progressId: number | null

  if (photo) {
    if (!GEMINI_API_KEY) {
      await sendTelegramMessage(chatId, '📷 Todavía no puedo leer fotos. Escríbeme la tarea o mándame una nota de voz.')
      return
    }
    if (photo.size !== undefined && photo.size > MAX_PHOTO_BYTES) {
      await sendTelegramMessage(chatId, '📷 La imagen pesa demasiado. Envíala como foto (no como archivo) o recórtala.')
      return
    }
    progressId = await sendTelegramMessage(chatId, '⏳ Leyendo la foto…')
    const image = await downloadTelegramFile(photo.fileId)
    extraction = await extractFromImage(image, photo.mimeType, message.caption?.trim() ?? '', categories)
  } else {
    let source: string
    if (audio) {
      if (audio.duration > MAX_AUDIO_SECONDS) {
        await sendTelegramMessage(chatId, `⏱️ El audio es muy largo. Envía uno de menos de ${MAX_AUDIO_SECONDS / 60} minutos.`)
        return
      }
      progressId = await sendTelegramMessage(chatId, '⏳ Escuchando tu audio…')
      const audioFile = await downloadTelegramFile(audio.file_id)
      source = (await transcribeWithGroq(audioFile, audio.mime_type)).trim()
      if (!source) {
        await editOrSend(chatId, progressId, '🤔 No entendí nada en el audio. ¿Puedes repetirlo hablando un poco más claro?')
        return
      }
      await editOrSend(chatId, progressId, `⏳ Pensando…\n\n<i>«${escapeHtml(source)}»</i>`)
    } else {
      if (text.length > MAX_TEXT_CHARS) {
        await sendTelegramMessage(chatId, '✂️ Ese mensaje es muy largo. Escríbelo en unas pocas frases.')
        return
      }
      source = text
      progressId = await sendTelegramMessage(chatId, '⏳ Pensando…')
    }
    extraction = await extractFromText(source, categories, await listDocuments(profileId))
  }

  if (extraction.intent === 'question') {
    const view = await renderQuestion(profileId, extraction.question, categories)
    await editOrSend(chatId, progressId, view.text, view.markup)
    return
  }

  if (extraction.intent === 'study') {
    await answerFromNotes(chatId, progressId, profileId, extraction.study)
    return
  }

  if (extraction.intent === 'other' || extraction.tasks.length === 0) {
    await editOrSend(chatId, progressId, photo
      ? '🤔 No encontré tareas ni fechas de entrega en la foto. Prueba con una imagen más nítida o escríbeme la tarea.'
      : [
          '🤔 No parece una tarea, así que no he creado nada.',
          '',
          'Prueba con «Entregar el informe de física el viernes», pregúntame «¿qué tengo el jueves?» o usa /hoy.'
        ].join('\n'))
    return
  }

  const created = await createTasks(profileId, extraction.tasks)
  if (created.length === 0) {
    await editOrSend(chatId, progressId, '😕 No pude guardar las tareas. Inténtalo de nuevo en un momento.')
    return
  }

  if (created.length === 1) {
    await editOrSend(chatId, progressId, taskCardText(created[0], 'created'), mainKeyboard(created[0].id))
  } else {
    await editOrSend(chatId, progressId, batchText(created), batchKeyboard(created))
  }
}

// Foto de Telegram (la mayor que no pase del límite) o imagen enviada como archivo
function pickPhoto(message: TelegramMessage): { fileId: string; mimeType: string; size?: number } | null {
  if (message.photo?.length) {
    const sizes = [...message.photo].sort((a, b) => b.width * b.height - a.width * a.height)
    const best = sizes.find(p => (p.file_size ?? 0) <= MAX_PHOTO_BYTES) ?? sizes[sizes.length - 1]
    return { fileId: best.file_id, mimeType: 'image/jpeg', size: best.file_size }
  }
  const doc = message.document
  if (doc?.mime_type && /^image\/(jpeg|png|webp|heic|heif)$/.test(doc.mime_type)) {
    return { fileId: doc.file_id, mimeType: doc.mime_type, size: doc.file_size }
  }
  return null
}

function batchText(tasks: TodoRow[]): string {
  const lines = [`✅ <b>He creado ${tasks.length} tareas</b>`, '']
  tasks.forEach((task, index) => {
    const parts = [escapeHtml(truncate(task.title, 70))]
    parts.push(task.due_date ? formatDay(localDay(new Date(task.due_date))) : 'sin fecha')
    if (task.priority === 'urgent' || task.priority === 'high') parts.push(PRIORITY_LABEL[task.priority])
    if (task.category?.name) parts.push(escapeHtml(task.category.name))
    lines.push(`${index + 1}. ${parts.join(' · ')}`)
  })
  lines.push('', 'Pulsa un número para corregir esa tarea.')
  return lines.join('\n')
}

function batchKeyboard(tasks: TodoRow[]): { inline_keyboard: InlineKeyboard } {
  const buttons = tasks.map((task, index) => ({ text: `✏️ ${index + 1}`, callback_data: `op:${task.id}` }))
  const rows: InlineKeyboard = []
  for (let i = 0; i < buttons.length; i += 5) rows.push(buttons.slice(i, i + 5))
  rows.push([{ text: '↩️ Deshacer todas', callback_data: 'ua' }])
  return { inline_keyboard: rows }
}

// ── Botones ──────────────────────────────────────────────────────────────

async function handleCallback(query: TelegramCallbackQuery) {
  const chatId = query.message?.chat.id
  const messageId = query.message?.message_id
  const [action, ...args] = (query.data ?? '').split(':')

  try {
    if (!chatId || !messageId) return await answerCallback(query.id)

    const profileId = await findProfileId(query.from.id)
    if (!profileId) return await answerCallback(query.id, 'Vincula tu cuenta primero desde tu Perfil en Apunta.', true)

    // Marcar como hecha desde una lista: dn:<h|w|q>:<id>
    if (action === 'dn') {
      const [scope, id] = args
      const task = await loadOwnedTask(id, profileId)
      if (!task) return await answerCallback(query.id, 'Esa tarea ya no existe.')
      if (task.status !== 'completed') {
        const { error } = await supabase
          .from('todos')
          .update({ status: 'completed', completed_at: new Date().toISOString() })
          .eq('id', id)
        if (error) throw error
      }
      // Las respuestas a preguntas se rehacen con las tareas que quedaban en el mensaje
      const view = scope === 'q'
        ? await rerenderQuestion(profileId, query.message!)
        : await renderTaskList(profileId, scope === 'w' ? 'w' : 'h')
      await editMessage(chatId, messageId, view.text, view.markup)
      return await answerCallback(query.id, `✅ Hecha: ${truncate(task.title, 60)}`)
    }

    // Deshacer un lote: los IDs salen de los propios botones del mensaje
    if (action === 'ua') {
      const ids = idsFromKeyboard(query.message!, 'op')
      if (ids.length) {
        const { error } = await supabase.from('todos').delete().in('id', ids).eq('user_id', profileId)
        if (error) throw error
      }
      await editMessage(chatId, messageId, `🗑️ He eliminado ${ids.length === 1 ? 'la tarea' : `las ${ids.length} tareas`}.`)
      return await answerCallback(query.id, 'Tareas eliminadas')
    }

    // Quiz de un apunte: qz:<study_session_id>; runQuiz solo mira los PDFs del usuario
    if (action === 'qz') {
      await answerCallback(query.id, '🧠 Preparando el quiz…')
      await runQuiz(chatId, profileId, { topic: null, document_id: args[0] ?? null })
      return
    }

    const id = args[0]
    const task = await loadOwnedTask(id, profileId)
    if (!task) {
      await editMessage(chatId, messageId, '🗑️ Esta tarea ya no existe.')
      return await answerCallback(query.id)
    }

    switch (action) {
      case 'op': // abrir una tarea de un lote para corregirla
        await sendTelegramMessage(chatId, taskCardText(task, 'open'), mainKeyboard(id))
        return await answerCallback(query.id)

      case 'ed': // elegir fecha
        await editMessage(chatId, messageId, taskCardText(task, 'pick-date'), dateKeyboard(id))
        return await answerCallback(query.id)

      case 'sd': { // poner fecha: sd:<id>:<YYYY-MM-DD|none>
        const day = args[1]
        const dueDate = day === 'none' ? null : /^\d{4}-\d{2}-\d{2}$/.test(day) ? endOfLocalDayIso(day) : undefined
        if (dueDate === undefined) return await answerCallback(query.id)
        const updated = await updateTask(id, { due_date: dueDate })
        await editMessage(chatId, messageId, taskCardText(updated, 'updated'), mainKeyboard(id))
        return await answerCallback(query.id, dueDate ? `📅 ${formatDay(day)}` : 'Sin fecha')
      }

      case 'ep': // elegir prioridad
        await editMessage(chatId, messageId, taskCardText(task, 'pick-priority'), priorityKeyboard(id))
        return await answerCallback(query.id)

      case 'sp': { // poner prioridad: sp:<id>:<prioridad>
        const priority = args[1] as Priority
        if (!PRIORITIES.includes(priority)) return await answerCallback(query.id)
        const updated = await updateTask(id, { priority })
        await editMessage(chatId, messageId, taskCardText(updated, 'updated'), mainKeyboard(id))
        return await answerCallback(query.id, `⚡ ${PRIORITY_LABEL[priority]}`)
      }

      case 'et': // pedir el nuevo título con una respuesta forzada
        await sendTelegramMessage(
          chatId,
          `✏️ Escribe el nuevo título para «<a href="${EDIT_LINK_BASE}${id}">${escapeHtml(truncate(task.title, 60))}</a>»`,
          { force_reply: true, input_field_placeholder: 'Nuevo título' }
        )
        return await answerCallback(query.id)

      case 'bk': // volver a los botones principales
        await editMessage(chatId, messageId, taskCardText(task, 'updated'), mainKeyboard(id))
        return await answerCallback(query.id)

      case 'rm': { // deshacer: borra la tarea recién creada
        const { error } = await supabase.from('todos').delete().eq('id', id)
        if (error) throw error
        await editMessage(chatId, messageId, `🗑️ Tarea eliminada: <s>${escapeHtml(task.title)}</s>`)
        return await answerCallback(query.id, 'Tarea eliminada')
      }

      default:
        return await answerCallback(query.id)
    }
  } catch (error) {
    console.error(`Error en el botón ${query.data}:`, error)
    await answerCallback(query.id, '😕 No pude hacer el cambio. Inténtalo de nuevo.', true)
  }
}

async function applyTitleEdit(chatId: number, profileId: string, id: string, rawTitle: string) {
  const task = await loadOwnedTask(id, profileId)
  if (!task) {
    await sendTelegramMessage(chatId, '🗑️ Esa tarea ya no existe.')
    return
  }
  const title = truncate(rawTitle.replace(/\s+/g, ' ').trim(), 100)
  const updated = await updateTask(id, { title })
  await sendTelegramMessage(chatId, taskCardText(updated, 'updated'), mainKeyboard(id))
}

function editTargetFrom(reply?: TelegramMessage): string | null {
  if (!reply?.from?.is_bot) return null
  for (const entity of reply.entities ?? []) {
    if (entity.type === 'text_link' && entity.url?.startsWith(EDIT_LINK_BASE)) {
      const id = entity.url.slice(EDIT_LINK_BASE.length)
      if (/^[0-9a-f-]{36}$/i.test(id)) return id
    }
  }
  return null
}

function mainKeyboard(id: string): { inline_keyboard: InlineKeyboard } {
  return {
    inline_keyboard: [
      [
        { text: '✏️ Título', callback_data: `et:${id}` },
        { text: '📅 Fecha', callback_data: `ed:${id}` },
        { text: '⚡ Prioridad', callback_data: `ep:${id}` }
      ],
      [{ text: '↩️ Deshacer', callback_data: `rm:${id}` }]
    ]
  }
}

function dateKeyboard(id: string): { inline_keyboard: InlineKeyboard } {
  const today = localDay(new Date())
  const options = [
    { text: 'Hoy', day: today },
    { text: 'Mañana', day: addDays(today, 1) },
    ...[2, 3, 4, 5, 6, 7].map(n => {
      const day = addDays(today, n)
      return { text: shortDay(day), day }
    })
  ]
  const buttons = options.map(o => ({ text: o.text, callback_data: `sd:${id}:${o.day}` }))
  return {
    inline_keyboard: [
      buttons.slice(0, 2),
      buttons.slice(2, 5),
      buttons.slice(5, 8),
      [
        { text: 'Sin fecha', callback_data: `sd:${id}:none` },
        { text: '← Volver', callback_data: `bk:${id}` }
      ]
    ]
  }
}

function priorityKeyboard(id: string): { inline_keyboard: InlineKeyboard } {
  return {
    inline_keyboard: [
      PRIORITIES.map(p => ({ text: PRIORITY_LABEL[p], callback_data: `sp:${id}:${p}` })),
      [{ text: '← Volver', callback_data: `bk:${id}` }]
    ]
  }
}

function taskCardText(task: TodoRow, state: 'created' | 'open' | 'updated' | 'pick-date' | 'pick-priority'): string {
  const heading = {
    created: '✅ <b>Tarea creada</b>',
    open: '📝 <b>Tarea</b>',
    updated: '✏️ <b>Tarea actualizada</b>',
    'pick-date': '📅 <b>¿Para cuándo es?</b>',
    'pick-priority': '⚡ <b>¿Qué prioridad tiene?</b>'
  }[state]

  const lines = [heading, '', `📝 ${escapeHtml(task.title)}`]
  if (task.description) lines.push(`📄 ${escapeHtml(truncate(task.description, 300))}`)
  lines.push(task.due_date ? `📅 ${capitalize(formatDay(localDay(new Date(task.due_date))))}` : '📅 Sin fecha')
  lines.push(`⚡ Prioridad: ${PRIORITY_LABEL[task.priority] ?? task.priority}`)
  if (task.category?.name) lines.push(`🏷️ ${escapeHtml(task.category.name)}`)
  if (state === 'created') lines.push('', '¿Algo no cuadra? Corrígelo con los botones.')
  return lines.join('\n')
}

// ── Listas: /hoy, /semana y respuestas a preguntas ──────────────────────

type ListView = { text: string; markup?: { inline_keyboard: InlineKeyboard } }

async function renderTaskList(profileId: string, scope: 'h' | 'w'): Promise<ListView> {
  const today = localDay(new Date())
  const lastDay = addDays(today, scope === 'h' ? 0 : 7)

  const { data, error } = await supabase
    .from('todos')
    .select(TODO_SELECT)
    .eq('user_id', profileId)
    .in('status', ['pending', 'in_progress'])
    .not('due_date', 'is', null)
    .lte('due_date', endOfLocalDayIso(lastDay))
    .order('due_date', { ascending: true })
    .limit(MAX_LIST_ITEMS + 1)

  if (error) throw error
  const title = scope === 'h'
    ? `📋 <b>Para hoy</b> · ${formatDay(today)}`
    : '🗓️ <b>Próximos 7 días</b>'
  const empty = scope === 'h'
    ? '🎉 No tienes nada para hoy ni atrasado.\nUsa /semana para ver lo que viene.'
    : '🎉 No tienes entregas en los próximos 7 días.'
  return renderList(title, (data ?? []) as unknown as TodoRow[], scope, empty)
}

async function renderQuestion(profileId: string, question: ExtractedQuestion, categories: CategoryRef[]): Promise<ListView> {
  let request = supabase
    .from('todos')
    .select(TODO_SELECT)
    .eq('user_id', profileId)
    .in('status', ['pending', 'in_progress'])
  if (question.from) request = request.gte('due_date', startOfLocalDayIso(question.from))
  if (question.to) request = request.lte('due_date', endOfLocalDayIso(question.to))
  if (question.category_id) request = request.eq('category_id', question.category_id)
  if (question.search) request = request.ilike('title', `%${question.search.replace(/[%_]/g, '')}%`)

  const { data, error } = await request
    .order('due_date', { ascending: true, nullsFirst: false })
    .limit(MAX_LIST_ITEMS + 1)
  if (error) throw error

  const label = question.label
    ?? categories.find(c => c.id === question.category_id)?.name
    ?? 'Lo que tienes pendiente'
  const title = `🔎 <b>${escapeHtml(capitalize(label))}</b>`
  return renderList(title, (data ?? []) as unknown as TodoRow[], 'q', '🎉 No tienes nada pendiente que encaje.')
}

// Tras marcar una tarea de una respuesta, se repinta con las que seguían en el mensaje
async function rerenderQuestion(profileId: string, message: TelegramMessage): Promise<ListView> {
  const ids = idsFromKeyboard(message, 'dn')
  const heading = (message.text ?? '').split('\n')[0].replace(/^🔎\s*/, '') || 'Tu pregunta'
  const title = `🔎 <b>${escapeHtml(heading)}</b>`
  if (!ids.length) return { text: `${title}\n\n🎉 Ya no te queda nada de esta lista.` }
  const { data, error } = await supabase
    .from('todos')
    .select(TODO_SELECT)
    .in('id', ids)
    .eq('user_id', profileId)
    .in('status', ['pending', 'in_progress'])
    .order('due_date', { ascending: true, nullsFirst: false })
  if (error) throw error
  return renderList(title, (data ?? []) as unknown as TodoRow[], 'q', '🎉 Ya no te queda nada de esta lista.')
}

function renderList(title: string, tasks: TodoRow[], scope: 'h' | 'w' | 'q', emptyText: string): ListView {
  if (tasks.length === 0) return { text: `${title}\n\n${emptyText}` }

  const today = localDay(new Date())
  const shown = tasks.slice(0, MAX_LIST_ITEMS)
  const lines = [title]
  let currentGroup = ''
  shown.forEach((task, index) => {
    let group = 'Sin fecha'
    let late = ''
    if (task.due_date) {
      const day = localDay(new Date(task.due_date))
      const diff = dayDiff(day, today)
      group = diff < 0 ? 'Atrasadas' : diff === 0 ? 'Hoy' : diff === 1 ? 'Mañana' : capitalize(formatDay(day))
      if (diff < 0) late = ` · ${-diff === 1 ? 'ayer' : `hace ${-diff} días`}`
    }
    if (group !== currentGroup) {
      lines.push('', `<b>${group}</b>`)
      currentGroup = group
    }
    const flag = task.priority === 'urgent' ? ' ⚠️' : ''
    const doing = task.status === 'in_progress' ? ' · en curso' : ''
    lines.push(`${index + 1}. ${escapeHtml(truncate(task.title, 70))}${flag}${late}${doing}`)
  })
  if (tasks.length > MAX_LIST_ITEMS) lines.push('', '…y más en la app.')
  lines.push('', 'Pulsa un número cuando la termines.')

  const buttons = shown.map((task, index) => ({ text: `✅ ${index + 1}`, callback_data: `dn:${scope}:${task.id}` }))
  const rows: InlineKeyboard = []
  for (let i = 0; i < buttons.length; i += 5) rows.push(buttons.slice(i, i + 5))
  return { text: lines.join('\n'), markup: { inline_keyboard: rows } }
}

function idsFromKeyboard(message: TelegramMessage, action: string): string[] {
  const ids: string[] = []
  for (const row of message.reply_markup?.inline_keyboard ?? []) {
    for (const button of row) {
      const parts = button.callback_data?.split(':') ?? []
      const id = parts[parts.length - 1]
      if (parts[0] === action && /^[0-9a-f-]{36}$/i.test(id)) ids.push(id)
    }
  }
  return ids
}

// ── Datos ────────────────────────────────────────────────────────────────

async function findProfileId(telegramUserId: number): Promise<string | null> {
  const { data } = await supabase.from('profiles').select('id').eq('telegram_id', telegramUserId).maybeSingle()
  return data?.id ?? null
}

// Solo devuelve la tarea si es del usuario que pulsa: el callback_data no es de fiar
async function loadOwnedTask(id: string | undefined, profileId: string): Promise<TodoRow | null> {
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return null
  const { data } = await supabase
    .from('todos')
    .select(TODO_SELECT)
    .eq('id', id)
    .eq('user_id', profileId)
    .maybeSingle()
  return (data as unknown as TodoRow) ?? null
}

async function updateTask(id: string, changes: TaskChanges): Promise<TodoRow> {
  const { data, error } = await supabase
    .from('todos')
    .update(changes)
    .eq('id', id)
    .select(TODO_SELECT)
    .single()
  if (error || !data) throw error ?? new Error('La tarea no se actualizó')
  return data as unknown as TodoRow
}

async function listCategories(profileId: string): Promise<CategoryRef[]> {
  const { data } = await supabase.from('categories').select('id, name').eq('user_id', profileId).order('name')
  return (data ?? []) as CategoryRef[]
}

async function createTasks(profileId: string, tasks: ExtractedTask[]): Promise<TodoRow[]> {
  const { data, error } = await supabase
    .from('todos')
    .insert(tasks.map(task => ({
      user_id: profileId,
      title: task.title,
      description: task.description,
      due_date: task.due_day ? endOfLocalDayIso(task.due_day) : null,
      priority: task.priority,
      category_id: task.category_id,
      status: 'pending'
    })))
    .select(TODO_SELECT)
  if (error) {
    console.error('Error creando tareas:', error)
    return []
  }
  // El insert no garantiza el orden de vuelta: se ordenan como las dijo el usuario
  const rows = (data ?? []) as unknown as TodoRow[]
  const order = (row: TodoRow) => tasks.findIndex(task => task.title === row.title)
  return [...rows].sort((a, b) => order(a) - order(b))
}

// ── Vincular cuenta ──────────────────────────────────────────────────────

// Vincular cuenta con código de 6 dígitos generado en la app
async function linkWithCode(code: string, telegramUserId: number, chatId: number): Promise<void> {
  if (!/^\d{6}$/.test(code)) {
    await sendTelegramMessage(chatId, '❌ El código debe tener 6 dígitos.')
    return
  }

  const { data: linkData, error: linkError } = await supabase
    .from('telegram_link_codes')
    .select('user_id, created_at')
    .eq('code', code)
    .eq('used', false)
    .maybeSingle()

  if (linkError || !linkData) {
    await sendTelegramMessage(chatId, '❌ Ese código no existe o ya se usó. Genera uno nuevo desde tu Perfil en Apunta.')
    return
  }

  const minutesElapsed = (Date.now() - new Date(linkData.created_at).getTime()) / 60000
  if (minutesElapsed > 10) {
    await sendTelegramMessage(chatId, '❌ El código caducó (duran 10 minutos). Genera uno nuevo desde tu Perfil en Apunta.')
    return
  }

  const { error: updateError } = await supabase
    .from('profiles')
    .update({ telegram_id: telegramUserId })
    .eq('id', linkData.user_id)

  if (updateError) {
    console.error('Error vinculando perfil:', updateError)
    await sendTelegramMessage(chatId, '😕 No pude vincular la cuenta. Inténtalo de nuevo.')
    return
  }

  await supabase.from('telegram_link_codes').update({ used: true }).eq('code', code)

  await sendTelegramMessage(chatId, [
    '✅ <b>¡Cuenta vinculada!</b>',
    '',
    'Escríbeme o mándame una nota de voz y la convierto en tarea. Por ejemplo:',
    '«Entregar el informe de física el viernes, es urgente»',
    '',
    'Usa /hoy para ver lo que te toca.'
  ].join('\n'))
}

// ── Audio ────────────────────────────────────────────────────────────────

async function downloadTelegramFile(fileId: string): Promise<Blob> {
  const infoResponse = await fetch(
    `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/getFile?file_id=${encodeURIComponent(fileId)}`
  )
  const info = await infoResponse.json()
  if (!info.ok) throw new Error(`getFile falló: ${info.description ?? infoResponse.status}`)

  const fileResponse = await fetch(`https://api.telegram.org/file/bot${TELEGRAM_BOT_TOKEN}/${info.result.file_path}`)
  if (!fileResponse.ok) throw new Error(`Descarga del audio falló: ${fileResponse.status}`)
  return await fileResponse.blob()
}

async function transcribeWithGroq(audio: Blob, mimeType = 'audio/ogg'): Promise<string> {
  const extension = mimeType.split('/')[1]?.replace('mpeg', 'mp3') || 'ogg'
  const formData = new FormData()
  formData.append('file', new Blob([audio], { type: mimeType }), `audio.${extension}`)
  formData.append('model', WHISPER_MODEL)
  formData.append('language', 'es')
  // Pista de contexto: mejora palabras de estudio y fechas habladas
  formData.append('prompt', 'Tarea de un estudiante con su fecha de entrega. Por ejemplo: entregar el informe de física el lunes; examen de cálculo el viernes 12; trabajo de titulación con citas y referencias bibliográficas.')
  formData.append('temperature', '0')
  formData.append('response_format', 'json')

  const response = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${GROQ_API_KEY}` },
    body: formData
  })

  if (!response.ok) {
    throw new Error(`Transcripción falló (${response.status}): ${await response.text()}`)
  }
  const data = await response.json()
  return data.text ?? ''
}

// ── Entender el mensaje ──────────────────────────────────────────────────

function extractionPrompt(sourceBlock: string, categories: CategoryRef[], allowQuestions: boolean, documents: DocumentRef[] = []): string {
  const categoryList = categories.length ? categories.map(c => `- ${c.name}`).join('\n') : '(ninguna)'
  const allowStudy = allowQuestions && documents.length > 0
  const studyBlock = allowStudy
    ? `\n\nApuntes (PDFs) del estudiante:\n${documents.map(d => `- ${d.name}`).join('\n')}`
    : ''
  const studyShape = allowStudy
    ? `,
  "study": {
    "query": "la pregunta completa, tal como la haría a un profesor",
    "document": "nombre EXACTO de un apunte de la lista si lo menciona, o null"
  }`
    : ''
  const studyRule = allowStudy
    ? `
- intent "study" si pregunta por el CONTENIDO de lo que estudia: "¿qué es una derivada?", "explícame el tema 3", "resúmeme el PDF de historia". Las preguntas sobre sus tareas o fechas son "question".`
    : ''
  const questionShape = allowQuestions
    ? `,
  "question": {
    "from": "YYYY-MM-DD o null",
    "to": "YYYY-MM-DD o null",
    "category": "nombre EXACTO de una categoría de la lista, o null",
    "search": "palabra clave del título si pregunta por algo concreto, o null",
    "label": "resumen corto de lo que pregunta, p. ej. «el jueves 10 de diciembre» o «Cálculo»"
  }`
    : ''
  const questionRule = allowQuestions
    ? `
- intent "question" si pregunta qué tiene pendiente: "¿qué tengo el jueves?" (from = to = ese día), "¿qué tengo esta semana?" (from = hoy, to = hoy + 6), "¿qué tengo atrasado?" (from null, to = ayer), "¿cuánto me queda de Cálculo?" (category, sin fechas).`
    : ''

  return `Calendario (hoy es la primera línea):
${nextDaysCalendar(21)}

Categorías del estudiante:
${categoryList}${studyBlock}

${sourceBlock}

Devuelve este JSON:
{
  "intent": "tasks"${allowQuestions ? ' | "question"' : ''}${allowStudy ? ' | "study"' : ''} | "other",
  "tasks": [
    {
      "title": "qué hay que hacer, breve, en infinitivo, máximo 60 caracteres, sin la fecha",
      "description": "detalles útiles que no caben en el título, o null",
      "due_date": "YYYY-MM-DD tomado del calendario si se menciona un día, o null",
      "priority": "low | medium | high | urgent",
      "category": "nombre EXACTO de una categoría de la lista si encaja claramente, o null"
    }
  ]${questionShape}${studyShape}
}

Reglas:
- intent "tasks" si hay que apuntar algo. Una tarea por cada entrega o actividad distinta, máximo ${MAX_TASKS_PER_MESSAGE}. No repitas tareas.${questionRule}${studyRule}
- intent "other" si no hay nada que apuntar${allowQuestions ? ' ni preguntar' : ''}: un saludo, un agradecimiento o texto sin sentido.
- Fechas: "hoy" y "mañana" son las dos primeras líneas; un día de la semana ("el lunes") es su PRÓXIMA aparición en el calendario, nunca hoy; "el 12" es el próximo día 12. Si la fecha ya pasó, null.
- Prioridad: urgent si lo dice o vence hoy o mañana; high si es un examen, entrega final o vence en 3 días; low si es opcional; si no, medium.`
}

async function extractFromText(source: string, categories: CategoryRef[], documents: DocumentRef[] = []): Promise<Extraction> {
  // Si el modelo falla o responde algo inválido, la tarea se crea igual con el texto
  const fallback: Extraction = {
    intent: 'tasks',
    tasks: [{
      title: truncate(source.split(/[.,;]/)[0].trim() || source, 80),
      description: source.length > 100 ? source : null,
      due_day: null,
      priority: 'medium',
      category_id: null
    }]
  }

  const messages = [
    {
      role: 'system',
      content: 'Ayudas a estudiantes a apuntar tareas desde mensajes escritos o notas de voz transcritas. Respondes SOLO con un objeto JSON válido, sin texto antes ni después.'
    },
    { role: 'user', content: extractionPrompt(`Mensaje: """${source}"""`, categories, true, documents) }
  ]

  for (const model of GROQ_CHAT_MODELS) {
    try {
      const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${GROQ_API_KEY}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model,
          messages,
          temperature: 0.2,
          // gpt-oss razona antes de responder: el razonamiento también gasta tokens
          reasoning_effort: 'low',
          max_completion_tokens: 2500
        })
      })

      if (!response.ok) {
        console.error(`Groq ${model} respondió ${response.status}: ${await response.text()}`)
        continue
      }

      const data = await response.json()
      const parsed = parseJsonObject(data.choices?.[0]?.message?.content ?? '')
      if (!parsed) {
        console.error(`Groq ${model} no devolvió JSON válido`)
        continue
      }
      return normalizeExtraction(parsed, categories, true, documents) ?? fallback
    } catch (error) {
      console.error(`Error entendiendo el mensaje con ${model}:`, error)
    }
  }

  return fallback
}

async function extractFromImage(image: Blob, mimeType: string, caption: string, categories: CategoryRef[]): Promise<Extraction> {
  const sourceBlock = [
    'Imagen adjunta: una foto que ha enviado el estudiante (pizarra, programa de la asignatura, calendario, enunciado…).',
    'Saca de ella las entregas, exámenes y actividades con fecha. Ignora lo que no sea una tarea.',
    caption ? `Nota del estudiante sobre la foto: """${caption}"""` : ''
  ].filter(Boolean).join('\n')

  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': GEMINI_API_KEY },
    body: JSON.stringify({
      contents: [{
        role: 'user',
        parts: [
          { inline_data: { mime_type: mimeType, data: await blobToBase64(image) } },
          { text: extractionPrompt(sourceBlock, categories, false) }
        ]
      }],
      generationConfig: { temperature: 0.2, responseMimeType: 'application/json' }
    })
  })

  if (!response.ok) {
    throw new Error(`Gemini respondió ${response.status}: ${await response.text()}`)
  }
  const data = await response.json()
  const content = (data.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? '').join('')
  const parsed = parseJsonObject(content)
  return (parsed && normalizeExtraction(parsed, categories, false)) ?? { intent: 'other' }
}

// El modelo puede inventar campos o formatos: solo pasa lo que la tabla acepta
function normalizeExtraction(raw: Record<string, unknown>, categories: CategoryRef[], allowQuestions: boolean, documents: DocumentRef[] = []): Extraction | null {
  const categoryId = (value: unknown) => {
    if (typeof value !== 'string') return null
    const name = value.trim().toLowerCase()
    return categories.find(c => c.name.trim().toLowerCase() === name)?.id ?? null
  }
  const day = (value: unknown) =>
    typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !isNaN(Date.parse(value)) ? value : null
  const text = (value: unknown) =>
    typeof value === 'string' && value.trim() && value.trim().toLowerCase() !== 'null' ? value.trim() : null

  if (raw.intent === 'other') return { intent: 'other' }

  if (raw.intent === 'study' && allowQuestions && documents.length) {
    const st = (raw.study && typeof raw.study === 'object' ? raw.study : {}) as Record<string, unknown>
    const query = text(st.query)
    if (query) {
      const name = text(st.document)?.toLowerCase()
      const doc = name ? documents.find(d => d.name.toLowerCase() === name) : undefined
      return { intent: 'study', study: { query: truncate(query, 500), document_id: doc?.id ?? null } }
    }
  }

  if (raw.intent === 'question' && allowQuestions) {
    const q = (raw.question && typeof raw.question === 'object' ? raw.question : {}) as Record<string, unknown>
    const search = text(q.search)
    const label = text(q.label)
    return {
      intent: 'question',
      question: {
        from: day(q.from),
        to: day(q.to),
        category_id: categoryId(q.category),
        search: search ? truncate(search, 40) : null,
        label: label ? truncate(label, 60) : null
      }
    }
  }

  if (!Array.isArray(raw.tasks)) return null
  const seen = new Set<string>()
  const tasks: ExtractedTask[] = []
  for (const item of raw.tasks.slice(0, MAX_TASKS_PER_MESSAGE)) {
    if (!item || typeof item !== 'object') continue
    const t = item as Record<string, unknown>
    const title = text(t.title)
    if (!title || seen.has(title.toLowerCase())) continue
    seen.add(title.toLowerCase())
    tasks.push({
      title: truncate(title, 100),
      description: text(t.description),
      due_day: day(t.due_date),
      priority: PRIORITIES.includes(t.priority as Priority) ? (t.priority as Priority) : 'medium',
      category_id: categoryId(t.category)
    })
  }
  return tasks.length ? { intent: 'tasks', tasks } : { intent: 'other' }
}

async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  }
  return btoa(binary)
}

// ── Telegram ─────────────────────────────────────────────────────────────

async function telegram(method: string, body: Record<string, unknown>) {
  const response = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  })
  const data = await response.json()
  if (!data.ok) throw new Error(`${method} falló: ${data.description ?? response.status}`)
  return data.result
}

async function sendTelegramMessage(chatId: number, text: string, replyMarkup?: ReplyMarkup): Promise<number | null> {
  try {
    const result = await telegram('sendMessage', {
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      link_preview_options: { is_disabled: true },
      ...(replyMarkup ? { reply_markup: replyMarkup } : {})
    })
    return result.message_id
  } catch (error) {
    console.error(error)
    return null
  }
}

async function editMessage(chatId: number, messageId: number, text: string, replyMarkup?: { inline_keyboard: InlineKeyboard }): Promise<boolean> {
  try {
    await telegram('editMessageText', {
      chat_id: chatId,
      message_id: messageId,
      text,
      parse_mode: 'HTML',
      link_preview_options: { is_disabled: true },
      reply_markup: replyMarkup ?? { inline_keyboard: [] }
    })
    return true
  } catch (error) {
    // Pulsar dos veces el mismo botón deja el mensaje igual: no es un fallo
    if (String(error).includes('message is not modified')) return true
    console.error(error)
    return false
  }
}

// Reutiliza el mensaje de progreso para no llenar el chat de avisos
async function editOrSend(chatId: number, messageId: number | null, text: string, replyMarkup?: { inline_keyboard: InlineKeyboard }) {
  if (messageId !== null && (await editMessage(chatId, messageId, text, replyMarkup))) return
  await sendTelegramMessage(chatId, text, replyMarkup)
}

async function answerCallback(id: string, text?: string, alert = false) {
  try {
    await telegram('answerCallbackQuery', { callback_query_id: id, ...(text ? { text, show_alert: alert } : {}) })
  } catch (error) {
    console.error(error)
  }
}

// ── Texto y fechas ───────────────────────────────────────────────────────

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

const localDayFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: APP_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
})

// Día del calendario (YYYY-MM-DD) en la zona horaria de la app
function localDay(date: Date): string {
  return localDayFmt.format(date)
}

function addDays(day: string, n: number): string {
  const date = new Date(`${day}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() + n)
  return date.toISOString().slice(0, 10)
}

function dayDiff(a: string, b: string): number {
  return Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 86400000)
}

// Desfase de la zona horaria de la app en un instante dado (p. ej. -5 h)
function tzOffsetMs(at: Date): number {
  const name = new Intl.DateTimeFormat('en-US', { timeZone: APP_TIMEZONE, timeZoneName: 'longOffset' })
    .formatToParts(at)
    .find(part => part.type === 'timeZoneName')?.value ?? 'GMT'
  const match = name.match(/GMT([+-])(\d{1,2}):?(\d{2})?/)
  if (!match) return 0
  const sign = match[1] === '-' ? -1 : 1
  return sign * (Number(match[2]) * 60 + Number(match[3] ?? 0)) * 60000
}

// Las tareas vencen al final del día local, como las que se crean en la app.
// Guardar «2026-12-07» a secas es medianoche UTC, que en América cae el día anterior.
function endOfLocalDayIso(day: string): string {
  const guess = Date.parse(`${day}T23:59:00Z`)
  return new Date(guess - tzOffsetMs(new Date(guess))).toISOString()
}

function startOfLocalDayIso(day: string): string {
  return new Date(Date.parse(endOfLocalDayIso(addDays(day, -1))) + 60000).toISOString()
}

const weekdayFmt = new Intl.DateTimeFormat('es', { timeZone: 'UTC', weekday: 'long' })
const longDayFmt = new Intl.DateTimeFormat('es', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' })
const shortWeekdayFmt = new Intl.DateTimeFormat('es', { timeZone: 'UTC', weekday: 'short' })

// "viernes, 4 de diciembre"
function formatDay(day: string): string {
  return longDayFmt.format(new Date(`${day}T12:00:00Z`))
}

// "Lun 7"
function shortDay(day: string): string {
  const date = new Date(`${day}T12:00:00Z`)
  return `${capitalize(shortWeekdayFmt.format(date).replace('.', ''))} ${date.getUTCDate()}`
}

// "2026-12-04 viernes (hoy)" para hoy y los días siguientes
function nextDaysCalendar(days: number): string {
  const today = localDay(new Date())
  const lines: string[] = []
  for (let i = 0; i < days; i++) {
    const day = addDays(today, i)
    const label = i === 0 ? ' (hoy)' : i === 1 ? ' (mañana)' : ''
    lines.push(`${day} ${weekdayFmt.format(new Date(`${day}T12:00:00Z`))}${label}`)
  }
  return lines.join('\n')
}

// Acepta el JSON aunque venga envuelto en ```json o con texto alrededor
function parseJsonObject(content: string): Record<string, unknown> | null {
  const start = content.indexOf('{')
  const end = content.lastIndexOf('}')
  if (start === -1 || end <= start) return null
  try {
    const value = JSON.parse(content.slice(start, end + 1))
    return value && typeof value === 'object' ? value : null
  } catch {
    return null
  }
}

// ── Corregir una tarea respondiendo a su tarjeta ─────────────────────────

// La tarjeta de una tarea lleva su ID en los botones (et:<id>, ed:<id>…)
function cardTaskFrom(reply?: TelegramMessage): string | null {
  if (!reply?.from?.is_bot) return null
  for (const row of reply.reply_markup?.inline_keyboard ?? []) {
    for (const button of row) {
      const [action, id] = button.callback_data?.split(':') ?? []
      if (['et', 'ed', 'ep', 'rm', 'bk', 'sd', 'sp'].includes(action) && /^[0-9a-f-]{36}$/i.test(id ?? '')) return id
    }
  }
  return null
}

async function applyNaturalEdit(chatId: number, profileId: string, id: string, instruction: string) {
  const task = await loadOwnedTask(id, profileId)
  if (!task) {
    await sendTelegramMessage(chatId, '🗑️ Esa tarea ya no existe.')
    return
  }
  const categories = await listCategories(profileId)
  const current = {
    title: task.title,
    due_date: task.due_date ? localDay(new Date(task.due_date)) : null,
    priority: task.priority,
    category: task.category?.name ?? null,
    status: task.status
  }

  const parsed = await groqJson([
    {
      role: 'system',
      content: 'Aplicas cambios a una tarea de un estudiante según lo que pide. Respondes SOLO con un objeto JSON válido.'
    },
    {
      role: 'user',
      content: `Calendario (hoy es la primera línea):
${nextDaysCalendar(21)}

Categorías del estudiante:
${categories.length ? categories.map(c => `- ${c.name}`).join('\n') : '(ninguna)'}

Tarea actual: ${JSON.stringify(current)}

Lo que pide: """${instruction}"""

Devuelve SOLO los campos que cambian; null en los que no:
{
  "title": "nuevo título o null",
  "due_date": "YYYY-MM-DD del calendario, \\"none\\" para quitar la fecha, o null",
  "priority": "low | medium | high | urgent | null",
  "category": "nombre EXACTO de la lista, \\"none\\" para quitarla, o null",
  "status": "pending | in_progress | completed | null",
  "delete": true si pide borrarla, si no false
}
Reglas: "ya la terminé" o "hecha" es status completed; "la empiezo" es in_progress; un día de la semana es su PRÓXIMA aparición en el calendario; "un día más" o "pásala a mañana" se calcula desde la fecha actual de la tarea.`
    }
  ], 1500)

  if (!parsed) {
    await sendTelegramMessage(chatId, '😕 No pude entender el cambio ahora mismo. Usa los botones de la tarjeta.')
    return
  }

  if (parsed.delete === true) {
    const { error } = await supabase.from('todos').delete().eq('id', id)
    if (error) throw error
    await sendTelegramMessage(chatId, `🗑️ Tarea eliminada: <s>${escapeHtml(task.title)}</s>`)
    return
  }

  const changes: TaskChanges = {}
  if (typeof parsed.title === 'string' && parsed.title.trim() && parsed.title.trim().toLowerCase() !== 'null') {
    changes.title = truncate(parsed.title.trim(), 100)
  }
  if (parsed.due_date === 'none') changes.due_date = null
  else if (typeof parsed.due_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.due_date)) {
    changes.due_date = endOfLocalDayIso(parsed.due_date)
  }
  if (PRIORITIES.includes(parsed.priority as Priority)) changes.priority = parsed.priority as Priority
  if (parsed.category === 'none') changes.category_id = null
  else if (typeof parsed.category === 'string') {
    const match = categories.find(c => c.name.trim().toLowerCase() === (parsed.category as string).trim().toLowerCase())
    if (match) changes.category_id = match.id
  }
  if (parsed.status === 'pending' || parsed.status === 'in_progress' || parsed.status === 'completed') {
    if (parsed.status !== task.status) {
      changes.status = parsed.status
      changes.completed_at = parsed.status === 'completed' ? new Date().toISOString() : null
    }
  }

  if (Object.keys(changes).length === 0) {
    await sendTelegramMessage(chatId, '🤔 No vi qué cambiar. Prueba con «pásala al viernes», «ponla urgente» o «ya la terminé».')
    return
  }

  const updated = await updateTask(id, changes)
  if (updated.status === 'completed') {
    await sendTelegramMessage(chatId, `✅ <b>Hecha:</b> ${escapeHtml(updated.title)}`)
    return
  }
  await sendTelegramMessage(chatId, taskCardText(updated, 'updated'), mainKeyboard(id))
}

// ── Apuntes: PDFs guardados para preguntar y repasar ─────────────────────

interface DocumentRef {
  id: string
  name: string
  path: string
  created_at: string
}

async function listDocuments(profileId: string): Promise<DocumentRef[]> {
  const { data } = await supabase
    .from('study_sessions')
    .select('id, topic, pdf_url, created_at')
    .eq('user_id', profileId)
    .eq('type', 'pdf')
    .not('pdf_url', 'is', null)
    .order('created_at', { ascending: false })
    .limit(20)
  return (data ?? []).map(row => ({ id: row.id, name: row.topic, path: row.pdf_url, created_at: row.created_at }))
}

async function handlePdf(chatId: number, profileId: string, doc: TelegramDocument, caption: string) {
  if (!GEMINI_API_KEY) {
    await sendTelegramMessage(chatId, '📄 Todavía no puedo leer PDFs.')
    return
  }
  if ((doc.file_size ?? 0) > MAX_PDF_BYTES) {
    await sendTelegramMessage(chatId, `📄 El PDF pesa demasiado. Envía uno de menos de ${MAX_PDF_BYTES / 1024 / 1024} MB.`)
    return
  }

  const fileName = truncate((doc.file_name ?? 'apuntes.pdf').replace(/[\\/]/g, '-'), 120)
  const progressId = await sendTelegramMessage(chatId, `⏳ Leyendo «${escapeHtml(fileName)}»…`)

  const pdf = await downloadTelegramFile(doc.file_id)
  // Storage solo acepta claves ASCII seguras; el nombre real queda en study_sessions.topic
  const path = `${profileId}/${Date.now()}_${fileName.normalize('NFD').replace(/[^A-Za-z0-9._-]/g, '_')}`
  const { error: uploadError } = await supabase.storage
    .from(STUDY_BUCKET)
    .upload(path, pdf, { contentType: 'application/pdf' })
  if (uploadError) throw uploadError

  const categories = await listCategories(profileId)
  // Si Gemini falla, el PDF se guarda igual: luego se puede preguntar sobre él
  const analysis = await geminiJson([
    { inline_data: { mime_type: 'application/pdf', data: await blobToBase64(pdf) } },
    {
      text: `Este PDF es material de estudio de un estudiante${caption ? ` (nota del estudiante: """${caption}""")` : ''}.

Calendario (hoy es la primera línea):
${nextDaysCalendar(21)}

Categorías del estudiante:
${categories.length ? categories.map(c => `- ${c.name}`).join('\n') : '(ninguna)'}

Devuelve este JSON:
{
  "summary": "de qué trata, en 2 o 3 frases, en español",
  "topics": ["hasta 8 temas principales, cortos"],
  "category": "nombre EXACTO de una categoría de la lista si encaja, o null",
  "tasks": [
    {
      "title": "entrega, examen o actividad con fecha, en infinitivo, máximo 60 caracteres",
      "description": "detalles o null",
      "due_date": "YYYY-MM-DD o null (null si la fecha ya pasó)",
      "priority": "low | medium | high | urgent"
    }
  ]
}
tasks va vacío salvo que el PDF tenga fechas de entrega o exámenes (por ejemplo, un programa de la asignatura). Máximo ${MAX_TASKS_PER_MESSAGE}.`
    }
  ]).catch(error => {
    console.error('Gemini no pudo leer el PDF:', error)
    return null
  })

  const summary = typeof analysis?.summary === 'string' ? truncate(analysis.summary.trim(), 600) : ''
  const topics = Array.isArray(analysis?.topics)
    ? analysis.topics.filter((t): t is string => typeof t === 'string' && !!t.trim()).slice(0, 8).map(t => truncate(t.trim(), 60))
    : []

  const { data: session, error: sessionError } = await supabase
    .from('study_sessions')
    .insert({
      user_id: profileId,
      type: 'pdf',
      topic: fileName,
      content: { summary, topics, source: 'telegram' },
      pdf_url: path
    })
    .select('id')
    .single()
  if (sessionError || !session) throw sessionError ?? new Error('No se guardó la sesión de estudio')

  // Las fechas que traiga (programa de la asignatura) se apuntan como tareas
  let created: TodoRow[] = []
  const extracted = analysis ? normalizeExtraction({ intent: 'tasks', tasks: withCategory(analysis) }, categories, false) : null
  if (extracted?.intent === 'tasks') created = await createTasks(profileId, extracted.tasks)

  const lines = [`📚 <b>Guardado en tus apuntes</b>`, `«${escapeHtml(fileName)}»`]
  if (summary) lines.push('', escapeHtml(summary))
  if (topics.length) lines.push('', `<b>Temas:</b> ${topics.map(escapeHtml).join(' · ')}`)
  if (created.length) {
    lines.push('', `📅 <b>He apuntado ${created.length === 1 ? '1 fecha' : `${created.length} fechas`}:</b>`)
    created.forEach((task, index) => {
      const when = task.due_date ? formatDay(localDay(new Date(task.due_date))) : 'sin fecha'
      lines.push(`${index + 1}. ${escapeHtml(truncate(task.title, 70))} · ${when}`)
    })
  }
  lines.push('', 'Pregúntame lo que quieras sobre este documento o pide un quiz para repasar.')

  const keyboard: InlineKeyboard = created.length ? batchKeyboard(created).inline_keyboard : []
  keyboard.push([{ text: '🧠 Quiz de este PDF', callback_data: `qz:${session.id}` }])
  await editOrSend(chatId, progressId, lines.join('\n'), { inline_keyboard: keyboard })
}

// La categoría del PDF se aplica a las tareas que salen de él
function withCategory(analysis: Record<string, unknown>): unknown[] {
  const tasks = Array.isArray(analysis.tasks) ? analysis.tasks : []
  return tasks.map(t => (t && typeof t === 'object' ? { ...(t as object), category: analysis.category ?? null } : t))
}

async function listNotes(chatId: number, profileId: string) {
  const documents = await listDocuments(profileId)
  if (!documents.length) {
    await sendTelegramMessage(chatId, '📚 Aún no tienes apuntes. Mándame un PDF y lo guardo para que puedas preguntarme y repasar con quizzes.')
    return
  }
  const shown = documents.slice(0, 8)
  const lines = ['📚 <b>Tus apuntes</b>', '']
  shown.forEach((doc, index) => {
    lines.push(`${index + 1}. ${escapeHtml(doc.name)} · ${formatDay(localDay(new Date(doc.created_at)))}`)
  })
  lines.push('', 'Pregúntame algo sobre ellos o pulsa un número para hacer un quiz.')
  const buttons = shown.map((doc, index) => ({ text: `🧠 ${index + 1}`, callback_data: `qz:${doc.id}` }))
  const rows: InlineKeyboard = []
  for (let i = 0; i < buttons.length; i += 4) rows.push(buttons.slice(i, i + 4))
  await sendTelegramMessage(chatId, lines.join('\n'), { inline_keyboard: rows })
}

// Descarga los PDFs elegidos hasta llenar lo que Gemini acepta en una petición
async function loadPdfParts(documents: DocumentRef[]): Promise<{ parts: GeminiPart[]; used: DocumentRef[] }> {
  const parts: GeminiPart[] = []
  const used: DocumentRef[] = []
  let total = 0
  for (const doc of documents) {
    const { data, error } = await supabase.storage.from(STUDY_BUCKET).download(doc.path)
    if (error || !data) {
      console.error(`No se pudo descargar ${doc.path}:`, error)
      continue
    }
    if (total + data.size > MAX_GEMINI_INLINE_BYTES) break
    total += data.size
    parts.push({ text: `Documento: «${doc.name}»` })
    parts.push({ inline_data: { mime_type: 'application/pdf', data: await blobToBase64(data) } })
    used.push(doc)
  }
  return { parts, used }
}

async function answerFromNotes(chatId: number, progressId: number | null, profileId: string, study: { query: string; document_id: string | null }) {
  const documents = await listDocuments(profileId)
  if (!documents.length) {
    await editOrSend(chatId, progressId, '📚 Aún no tienes apuntes. Mándame un PDF y después pregúntame lo que quieras sobre él.')
    return
  }
  const chosen = study.document_id
    ? documents.filter(d => d.id === study.document_id)
    : documents.slice(0, MAX_NOTES_PER_ANSWER)

  await editOrSend(chatId, progressId, `⏳ Buscando en ${chosen.length === 1 ? `«${escapeHtml(chosen[0].name)}»` : 'tus apuntes'}…`)
  const { parts, used } = await loadPdfParts(chosen)
  if (!used.length) {
    await editOrSend(chatId, progressId, '😕 No pude abrir tus apuntes. Inténtalo de nuevo en un momento.')
    return
  }

  const result = await geminiJson([
    ...parts,
    {
      text: `Pregunta del estudiante: """${study.query}"""

Responde usando SOLO la información de los documentos anteriores. Si no está en ellos, dilo claramente y no inventes.
Explica como un buen compañero de estudio: claro, en español, sin markdown, máximo 1200 caracteres.
Devuelve este JSON: { "answer": "la respuesta", "found": true o false, "sources": ["nombre exacto de cada documento usado"] }`
    }
  ])

  const answer = typeof result?.answer === 'string' ? truncate(result.answer.trim(), 3000) : ''
  if (!answer) {
    await editOrSend(chatId, progressId, '😕 No pude responder ahora mismo. Inténtalo de nuevo en un momento.')
    return
  }
  const sources = Array.isArray(result?.sources)
    ? used.filter(doc => (result!.sources as unknown[]).some(s => typeof s === 'string' && s.trim() === doc.name))
    : []
  const lines = [`📚 ${escapeHtml(answer)}`]
  if (result?.found !== false && sources.length) {
    lines.push('', `<i>Fuente: ${sources.map(s => escapeHtml(s.name)).join(', ')}</i>`)
  }
  await editOrSend(chatId, progressId, lines.join('\n'))
}

// ── Quiz con encuestas de Telegram ───────────────────────────────────────

async function runQuiz(chatId: number, profileId: string, request: { topic: string | null; document_id: string | null }) {
  const documents = await listDocuments(profileId)
  let doc = request.document_id ? documents.find(d => d.id === request.document_id) ?? null : null
  // Sin documento ni tema, se repasa el último PDF
  if (!doc && !request.topic && documents.length) doc = documents[0]

  if (!doc && !request.topic) {
    await sendTelegramMessage(chatId, '🧠 ¿De qué tema? Escribe por ejemplo <code>/quiz derivadas</code>, o mándame un PDF y te pregunto sobre él.')
    return
  }

  const label = doc ? doc.name : request.topic!
  const progressId = await sendTelegramMessage(chatId, `⏳ Preparando un quiz de «${escapeHtml(label)}»…`)

  const parts: GeminiPart[] = []
  if (doc) {
    const loaded = await loadPdfParts([doc])
    if (!loaded.used.length) {
      await editOrSend(chatId, progressId, '😕 No pude abrir ese PDF. Inténtalo de nuevo en un momento.')
      return
    }
    parts.push(...loaded.parts)
  }
  parts.push({
    text: `${doc ? 'Con el documento anterior' : `Sobre el tema «${request.topic}»`}${doc && request.topic ? `, centrándote en «${request.topic}»` : ''}, crea ${QUIZ_QUESTIONS} preguntas tipo test para que un estudiante repase. Varía la dificultad y evita preguntas obvias.

Devuelve este JSON:
{
  "questions": [
    {
      "question": "la pregunta, máximo 250 caracteres",
      "options": ["4 opciones, cada una de máximo 90 caracteres"],
      "correct": índice (0-3) de la opción correcta,
      "explanation": "por qué es la correcta, máximo 180 caracteres"
    }
  ]
}
Todo en español.`
  })

  const result = await geminiJson(parts)
  const questions = (Array.isArray(result?.questions) ? result.questions : [])
    .map(normalizeQuizQuestion)
    .filter((q): q is QuizQuestion => q !== null)
    .slice(0, QUIZ_QUESTIONS)

  if (!questions.length) {
    await editOrSend(chatId, progressId, '😕 No pude preparar el quiz ahora mismo. Inténtalo de nuevo en un momento.')
    return
  }

  await editOrSend(chatId, progressId, `🧠 <b>Quiz: ${escapeHtml(truncate(label, 80))}</b>\n${questions.length} preguntas. Al responder verás si acertaste y por qué.`)
  for (const q of questions) {
    try {
      await telegram('sendPoll', {
        chat_id: chatId,
        question: q.question,
        options: q.options.map(text => ({ text })),
        type: 'quiz',
        correct_option_id: q.correct,
        explanation: q.explanation ?? undefined,
        is_anonymous: false
      })
    } catch (error) {
      console.error('sendPoll falló:', error)
    }
  }
}

interface QuizQuestion {
  question: string
  options: string[]
  correct: number
  explanation: string | null
}

// Telegram rechaza la encuesta si algo pasa de sus límites: se recorta antes
function normalizeQuizQuestion(raw: unknown): QuizQuestion | null {
  if (!raw || typeof raw !== 'object') return null
  const q = raw as Record<string, unknown>
  if (typeof q.question !== 'string' || !q.question.trim() || !Array.isArray(q.options)) return null
  const options = q.options
    .filter((o): o is string => typeof o === 'string' && !!o.trim())
    .map(o => truncate(o.trim(), 100))
    .slice(0, 10)
  const correct = typeof q.correct === 'number' ? Math.trunc(q.correct) : Number(q.correct)
  if (options.length < 2 || new Set(options).size !== options.length) return null
  if (!Number.isInteger(correct) || correct < 0 || correct >= options.length) return null
  const explanation = typeof q.explanation === 'string' && q.explanation.trim() ? truncate(q.explanation.trim(), 200) : null
  return { question: truncate(q.question.trim(), 300), options, correct, explanation }
}

// ── IA: llamadas comunes ─────────────────────────────────────────────────

type GeminiPart = { text: string } | { inline_data: { mime_type: string; data: string } }

async function geminiJson(parts: GeminiPart[]): Promise<Record<string, unknown> | null> {
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': GEMINI_API_KEY },
    body: JSON.stringify({
      contents: [{ role: 'user', parts }],
      generationConfig: { temperature: 0.3, responseMimeType: 'application/json' }
    })
  })
  if (!response.ok) {
    throw new Error(`Gemini respondió ${response.status}: ${await response.text()}`)
  }
  const data = await response.json()
  const content = (data.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? '').join('')
  return parseJsonObject(content)
}

async function groqJson(messages: { role: string; content: string }[], maxTokens = 2500): Promise<Record<string, unknown> | null> {
  for (const model of GROQ_CHAT_MODELS) {
    try {
      const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${GROQ_API_KEY}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model,
          messages,
          temperature: 0.2,
          // gpt-oss razona antes de responder: el razonamiento también gasta tokens
          reasoning_effort: 'low',
          max_completion_tokens: maxTokens
        })
      })
      if (!response.ok) {
        console.error(`Groq ${model} respondió ${response.status}: ${await response.text()}`)
        continue
      }
      const data = await response.json()
      const parsed = parseJsonObject(data.choices?.[0]?.message?.content ?? '')
      if (parsed) return parsed
      console.error(`Groq ${model} no devolvió JSON válido`)
    } catch (error) {
      console.error(`Error llamando a Groq ${model}:`, error)
    }
  }
  return null
}
