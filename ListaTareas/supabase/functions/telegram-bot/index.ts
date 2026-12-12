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
 * - Las tareas que ya existían se cambian igual: «✏️ Editar una» en /hoy y /semana,
 *   /buscar palabra, o pidiéndolo («pasa la de física al viernes»), que enseña el
 *   cambio y espera a «Aplicar». La tarjeta permite además marcarla como hecha,
 *   ponerle recordatorios (todos.reminders) o eliminarla tras confirmar.
 * - Un PDF se guarda como apunte (Storage study-pdfs + study_sessions); sus fechas se
 *   apuntan como tareas. Después se le puede preguntar y /quiz genera encuestas de repaso.
 * - «Gasté 4,50 en almuerzo» apunta un gasto (tabla expenses); /gastos y «¿cuánto llevo
 *   esta semana?» resumen lo gastado por categoría. La foto de un ticket también se apunta
 *   como gasto, y con un presupuesto semanal el bot avisa al llegar al 80 %.
 *
 * Telegram reenvía la misma actualización mientras el webhook no responda 200,
 * así que esta función SIEMPRE responde 200 a una petición autenticada: los
 * fallos se le cuentan al usuario por el chat y se registran en los logs.
 *
 * Secrets: TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET, GROQ_API_KEY, GEMINI_API_KEY,
 * APP_TIMEZONE (opcional, por defecto UTC), APP_URL (opcional).
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { consumeAIQuota, DAILY_LIMIT_MESSAGE } from '../_shared/quota.ts'

const TELEGRAM_BOT_TOKEN = Deno.env.get('TELEGRAM_BOT_TOKEN') ?? ''
const TELEGRAM_WEBHOOK_SECRET = Deno.env.get('TELEGRAM_WEBHOOK_SECRET') ?? ''
const GROQ_API_KEY = Deno.env.get('GROQ_API_KEY') ?? ''
const GEMINI_API_KEY = Deno.env.get('GEMINI_API_KEY') ?? ''
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const APP_TIMEZONE = Deno.env.get('APP_TIMEZONE') ?? 'UTC'
const APP_URL = (Deno.env.get('APP_URL') ?? '').replace(/\/$/, '')
// Solo para probar el bot en local contra servidores falsos; en producción no se definen
const TELEGRAM_API = (Deno.env.get('TELEGRAM_API_URL') ?? 'https://api.telegram.org').replace(/\/$/, '')
const GROQ_API = (Deno.env.get('GROQ_API_URL') ?? 'https://api.groq.com/openai/v1').replace(/\/$/, '')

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
const CURRENCY_SYMBOL = '$'
const MAX_EXPENSES_PER_MESSAGE = 10

// Categorías fijas de gastos (las mismas que acepta la tabla expenses)
type ExpenseCategory = 'comida' | 'transporte' | 'universidad' | 'compras' | 'ocio' | 'otros'
const EXPENSE_CATEGORIES: ExpenseCategory[] = ['comida', 'transporte', 'universidad', 'compras', 'ocio', 'otros']
const EXPENSE_CATEGORY_LABEL: Record<ExpenseCategory, { emoji: string; name: string }> = {
  comida: { emoji: '🍽️', name: 'Comida' },
  transporte: { emoji: '🚌', name: 'Transporte' },
  universidad: { emoji: '🎓', name: 'Universidad' },
  compras: { emoji: '🛍️', name: 'Compras' },
  ocio: { emoji: '🎮', name: 'Ocio' },
  otros: { emoji: '📦', name: 'Otros' }
}

// En Supabase la función puede seguir trabajando después de responder a Telegram
declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void }

const TODO_SELECT = 'id, user_id, title, description, due_date, priority, status, category_id, reminders, category:categories(name)'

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

interface ExtractedExpense {
  amount: number
  category: ExpenseCategory
  description: string | null
  day: string | null
}

interface SpendingQuestion {
  from: string | null
  to: string | null
  category: ExpenseCategory | null
  label: string | null
}

type Extraction =
  | { intent: 'tasks'; tasks: ExtractedTask[] }
  | { intent: 'expenses'; expenses: ExtractedExpense[] }
  | { intent: 'spending'; spending: SpendingQuestion }
  | { intent: 'budget'; weekly: number | null }
  | { intent: 'question'; question: ExtractedQuestion }
  | { intent: 'study'; study: { query: string; document_id: string | null } }
  // instruction: la parte del mensaje que pide este cambio (el mensaje puede pedir más cosas)
  | { intent: 'edit'; target: string; instruction: string | null }
  | { intent: 'other' }

// Un mensaje puede pedir varias cosas de tipos distintos: se hacen en orden
const MAX_ACTIONS_PER_MESSAGE = 3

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
  reminders?: unknown
  category?: { name: string } | null
}

type TaskChanges = Partial<Pick<TodoRow, 'title' | 'due_date' | 'priority' | 'category_id' | 'status'>> & {
  completed_at?: string | null
  reminders?: Reminder[]
}

// Recordatorios elegidos para una tarea (todos.reminders, ver task-reminders):
// minutos antes de la fecha límite o una hora exacta
type Reminder = { before: number } | { at: string }

// Lo que se va a cambiar al confirmar una edición pedida con palabras
type PlannedEdit = { delete: true } | { changes: TaskChanges }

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
        { command: 'buscar', description: 'Buscar una tarea para cambiarla' },
        { command: 'gastos', description: 'Lo que llevas gastado esta semana' },
        { command: 'presupuesto', description: 'Ver o cambiar tu presupuesto semanal' },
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
      '<b>Gastos</b>',
      '• «Gasté 4,50 en almuerzo» o «ayer 12 de taxi y 3 de copias»',
      '• «¿Cuánto llevo esta semana?» o «¿cuánto gasté en comida este mes?»',
      '🧾 O mándame la foto del ticket.',
      '/gastos: lo de esta semana por categoría · <code>/gastos mes</code>',
      '<code>/presupuesto 40</code>: te aviso al llegar al 80 % de la semana',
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
      '<b>Cambiar una tarea</b>',
      '• Dímelo: «pasa la de física al viernes», «la exposición ya la terminé»',
      '• En /hoy o /semana pulsa «✏️ Editar una» y elige el número',
      '• <code>/buscar física</code>: busca entre lo pendiente',
      'En la tarea puedes cambiar la fecha o la prioridad, marcarla como hecha, ponerle un recordatorio 🔔 o eliminarla.',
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

  if (command === '/gastos') {
    const scope = /mes/i.test(text) ? 'mes' : 'semana'
    await sendTelegramMessage(chatId, await renderWeeklySpending(profileId, scope))
    return
  }

  if (command === '/presupuesto') {
    const arg = text.split(/\s+/).slice(1).join(' ').trim()
    if (!arg) {
      await sendTelegramMessage(chatId, await budgetStatusText(profileId))
      return
    }
    if (/^(quitar|borrar|eliminar|no|ninguno|0)$/i.test(arg)) {
      await sendTelegramMessage(chatId, await setWeeklyBudget(profileId, null))
      return
    }
    const amount = parseAmount(arg)
    await sendTelegramMessage(chatId, amount === null
      ? 'Envíalo así: <code>/presupuesto 40</code>, o <code>/presupuesto quitar</code> para quitarlo.'
      : await setWeeklyBudget(profileId, amount))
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

  if (command === '/buscar' || command === '/editar') {
    await searchCommand(chatId, profileId, text.split(/\s+/).slice(1).join(' ').trim())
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

  // Respuesta a la tarjeta de un gasto: «eran 5,20», «es de transporte»
  const expenseId = cardExpenseFrom(message.reply_to_message)
  if (expenseId && text) {
    await applyExpenseEdit(chatId, profileId, expenseId, text)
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

  if (!(await aiAllowed(chatId, profileId))) return

  const categories = await listCategories(profileId)
  let actions: Extraction[]
  let progressId: number | null
  // Lo que dijo el usuario (texto o audio transcrito)
  let source = text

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
    actions = await extractFromImage(image, photo.mimeType, message.caption?.trim() ?? '', categories)
  } else {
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
    actions = await extractFromText(source, categories, await listDocuments(profileId))
  }

  // La primera respuesta reemplaza el «Pensando…»; las siguientes van en mensajes nuevos
  for (const [index, action] of actions.entries()) {
    // Con varias acciones, la edición solo recibe su parte del mensaje; con una, el mensaje entero
    const instruction = actions.length > 1 && action.intent === 'edit' ? action.instruction ?? source : source
    await runAction(chatId, index === 0 ? progressId : null, profileId, action, instruction, categories, !!photo)
  }
}

async function runAction(
  chatId: number,
  progressId: number | null,
  profileId: string,
  extraction: Extraction,
  source: string,
  categories: CategoryRef[],
  photo: boolean
) {
  if (extraction.intent === 'question') {
    const view = await renderQuestion(profileId, extraction.question, categories)
    await editOrSend(chatId, progressId, view.text, view.markup)
    return
  }

  if (extraction.intent === 'edit') {
    await handleEditRequest(chatId, progressId, profileId, extraction.target, source, categories)
    return
  }

  if (extraction.intent === 'study') {
    await answerFromNotes(chatId, progressId, profileId, extraction.study)
    return
  }

  if (extraction.intent === 'expenses') {
    await replyWithExpenses(chatId, progressId, profileId, extraction.expenses)
    return
  }

  if (extraction.intent === 'spending') {
    await editOrSend(chatId, progressId, await renderSpending(profileId, extraction.spending))
    return
  }

  if (extraction.intent === 'budget') {
    await editOrSend(chatId, progressId, await setWeeklyBudget(profileId, extraction.weekly))
    return
  }

  if (extraction.intent === 'other' || extraction.tasks.length === 0) {
    await editOrSend(chatId, progressId, photo
      ? '🤔 No encontré tareas, fechas de entrega ni un ticket en la foto. Prueba con una imagen más nítida o escríbemelo.'
      : [
          '🤔 No parece una tarea ni un gasto, así que no he apuntado nada.',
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
    await editOrSend(chatId, progressId, taskCardText(created[0], 'created'), mainKeyboard(created[0].id, true))
  } else {
    await editOrSend(chatId, progressId, batchText(created), batchKeyboard(created))
  }
}

// Límite diario de IA compartido con la web: avisa al usuario si ya lo alcanzó
async function aiAllowed(chatId: number, profileId: string): Promise<boolean> {
  const quota = await consumeAIQuota(profileId)
  if (quota.allowed) return true
  await sendTelegramMessage(chatId, `⏳ ${DAILY_LIMIT_MESSAGE}

Comandos como /hoy, /semana, /gastos y /apuntes siguen funcionando.`)
  return false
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

    // Lista en modo edición (le) o de vuelta a marcar hechas (lb): le:<h|w|q>
    if (action === 'le' || action === 'lb') {
      const scope = (['h', 'w', 'q'].includes(args[0]) ? args[0] : 'q') as 'h' | 'w' | 'q'
      const ids = idsFromKeyboard(query.message!, action === 'le' ? 'dn' : 'op')
      await telegram('editMessageReplyMarkup', {
        chat_id: chatId,
        message_id: messageId,
        reply_markup: listKeyboard(ids, scope, action === 'le' ? 'edit' : 'done')
      }).catch(error => {
        if (!String(error).includes('message is not modified')) throw error
      })
      return await answerCallback(query.id, action === 'le' ? 'Elige el número de la tarea' : undefined)
    }

    // Cambio pedido con palabras: cancelar (cx)
    if (action === 'cx') {
      await editMessage(chatId, messageId, '👌 No he cambiado nada.')
      return await answerCallback(query.id)
    }

    // Botones de gastos: xc, xs, xb, xr, xo, xu
    if (action.startsWith('x')) {
      return await handleExpenseCallback(query, action, args, chatId, messageId, profileId)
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

      case 'dt': { // marcar como hecha desde la tarjeta
        const updated = task.status === 'completed'
          ? task
          : await updateTask(id, { status: 'completed', completed_at: new Date().toISOString() })
        await editMessage(chatId, messageId, `✅ <b>Hecha:</b> ${escapeHtml(updated.title)}`, doneKeyboard(id))
        return await answerCallback(query.id, '✅ Hecha')
      }

      case 'ro': { // reabrir una tarea marcada como hecha
        const updated = await updateTask(id, { status: 'pending', completed_at: null })
        await editMessage(chatId, messageId, taskCardText(updated, 'updated'), mainKeyboard(id))
        return await answerCallback(query.id, 'Pendiente otra vez')
      }

      case 'er': // elegir recordatorios
        await editMessage(chatId, messageId, taskCardText(task, 'pick-reminder'), reminderKeyboard(task))
        return await answerCallback(query.id)

      case 'sr': { // poner o quitar un recordatorio: sr:<id>:<código|x>
        const current = parseReminders(task.reminders)
        let next: Reminder[]
        let notice: string
        if (args[1] === 'x') {
          next = []
          notice = '🔕 Sin recordatorios'
        } else {
          const option = reminderOptions(task).find(o => o.code === args[1])
          if (!option) return await answerCallback(query.id, 'Esa hora ya pasó. Elige otra.', true)
          if (current.some(r => sameReminder(r, option.reminder))) {
            next = current.filter(r => !sameReminder(r, option.reminder))
            notice = `🔕 Quitado: ${option.label}`
          } else {
            if (current.length >= MAX_REMINDERS) {
              return await answerCallback(query.id, `Como mucho ${MAX_REMINDERS} recordatorios por tarea.`, true)
            }
            next = [...current, option.reminder]
            notice = `🔔 Te aviso: ${reminderLabel(option.reminder)}`
          }
        }
        const updated = await updateTask(id, { reminders: next })
        await editMessage(chatId, messageId, taskCardText(updated, 'pick-reminder'), reminderKeyboard(updated))
        return await answerCallback(query.id, notice)
      }

      case 'dl': // pedir confirmación antes de eliminar
        await editMessage(chatId, messageId, taskCardText(task, 'confirm-delete'), deleteKeyboard(id))
        return await answerCallback(query.id)

      case 'dy': { // eliminar confirmado
        const { error } = await supabase.from('todos').delete().eq('id', id).eq('user_id', profileId)
        if (error) throw error
        await editMessage(chatId, messageId, `🗑️ Tarea eliminada: <s>${escapeHtml(task.title)}</s>`)
        return await answerCallback(query.id, 'Tarea eliminada')
      }

      case 'pk': { // elegida la tarea de un cambio pedido con palabras
        const instruction = dataFromMessage(query.message!, 'pedido')
        if (typeof instruction !== 'string') return await answerCallback(query.id, 'Vuelve a pedirme el cambio.', true)
        await answerCallback(query.id, '⏳ Un momento…')
        await previewEdit(chatId, messageId, profileId, task, instruction)
        return
      }

      case 'ap': { // aplicar el cambio confirmado
        const plan = sanitizePlan(dataFromMessage(query.message!, 'cambio'))
        if (!plan) return await answerCallback(query.id, 'Vuelve a pedirme el cambio.', true)
        if ('delete' in plan) {
          const { error } = await supabase.from('todos').delete().eq('id', id).eq('user_id', profileId)
          if (error) throw error
          await editMessage(chatId, messageId, `🗑️ Tarea eliminada: <s>${escapeHtml(task.title)}</s>`)
          return await answerCallback(query.id, 'Tarea eliminada')
        }
        const updated = await updateTask(id, plan.changes)
        if (updated.status === 'completed') {
          await editMessage(chatId, messageId, `✅ <b>Hecha:</b> ${escapeHtml(updated.title)}`, doneKeyboard(id))
        } else {
          await editMessage(chatId, messageId, taskCardText(updated, 'updated'), mainKeyboard(id))
        }
        return await answerCallback(query.id, '✏️ Hecho')
      }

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

// fresh: tarjeta de una tarea recién creada, que se puede deshacer de un toque.
// Las demás piden confirmación antes de eliminar.
function mainKeyboard(id: string, fresh = false): { inline_keyboard: InlineKeyboard } {
  return {
    inline_keyboard: [
      [
        { text: '✏️ Título', callback_data: `et:${id}` },
        { text: '📅 Fecha', callback_data: `ed:${id}` },
        { text: '⚡ Prioridad', callback_data: `ep:${id}` }
      ],
      [
        { text: '✅ Hecha', callback_data: `dt:${id}` },
        { text: '🔔 Recordarme', callback_data: `er:${id}` },
        fresh
          ? { text: '↩️ Deshacer', callback_data: `rm:${id}` }
          : { text: '🗑️ Eliminar', callback_data: `dl:${id}` }
      ]
    ]
  }
}

function doneKeyboard(id: string): { inline_keyboard: InlineKeyboard } {
  return { inline_keyboard: [[{ text: '↩️ Reabrir', callback_data: `ro:${id}` }]] }
}

function deleteKeyboard(id: string): { inline_keyboard: InlineKeyboard } {
  return {
    inline_keyboard: [[
      { text: '🗑️ Sí, eliminar', callback_data: `dy:${id}` },
      { text: '← Volver', callback_data: `bk:${id}` }
    ]]
  }
}

function reminderKeyboard(task: TodoRow): { inline_keyboard: InlineKeyboard } {
  const current = parseReminders(task.reminders)
  const buttons = reminderOptions(task).map(option => ({
    text: `${current.some(r => sameReminder(r, option.reminder)) ? '✓ ' : ''}${option.label}`,
    callback_data: `sr:${task.id}:${option.code}`
  }))
  const rows: InlineKeyboard = []
  for (let i = 0; i < buttons.length; i += 2) rows.push(buttons.slice(i, i + 2))
  const last = [{ text: '← Volver', callback_data: `bk:${task.id}` }]
  if (current.length) last.unshift({ text: '🔕 Quitar todos', callback_data: `sr:${task.id}:x` })
  rows.push(last)
  return { inline_keyboard: rows }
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

type CardState = 'created' | 'open' | 'updated' | 'pick-date' | 'pick-priority' | 'pick-reminder' | 'confirm-delete'

function taskCardText(task: TodoRow, state: CardState): string {
  const heading = {
    created: '✅ <b>Tarea creada</b>',
    open: '📝 <b>Tarea</b>',
    updated: '✏️ <b>Tarea actualizada</b>',
    'pick-date': '📅 <b>¿Para cuándo es?</b>',
    'pick-priority': '⚡ <b>¿Qué prioridad tiene?</b>',
    'pick-reminder': '🔔 <b>¿Cuándo te aviso?</b>',
    'confirm-delete': '🗑️ <b>¿Eliminar esta tarea?</b>'
  }[state]

  const lines = [heading, '', `📝 ${escapeHtml(task.title)}`]
  if (task.description) lines.push(`📄 ${escapeHtml(truncate(task.description, 300))}`)
  lines.push(task.due_date ? `📅 ${capitalize(formatDay(localDay(new Date(task.due_date))))}` : '📅 Sin fecha')
  lines.push(`⚡ Prioridad: ${PRIORITY_LABEL[task.priority] ?? task.priority}`)
  if (task.category?.name) lines.push(`🏷️ ${escapeHtml(task.category.name)}`)
  const reminders = parseReminders(task.reminders)
  if (reminders.length) lines.push(`🔔 ${reminders.map(r => reminderLabel(r)).join(', ')}`)
  if (state === 'created') lines.push('', '¿Algo no cuadra? Corrígelo con los botones.')
  if (state === 'pick-reminder') {
    lines.push('', 'Te llega como notificación en la app y por aquí. Pulsa de nuevo para quitarlo.')
  }
  if (state === 'confirm-delete') lines.push('', 'No se puede deshacer.')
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
  const view = renderList(title, (data ?? []) as unknown as TodoRow[], scope, empty)
  // En /semana también se ve cuánto llevas gastado, si usas los gastos
  if (scope === 'w') {
    const spending = await weekSpendingSummary(profileId)
    if (spending.total > 0 || spending.budget !== null) view.text += `\n\n💸 ${spending.line}`
  }
  return view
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
  lines.push('', 'Pulsa ✅ y el número cuando la termines, o «✏️ Editar una» para cambiarla.')

  return { text: lines.join('\n'), markup: listKeyboard(shown.map(task => task.id), scope, 'done') }
}

// Botones de una lista: ✅ n marca como hecha; en modo edición, ✏️ n abre la tarea.
// Los IDs viajan en los propios botones, así se puede cambiar de modo sin volver a consultar.
function listKeyboard(ids: string[], scope: 'h' | 'w' | 'q', mode: 'done' | 'edit'): { inline_keyboard: InlineKeyboard } {
  const buttons = ids.map((id, index) => mode === 'done'
    ? { text: `✅ ${index + 1}`, callback_data: `dn:${scope}:${id}` }
    : { text: `✏️ ${index + 1}`, callback_data: `op:${id}` })
  const rows: InlineKeyboard = []
  for (let i = 0; i < buttons.length; i += 5) rows.push(buttons.slice(i, i + 5))
  rows.push(mode === 'done'
    ? [{ text: '✏️ Editar una', callback_data: `le:${scope}` }]
    : [{ text: '← Volver a marcar hechas', callback_data: `lb:${scope}` }])
  return { inline_keyboard: rows }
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
    `${TELEGRAM_API}/bot${TELEGRAM_BOT_TOKEN}/getFile?file_id=${encodeURIComponent(fileId)}`
  )
  const info = await infoResponse.json()
  if (!info.ok) throw new Error(`getFile falló: ${info.description ?? infoResponse.status}`)

  const fileResponse = await fetch(`${TELEGRAM_API}/file/bot${TELEGRAM_BOT_TOKEN}/${info.result.file_path}`)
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

  const response = await fetch(`${GROQ_API}/audio/transcriptions`, {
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
  const today = localDay(new Date())
  const expenseBlock = `\n\nDías pasados (para gastos y preguntas de gasto; la semana empieza el lunes ${weekStart(today)}, el mes el ${today.slice(0, 7)}-01):\n${pastDaysCalendar(14)}`
  const expenseShape = `,
  "expenses": [
    {
      "amount": número (4,50 → 4.5),
      "category": "${EXPENSE_CATEGORIES.join(' | ')}",
      "description": "en qué, corto, sin el importe (p. ej. «almuerzo», «taxi a la universidad»)",
      "date": "YYYY-MM-DD de los días pasados si dice cuándo, o null si fue hoy"
    }
  ]` + (allowQuestions ? `,
  "budget": { "weekly": número, o null si quiere quitar el presupuesto },
  "spending": {
    "from": "YYYY-MM-DD o null",
    "to": "YYYY-MM-DD o null",
    "category": "${EXPENSE_CATEGORIES.join(' | ')} o null",
    "label": "resumen corto, p. ej. «Esta semana» o «Comida este mes»"
  }` : '')
  const receiptRule = allowQuestions
    ? ''
    : `
- intent "expenses" si la imagen es un ticket, factura o comprobante de pago: UN solo gasto con el TOTAL pagado, description = nombre de la tienda o lo comprado, date = fecha del ticket si está en los días pasados (si no, null). Categoría según lo comprado: comida (restaurante, café, supermercado), transporte (gasolina, taxi), universidad (copias, libros, materiales), compras (ropa, tecnología, hogar), ocio (cine, salidas, juegos), otros.`
  const expenseRule = allowQuestions
    ? `
- intent "budget" si fija su presupuesto semanal de gastos: "mi presupuesto es 40 a la semana" (weekly = 40), "quita el presupuesto" (weekly = null).
- intent "expenses" si cuenta un dinero que YA gastó o pagó, con su importe: "gasté 4,50 en almuerzo", "12 de taxi", "pagué 30 de la matrícula". Un gasto por cada importe, máximo ${MAX_EXPENSES_PER_MESSAGE}. Algo que tiene que pagar en el futuro ("pagar la matrícula el viernes") es una tarea.
- Categorías de gasto: comida (comidas, cafés, supermercado), transporte (bus, taxi, gasolina), universidad (matrícula, copias, libros, materiales), compras (ropa, tecnología, cosas para casa), ocio (salidas, cine, juegos, suscripciones), otros.
- intent "spending" si pregunta cuánto ha gastado: "¿cuánto llevo esta semana?" (from = lunes de esta semana, to = hoy), "¿cuánto gasté en comida este mes?" (category, from = día 1 del mes), "¿cuánto gasté ayer?" (from = to = ayer).`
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
  const editShape = allowQuestions
    ? `,
  "edit": {
    "target": "palabras del título de la tarea que quiere cambiar, p. ej. «física» o «exposición de historia»",
    "instruction": "la frase completa que pide este cambio, copiada tal cual, sin las otras cosas que pida (p. ej. «pasa lo de química al lunes»)"
  }`
    : ''
  const editRule = allowQuestions
    ? `
- intent "edit" si quiere CAMBIAR, mover, completar o borrar una tarea que YA tiene apuntada: "cambia la de física al viernes", "la exposición ya la terminé", "borra lo de química", "pon urgente el informe". Apuntar algo nuevo es "tasks".`
    : ''
  const questionRule = allowQuestions
    ? `
- intent "question" si pregunta qué tiene pendiente: "¿qué tengo el jueves?" (from = to = ese día), "¿qué tengo esta semana?" (from = hoy, to = hoy + 6), "¿qué tengo atrasado?" (from null, to = ayer), "¿cuánto me queda de Cálculo?" (category, sin fechas).`
    : ''

  return `Calendario (hoy es la primera línea):
${nextDaysCalendar(21)}

Categorías del estudiante:
${categoryList}${studyBlock}${expenseBlock}

${sourceBlock}

Devuelve este JSON, con una lista de acciones; cada acción lleva su intent y solo el campo de ese intent:
{ "actions": [
{
  "intent": "tasks" | "expenses"${allowQuestions ? ' | "question" | "edit" | "spending" | "budget"' : ''}${allowStudy ? ' | "study"' : ''} | "other",
  "tasks": [
    {
      "title": "qué hay que hacer, breve, en infinitivo, máximo 60 caracteres, sin la fecha",
      "description": "detalles útiles que no caben en el título, o null",
      "due_date": "YYYY-MM-DD tomado del calendario si se menciona un día, o null",
      "priority": "low | medium | high | urgent",
      "category": "nombre EXACTO de una categoría de la lista si encaja claramente, o null"
    }
  ]${questionShape}${editShape}${studyShape}${expenseShape}
}
] }

Reglas:
- Casi siempre hay UNA sola acción. Solo si pide cosas de tipos distintos (p. ej. apunta un gasto Y una tarea${allowQuestions ? ', o cambia una tarea Y pregunta qué tiene' : ''}) devuelve una acción por cada una, en el orden en que las dijo, máximo ${MAX_ACTIONS_PER_MESSAGE}. Varias tareas van juntas en UNA acción "tasks" y varios gastos en UNA acción "expenses". No partas una misma petición en dos acciones.
- intent "tasks" si hay que apuntar algo. Una tarea por cada entrega o actividad distinta, máximo ${MAX_TASKS_PER_MESSAGE}. No repitas tareas.${questionRule}${editRule}${studyRule}${expenseRule}${receiptRule}
- intent "other" si no hay nada que apuntar${allowQuestions ? ' ni preguntar' : ''}: un saludo, un agradecimiento o texto sin sentido.
- Fechas: "hoy" y "mañana" son las dos primeras líneas; un día de la semana ("el lunes") es la fecha que le da la tabla de días de la semana, nunca hoy; "el lunes de la semana que viene" sale de la tabla de la semana que viene; "el 12" es el próximo día 12. Si la fecha ya pasó, null.
- Prioridad: urgent si lo dice o vence hoy o mañana; high si es un examen, entrega final o vence en 3 días; low si es opcional; si no, medium.`
}

async function extractFromText(source: string, categories: CategoryRef[], documents: DocumentRef[] = []): Promise<Extraction[]> {
  // Si el modelo falla o responde algo inválido, la tarea se crea igual con el texto
  const fallback: Extraction[] = [{
    intent: 'tasks',
    tasks: [{
      title: truncate(source.split(/[.,;]/)[0].trim() || source, 80),
      description: source.length > 100 ? source : null,
      due_day: null,
      priority: 'medium',
      category_id: null
    }]
  }]

  const messages = [
    {
      role: 'system',
      content: 'Ayudas a estudiantes a apuntar tareas desde mensajes escritos o notas de voz transcritas. Respondes SOLO con un objeto JSON válido, sin texto antes ni después.'
    },
    { role: 'user', content: extractionPrompt(`Mensaje: """${source}"""`, categories, true, documents) }
  ]

  for (const model of GROQ_CHAT_MODELS) {
    try {
      const response = await fetch(`${GROQ_API}/chat/completions`, {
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
      return normalizeActions(parsed, categories, true, documents) ?? fallback
    } catch (error) {
      console.error(`Error entendiendo el mensaje con ${model}:`, error)
    }
  }

  return fallback
}

async function extractFromImage(image: Blob, mimeType: string, caption: string, categories: CategoryRef[]): Promise<Extraction[]> {
  const sourceBlock = [
    'Imagen adjunta: una foto que ha enviado el estudiante (pizarra, programa de la asignatura, calendario, enunciado, o un ticket de compra).',
    'Si es un ticket o factura, apúntalo como gasto. Si no, saca las entregas, exámenes y actividades con fecha e ignora lo que no sea una tarea.',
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
  return (parsed && normalizeActions(parsed, categories, false)) ?? [{ intent: 'other' }]
}

// { actions: [...] } → una acción normalizada por cada una; sin acciones válidas, null.
// Un objeto suelto (el formato antiguo) cuenta como una sola acción.
function normalizeActions(raw: Record<string, unknown>, categories: CategoryRef[], allowQuestions: boolean, documents: DocumentRef[] = []): Extraction[] | null {
  const items = Array.isArray(raw.actions) ? raw.actions : [raw]
  const actions: Extraction[] = []
  for (const item of items.slice(0, MAX_ACTIONS_PER_MESSAGE)) {
    if (!item || typeof item !== 'object') continue
    const action = normalizeExtraction(item as Record<string, unknown>, categories, allowQuestions, documents)
    if (action) actions.push(action)
  }
  const useful = actions.filter(a => a.intent !== 'other')
  if (useful.length) return useful
  return actions.length ? [{ intent: 'other' }] : null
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

  if (raw.intent === 'budget' && allowQuestions) {
    const b = (raw.budget && typeof raw.budget === 'object' ? raw.budget : {}) as Record<string, unknown>
    const weekly = parseAmount(b.weekly)
    // Solo se quita el presupuesto si lo pide de forma explícita (weekly: null)
    if (weekly !== null || b.weekly === null) return { intent: 'budget', weekly }
  }

  if (raw.intent === 'expenses' && Array.isArray(raw.expenses)) {
    const expenses: ExtractedExpense[] = []
    for (const item of raw.expenses.slice(0, MAX_EXPENSES_PER_MESSAGE)) {
      if (!item || typeof item !== 'object') continue
      const e = item as Record<string, unknown>
      const amount = parseAmount(e.amount)
      if (amount === null) continue
      const description = text(e.description)
      expenses.push({
        amount,
        category: EXPENSE_CATEGORIES.includes(e.category as ExpenseCategory) ? (e.category as ExpenseCategory) : 'otros',
        description: description ? truncate(description, 80) : null,
        day: day(e.date)
      })
    }
    if (expenses.length) return { intent: 'expenses', expenses }
  }

  if (raw.intent === 'spending' && allowQuestions) {
    const q = (raw.spending && typeof raw.spending === 'object' ? raw.spending : {}) as Record<string, unknown>
    const label = text(q.label)
    return {
      intent: 'spending',
      spending: {
        from: day(q.from),
        to: day(q.to),
        category: EXPENSE_CATEGORIES.includes(q.category as ExpenseCategory) ? (q.category as ExpenseCategory) : null,
        label: label ? truncate(label, 60) : null
      }
    }
  }

  if (raw.intent === 'study' && allowQuestions && documents.length) {
    const st = (raw.study && typeof raw.study === 'object' ? raw.study : {}) as Record<string, unknown>
    const query = text(st.query)
    if (query) {
      const name = text(st.document)?.toLowerCase()
      const doc = name ? documents.find(d => d.name.toLowerCase() === name) : undefined
      return { intent: 'study', study: { query: truncate(query, 500), document_id: doc?.id ?? null } }
    }
  }

  if (raw.intent === 'edit' && allowQuestions) {
    const e = (raw.edit && typeof raw.edit === 'object' ? raw.edit : {}) as Record<string, unknown>
    const target = text(e.target)
    const instruction = text(e.instruction)
    if (target) return { intent: 'edit', target: truncate(target, 80), instruction: instruction ? truncate(instruction, 300) : null }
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
  const response = await fetch(`${TELEGRAM_API}/bot${TELEGRAM_BOT_TOKEN}/${method}`, {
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
  // Los modelos pequeños eligen mal la línea de la lista: se les da el día ya resuelto
  lines.push('', 'Cada día de la semana dicho sin más («el lunes», «el viernes») es esta fecha:')
  for (let i = 1; i <= 7; i++) {
    const day = addDays(today, i)
    lines.push(`- ${weekdayFmt.format(new Date(`${day}T12:00:00Z`))} → ${day}`)
  }
  const nextMonday = addDays(weekStart(today), 7)
  lines.push('', '«La semana que viene» / «la próxima semana» (de lunes a domingo):')
  for (let i = 0; i < 7; i++) {
    const day = addDays(nextMonday, i)
    lines.push(`- ${weekdayFmt.format(new Date(`${day}T12:00:00Z`))} de la semana que viene → ${day}`)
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
      if (['et', 'ed', 'ep', 'rm', 'bk', 'sd', 'sp', 'dt', 'ro', 'er', 'sr', 'dl', 'dy'].includes(action) && /^[0-9a-f-]{36}$/i.test(id ?? '')) return id
    }
  }
  return null
}

async function applyNaturalEdit(chatId: number, profileId: string, id: string, instruction: string) {
  if (!(await aiAllowed(chatId, profileId))) return
  const task = await loadOwnedTask(id, profileId)
  if (!task) {
    await sendTelegramMessage(chatId, '🗑️ Esa tarea ya no existe.')
    return
  }
  const plan = await planEdit(task, instruction, await listCategories(profileId))

  if (plan === null) {
    await sendTelegramMessage(chatId, '😕 No pude entender el cambio ahora mismo. Usa los botones de la tarjeta.')
    return
  }
  if (plan === 'none') {
    await sendTelegramMessage(chatId, '🤔 No vi qué cambiar. Prueba con «pásala al viernes», «ponla urgente» o «ya la terminé».')
    return
  }

  // Respondiendo a la tarjeta la tarea es inequívoca: se aplica sin preguntar
  if ('delete' in plan) {
    const { error } = await supabase.from('todos').delete().eq('id', id)
    if (error) throw error
    await sendTelegramMessage(chatId, `🗑️ Tarea eliminada: <s>${escapeHtml(task.title)}</s>`)
    return
  }

  const updated = await updateTask(id, plan.changes)
  if (updated.status === 'completed') {
    await sendTelegramMessage(chatId, `✅ <b>Hecha:</b> ${escapeHtml(updated.title)}`, doneKeyboard(id))
    return
  }
  await sendTelegramMessage(chatId, taskCardText(updated, 'updated'), mainKeyboard(id))
}

/**
 * Qué cambiar en una tarea según lo que pide el usuario («pásala al viernes»).
 * null si la IA no respondió; 'none' si no pidió ningún cambio reconocible.
 */
async function planEdit(task: TodoRow, instruction: string, categories: CategoryRef[]): Promise<PlannedEdit | 'none' | null> {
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
Reglas: "ya la terminé" o "hecha" es status completed; "la empiezo" es in_progress; un día de la semana es la fecha que le da la tabla de días de la semana; "un día más" o "pásala a mañana" se calcula desde la fecha actual de la tarea. Si el mensaje nombra la tarea («la de física»), eso solo sirve para identificarla: no cambies el título salvo que pida renombrarla.`
    }
  ], 1500)

  if (!parsed) return null
  if (parsed.delete === true) return { delete: true }

  const changes: TaskChanges = {}
  if (typeof parsed.title === 'string' && parsed.title.trim() && parsed.title.trim().toLowerCase() !== 'null' && parsed.title.trim() !== task.title) {
    changes.title = truncate(parsed.title.trim(), 100)
  }
  if (parsed.due_date === 'none') {
    if (task.due_date) changes.due_date = null
  } else if (typeof parsed.due_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.due_date)) {
    const due = endOfLocalDayIso(parsed.due_date)
    if (!task.due_date || localDay(new Date(task.due_date)) !== parsed.due_date) changes.due_date = due
  }
  if (PRIORITIES.includes(parsed.priority as Priority) && parsed.priority !== task.priority) {
    changes.priority = parsed.priority as Priority
  }
  if (parsed.category === 'none') {
    if (task.category_id) changes.category_id = null
  } else if (typeof parsed.category === 'string') {
    const match = categories.find(c => c.name.trim().toLowerCase() === (parsed.category as string).trim().toLowerCase())
    if (match && match.id !== task.category_id) changes.category_id = match.id
  }
  if (parsed.status === 'pending' || parsed.status === 'in_progress' || parsed.status === 'completed') {
    if (parsed.status !== task.status) {
      changes.status = parsed.status
      changes.completed_at = parsed.status === 'completed' ? new Date().toISOString() : null
    }
  }
  return Object.keys(changes).length ? { changes } : 'none'
}

// ── Cambiar una tarea pidiéndolo con palabras ────────────────────────────
//
// «Pasa la de física al viernes»: se busca la tarea por sus palabras; si hay
// varias que encajan se pregunta cuál, y antes de tocar nada se enseña el cambio
// con «Aplicar / Cancelar». Lo pedido y el cambio viajan en enlaces del propio
// mensaje (como EDIT_LINK_BASE), así los botones no dependen de ningún estado.

const MAX_EDIT_CANDIDATES = 8

async function handleEditRequest(
  chatId: number,
  progressId: number | null,
  profileId: string,
  target: string,
  instruction: string,
  categories: CategoryRef[]
) {
  const found = await findTasks(profileId, target)
  if (found.length === 0) {
    await editOrSend(chatId, progressId, [
      `🔎 No encontré ninguna tarea pendiente que encaje con «${escapeHtml(target)}».`,
      '',
      'Búscala con <code>/buscar palabra</code> o mira /semana.'
    ].join('\n'))
    return
  }

  // Una sola, o una que encaja claramente mejor que las demás
  const [first, second] = found
  if (!second || first.matched > second.matched || first.score > second.score) {
    await previewEdit(chatId, progressId, profileId, first.task, instruction, categories)
    return
  }

  const shown = found.slice(0, MAX_EDIT_CANDIDATES)
  const lines = [
    '🤔 <b>¿Cuál quieres cambiar?</b>',
    '',
    `✏️ <a href="${dataLink('pedido', truncate(instruction, 300))}">«${escapeHtml(truncate(instruction, 120))}»</a>`,
    ''
  ]
  shown.forEach(({ task }, index) => {
    const day = task.due_date ? formatDay(localDay(new Date(task.due_date))) : 'sin fecha'
    lines.push(`${index + 1}. ${escapeHtml(truncate(task.title, 70))} · ${day}`)
  })
  const buttons = shown.map(({ task }, index) => ({ text: `${index + 1}`, callback_data: `pk:${task.id}` }))
  const rows: InlineKeyboard = []
  for (let i = 0; i < buttons.length; i += 5) rows.push(buttons.slice(i, i + 5))
  rows.push([{ text: '✖️ Cancelar', callback_data: 'cx' }])
  await editOrSend(chatId, progressId, lines.join('\n'), { inline_keyboard: rows })
}

/** Calcula el cambio y lo enseña con «Aplicar / Cancelar», sin tocar la tarea todavía. */
async function previewEdit(
  chatId: number,
  messageId: number | null,
  profileId: string,
  task: TodoRow,
  instruction: string,
  categories?: CategoryRef[]
) {
  const cats = categories ?? (await listCategories(profileId))
  const plan = await planEdit(task, instruction, cats)
  const title = escapeHtml(truncate(task.title, 80))

  if (plan === null) {
    await editOrSend(chatId, messageId, '😕 No pude entender el cambio ahora mismo. Ábrela y usa los botones.', {
      inline_keyboard: [[{ text: '📝 Abrir la tarea', callback_data: `op:${task.id}` }]]
    })
    return
  }
  if (plan === 'none') {
    await editOrSend(chatId, messageId, [
      `📝 ${title}`,
      '',
      '🤔 No vi qué cambiar. Prueba con «pásala al viernes», «ponla urgente» o «ya la terminé».'
    ].join('\n'), { inline_keyboard: [[{ text: '📝 Abrir la tarea', callback_data: `op:${task.id}` }]] })
    return
  }

  const lines = ['✏️ <b>¿Aplico este cambio?</b>', '', `📝 <a href="${dataLink('cambio', plan)}">${title}</a>`]
  if ('delete' in plan) {
    lines.push('', '🗑️ Eliminar la tarea (no se puede deshacer)')
  } else {
    lines.push('', ...describeChanges(task, plan.changes, cats))
  }
  await editOrSend(chatId, messageId, lines.join('\n'), {
    inline_keyboard: [[
      { text: '✅ Aplicar', callback_data: `ap:${task.id}` },
      { text: '✖️ Cancelar', callback_data: 'cx' }
    ]]
  })
}

function describeChanges(task: TodoRow, changes: TaskChanges, categories: CategoryRef[]): string[] {
  const dayOf = (iso: string | null | undefined) => (iso ? formatDay(localDay(new Date(iso))) : 'sin fecha')
  const lines: string[] = []
  if (changes.title !== undefined) lines.push(`✏️ Título: «${escapeHtml(changes.title)}»`)
  if (changes.due_date !== undefined) lines.push(`📅 ${dayOf(task.due_date)} → <b>${dayOf(changes.due_date)}</b>`)
  if (changes.priority !== undefined) {
    lines.push(`⚡ ${PRIORITY_LABEL[task.priority] ?? task.priority} → <b>${PRIORITY_LABEL[changes.priority]}</b>`)
  }
  if (changes.category_id !== undefined) {
    const name = categories.find(c => c.id === changes.category_id)?.name ?? 'sin categoría'
    lines.push(`🏷️ ${escapeHtml(task.category?.name ?? 'sin categoría')} → <b>${escapeHtml(name)}</b>`)
  }
  if (changes.status === 'completed') lines.push('✅ Marcarla como hecha')
  else if (changes.status === 'in_progress') lines.push('▶️ Marcarla como en curso')
  else if (changes.status === 'pending') lines.push('↩️ Volver a dejarla pendiente')
  return lines
}

/** Solo lo que la tabla acepta: el cambio vuelve del mensaje al pulsar «Aplicar». */
function sanitizePlan(raw: unknown): PlannedEdit | null {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Record<string, unknown>
  if (value.delete === true) return { delete: true }
  const c = (value.changes && typeof value.changes === 'object' ? value.changes : null) as Record<string, unknown> | null
  if (!c) return null
  const changes: TaskChanges = {}
  if (typeof c.title === 'string' && c.title.trim()) changes.title = truncate(c.title.trim(), 100)
  if (c.due_date === null || (typeof c.due_date === 'string' && !isNaN(Date.parse(c.due_date)))) changes.due_date = c.due_date as string | null
  if (PRIORITIES.includes(c.priority as Priority)) changes.priority = c.priority as Priority
  if (c.category_id === null || (typeof c.category_id === 'string' && /^[0-9a-f-]{36}$/i.test(c.category_id))) {
    changes.category_id = c.category_id as string | null
  }
  if (c.status === 'pending' || c.status === 'in_progress' || c.status === 'completed') {
    changes.status = c.status
    changes.completed_at = c.status === 'completed' ? new Date().toISOString() : null
  }
  return Object.keys(changes).length ? { changes } : null
}

// Datos que viajan en un enlace del mensaje: Telegram los devuelve con los botones
function dataLink(key: string, value: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(value))
  let binary = ''
  bytes.forEach(b => (binary += String.fromCharCode(b)))
  const encoded = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  return `${APP_URL || 'https://example.com'}/todos?${key}=${encoded}`
}

function dataFromMessage(message: TelegramMessage, key: string): unknown {
  for (const entity of message.entities ?? []) {
    const url = entity.type === 'text_link' ? entity.url : undefined
    const marker = `?${key}=`
    if (!url?.includes(marker)) continue
    try {
      const encoded = url.slice(url.indexOf(marker) + marker.length).replace(/-/g, '+').replace(/_/g, '/')
      const binary = atob(encoded + '='.repeat((4 - (encoded.length % 4)) % 4))
      return JSON.parse(new TextDecoder().decode(Uint8Array.from(binary, ch => ch.charCodeAt(0))))
    } catch {
      return null
    }
  }
  return null
}

// ── Buscar tareas: /buscar y «la de física» ──────────────────────────────

const SEARCH_STOPWORDS = new Set([
  'el', 'la', 'los', 'las', 'lo', 'un', 'una', 'unos', 'unas', 'de', 'del', 'al', 'a', 'en', 'y', 'o',
  'que', 'para', 'por', 'con', 'mi', 'mis', 'tu', 'tus', 'su', 'sus', 'tarea', 'tareas'
])

function normalizeSearch(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
}

/** Palabras con las que buscar; se recortan un poco para que «exposiciones» encuentre «exposición». */
function searchWords(query: string): string[] {
  return [...new Set(
    normalizeSearch(query)
      .split(/[^a-z0-9ñ]+/)
      .filter(w => w.length >= 2 && !SEARCH_STOPWORDS.has(w))
      .map(w => (w.length > 5 ? w.slice(0, w.length - 2) : w))
  )]
}

interface FoundTask {
  task: TodoRow
  /** Cuántas palabras de la búsqueda aparecen */
  matched: number
  /** Peso: en el título cuenta más que en la descripción o la categoría */
  score: number
}

/** Tareas pendientes que encajan con las palabras, de la que más a la que menos. */
async function findTasks(profileId: string, query: string): Promise<FoundTask[]> {
  const words = searchWords(query)
  if (!words.length) return []

  const { data, error } = await supabase
    .from('todos')
    .select(TODO_SELECT)
    .eq('user_id', profileId)
    .in('status', ['pending', 'in_progress'])
    .order('due_date', { ascending: true, nullsFirst: false })
    .limit(300)
  if (error) throw error

  const found: FoundTask[] = []
  for (const task of (data ?? []) as unknown as TodoRow[]) {
    const title = normalizeSearch(task.title)
    const other = normalizeSearch(`${task.description ?? ''} ${task.category?.name ?? ''}`)
    let matched = 0
    let score = 0
    for (const word of words) {
      if (title.includes(word)) {
        matched++
        score += 2
      } else if (other.includes(word)) {
        matched++
        score += 1
      }
    }
    if (matched > 0) found.push({ task, matched, score })
  }

  // Si alguna tiene todas las palabras, sobran las que solo tienen parte
  const best = Math.max(0, ...found.map(f => f.matched))
  const pool = best === words.length ? found.filter(f => f.matched === best) : found
  // sort es estable: a igualdad, queda el orden por fecha de la consulta
  return pool.sort((a, b) => b.matched - a.matched || b.score - a.score)
}

async function searchCommand(chatId: number, profileId: string, query: string) {
  if (!query) {
    await sendTelegramMessage(chatId, 'Dime qué buscar, por ejemplo: <code>/buscar física</code>')
    return
  }
  const found = await findTasks(profileId, query)
  if (found.length === 0) {
    await sendTelegramMessage(chatId, `🔎 No encontré tareas pendientes con «${escapeHtml(truncate(query, 60))}».`)
    return
  }
  if (found.length === 1) {
    await sendTelegramMessage(chatId, taskCardText(found[0].task, 'open'), mainKeyboard(found[0].task.id))
    return
  }
  const view = renderList(
    `🔎 <b>«${escapeHtml(truncate(query, 60))}»</b>`,
    found.map(f => f.task),
    'q',
    '🎉 No tienes nada pendiente que encaje.'
  )
  await sendTelegramMessage(chatId, view.text, view.markup)
}

// ── Recordatorios desde el bot ───────────────────────────────────────────

const MAX_REMINDERS = 5

function parseReminders(value: unknown): Reminder[] {
  if (!Array.isArray(value)) return []
  const out: Reminder[] = []
  for (const item of value) {
    if (!item || typeof item !== 'object') continue
    const { before, at } = item as { before?: unknown; at?: unknown }
    if (typeof before === 'number' && Number.isInteger(before) && before >= 0) out.push({ before })
    else if (typeof at === 'string' && !isNaN(Date.parse(at))) out.push({ at: new Date(at).toISOString() })
  }
  return out.slice(0, MAX_REMINDERS)
}

function sameReminder(a: Reminder, b: Reminder): boolean {
  if ('before' in a && 'before' in b) return a.before === b.before
  if ('at' in a && 'at' in b) return Date.parse(a.at) === Date.parse(b.at)
  return false
}

const timeFmt = new Intl.DateTimeFormat('es', { timeZone: APP_TIMEZONE, hour: '2-digit', minute: '2-digit', hour12: false })

/** Un instante a una hora del día local: «2026-12-08», 8 → 08:00 en la zona de la app */
function localTimeIso(day: string, hour: number): string {
  const guess = Date.parse(`${day}T${String(hour).padStart(2, '0')}:00:00Z`)
  return new Date(guess - tzOffsetMs(new Date(guess))).toISOString()
}

function reminderLabel(reminder: Reminder): string {
  if ('before' in reminder) {
    const m = reminder.before
    if (m === 0) return 'a la hora de entrega'
    if (m % 1440 === 0) return m === 1440 ? '1 día antes' : `${m / 1440} días antes`
    if (m % 60 === 0) return `${m / 60} h antes`
    return `${m} min antes`
  }
  const at = new Date(reminder.at)
  return `${shortDay(localDay(at))} ${timeFmt.format(at)}`
}

/**
 * Atajos para el teclado de recordatorios. Las tareas del bot vencen al final del
 * día (23:59), así que se ofrece avisar por la mañana; si la tarea tiene hora, también
 * «1 h antes». El código va en el botón y se recalcula al pulsarlo.
 */
function reminderOptions(task: TodoRow): { code: string; label: string; reminder: Reminder }[] {
  const now = Date.now()
  const today = localDay(new Date())
  const options: { code: string; label: string; reminder: Reminder }[] = []
  if (task.due_date) {
    const due = new Date(task.due_date)
    const dueDay = localDay(due)
    if (timeFmt.format(due) !== '23:59') {
      options.push({ code: 'b60', label: '1 h antes', reminder: { before: 60 } })
      options.push({ code: 'b180', label: '3 h antes', reminder: { before: 180 } })
    }
    options.push({ code: 'd0', label: 'El mismo día, 8:00', reminder: { at: localTimeIso(dueDay, 8) } })
    options.push({ code: 'd1', label: 'El día antes, 8:00', reminder: { at: localTimeIso(addDays(dueDay, -1), 8) } })
    options.push({ code: 'd2', label: '2 días antes, 8:00', reminder: { at: localTimeIso(addDays(dueDay, -2), 8) } })
  }
  options.push({ code: 't1', label: 'Mañana, 8:00', reminder: { at: localTimeIso(addDays(today, 1), 8) } })
  options.push({ code: 't0', label: 'Hoy, 18:00', reminder: { at: localTimeIso(today, 18) } })

  // Solo lo que todavía puede sonar, sin repetir la misma hora con dos nombres
  const seen = new Set<number>()
  return options.filter(option => {
    const at = 'at' in option.reminder
      ? Date.parse(option.reminder.at)
      : task.due_date ? Date.parse(task.due_date) - option.reminder.before * 60_000 : NaN
    if (!(at > now) || seen.has(at)) return false
    seen.add(at)
    return true
  })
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
  if (!(await aiAllowed(chatId, profileId))) return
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
  if (!(await aiAllowed(chatId, profileId))) return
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
      const response = await fetch(`${GROQ_API}/chat/completions`, {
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

// ── Gastos ───────────────────────────────────────────────────────────────

interface ExpenseRow {
  id: string
  user_id: string
  amount: number | string
  category: ExpenseCategory
  description: string | null
  spent_at: string
}

const EXPENSE_SELECT = 'id, user_id, amount, category, description, spent_at'

function money(amount: number | string): string {
  return `${CURRENCY_SYMBOL}${Number(amount).toFixed(2)}`
}

function expenseLabel(category: ExpenseCategory): string {
  return `${EXPENSE_CATEGORY_LABEL[category].emoji} ${EXPENSE_CATEGORY_LABEL[category].name}`
}

// Lunes de la semana del día dado (la semana va de lunes a domingo)
function weekStart(day: string): string {
  const weekday = new Date(`${day}T12:00:00Z`).getUTCDay()
  return addDays(day, -((weekday + 6) % 7))
}

// Un gasto de hoy guarda la hora real; uno de otro día, el mediodía local de ese día
function spentAtIso(day: string | null): string {
  const today = localDay(new Date())
  if (!day || day >= today) return new Date().toISOString()
  return new Date(Date.parse(startOfLocalDayIso(day)) + 12 * 3600000).toISOString()
}

async function createExpenses(profileId: string, expenses: ExtractedExpense[]): Promise<ExpenseRow[]> {
  const { data, error } = await supabase
    .from('expenses')
    .insert(expenses.map(e => ({
      user_id: profileId,
      amount: e.amount,
      category: e.category,
      description: e.description,
      spent_at: spentAtIso(e.day),
      source: 'telegram'
    })))
    .select(EXPENSE_SELECT)
  if (error) {
    console.error('Error guardando gastos:', error)
    return []
  }
  const rows = (data ?? []) as ExpenseRow[]
  const order = (row: ExpenseRow) => expenses.findIndex(e => e.description === row.description && e.amount === Number(row.amount))
  return [...rows].sort((a, b) => order(a) - order(b))
}

async function loadOwnedExpense(id: string | undefined, profileId: string): Promise<ExpenseRow | null> {
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return null
  const { data } = await supabase
    .from('expenses')
    .select(EXPENSE_SELECT)
    .eq('id', id)
    .eq('user_id', profileId)
    .maybeSingle()
  return (data as ExpenseRow | null) ?? null
}

async function updateExpense(id: string, changes: Partial<Pick<ExpenseRow, 'amount' | 'category' | 'description' | 'spent_at'>>): Promise<ExpenseRow> {
  const { data, error } = await supabase
    .from('expenses')
    .update(changes)
    .eq('id', id)
    .select(EXPENSE_SELECT)
    .single()
  if (error || !data) throw error ?? new Error('El gasto no se actualizó')
  return data as ExpenseRow
}

async function sumExpenses(profileId: string, fromDay: string, toDay: string): Promise<number> {
  const { data, error } = await supabase
    .from('expenses')
    .select('amount')
    .eq('user_id', profileId)
    .gte('spent_at', startOfLocalDayIso(fromDay))
    .lte('spent_at', endOfLocalDayIso(toDay))
  if (error) throw error
  return (data ?? []).reduce((total, row) => total + Number(row.amount), 0)
}

async function getWeeklyBudget(profileId: string): Promise<number | null> {
  const { data } = await supabase.from('profiles').select('weekly_budget').eq('id', profileId).maybeSingle()
  return data?.weekly_budget != null ? Number(data.weekly_budget) : null
}

// «Esta semana llevas $23.40 de $40.00 (59 %)» y, desde el 80 %, el aviso
async function weekSpendingSummary(profileId: string): Promise<{ total: number; budget: number | null; line: string }> {
  const today = localDay(new Date())
  const [total, budget] = await Promise.all([sumExpenses(profileId, weekStart(today), today), getWeeklyBudget(profileId)])
  if (budget === null) return { total, budget, line: `Esta semana llevas <b>${money(total)}</b>.` }
  const percent = Math.round((total / budget) * 100)
  let line = `Esta semana llevas <b>${money(total)}</b> de ${money(budget)} (${percent} %).`
  if (total > budget) line += `\n🚨 Te pasaste del presupuesto por ${money(total - budget)}.`
  else if (percent >= 80) line += `\n⚠️ Te quedan ${money(budget - total)} para el resto de la semana.`
  return { total, budget, line }
}

async function weekTotalLine(profileId: string): Promise<string> {
  return (await weekSpendingSummary(profileId)).line
}

async function budgetStatusText(profileId: string): Promise<string> {
  const summary = await weekSpendingSummary(profileId)
  if (summary.budget === null) {
    return `💰 No tienes presupuesto semanal.\n${summary.line}\n\nPonlo con <code>/presupuesto 40</code> y te aviso al llegar al 80 %.`
  }
  return `💰 <b>Presupuesto semanal:</b> ${money(summary.budget)}\n${summary.line}\n\nCámbialo con <code>/presupuesto 50</code> o quítalo con <code>/presupuesto quitar</code>.`
}

async function setWeeklyBudget(profileId: string, amount: number | null): Promise<string> {
  const { error } = await supabase.from('profiles').update({ weekly_budget: amount }).eq('id', profileId)
  if (error) throw error
  const summary = await weekSpendingSummary(profileId)
  return amount === null
    ? `🗑️ Quité tu presupuesto semanal.\n${summary.line}`
    : `💰 <b>Presupuesto semanal: ${money(amount)}</b>\n${summary.line}\n\nTe aviso cuando llegues al 80 %.`
}

function expenseCardText(expense: ExpenseRow, state: 'created' | 'open' | 'updated' | 'pick-category', weekLine?: string): string {
  const heading = {
    created: '💸 <b>Gasto apuntado</b>',
    open: '💸 <b>Gasto</b>',
    updated: '✏️ <b>Gasto actualizado</b>',
    'pick-category': '🏷️ <b>¿En qué categoría va?</b>'
  }[state]
  const day = localDay(new Date(expense.spent_at))
  const lines = [heading, '', `💵 ${money(expense.amount)}`]
  if (expense.description) lines.push(`📝 ${escapeHtml(expense.description)}`)
  lines.push(`🏷️ ${expenseLabel(expense.category)}`)
  if (day !== localDay(new Date())) lines.push(`📅 ${capitalize(formatDay(day))}`)
  if (weekLine) lines.push('', weekLine)
  if (state === 'created') lines.push('', '¿Algo no cuadra? Corrígelo con los botones o respondiendo a este mensaje.')
  return lines.join('\n')
}

function expenseKeyboard(id: string): { inline_keyboard: InlineKeyboard } {
  return {
    inline_keyboard: [
      [
        { text: '🏷️ Categoría', callback_data: `xc:${id}` },
        { text: '↩️ Deshacer', callback_data: `xr:${id}` }
      ]
    ]
  }
}

function expenseCategoryKeyboard(id: string): { inline_keyboard: InlineKeyboard } {
  const buttons = EXPENSE_CATEGORIES.map(c => ({ text: expenseLabel(c), callback_data: `xs:${id}:${c}` }))
  return {
    inline_keyboard: [
      buttons.slice(0, 2),
      buttons.slice(2, 4),
      buttons.slice(4, 6),
      [{ text: '← Volver', callback_data: `xb:${id}` }]
    ]
  }
}

function expenseBatchText(expenses: ExpenseRow[], weekLine: string): string {
  const total = expenses.reduce((sum, e) => sum + Number(e.amount), 0)
  const lines = [`💸 <b>He apuntado ${expenses.length} gastos · ${money(total)}</b>`, '']
  expenses.forEach((e, index) => {
    const parts = [money(e.amount)]
    if (e.description) parts.push(escapeHtml(truncate(e.description, 60)))
    parts.push(expenseLabel(e.category))
    lines.push(`${index + 1}. ${parts.join(' · ')}`)
  })
  lines.push('', weekLine, '', 'Pulsa un número para corregir ese gasto.')
  return lines.join('\n')
}

function expenseBatchKeyboard(expenses: ExpenseRow[]): { inline_keyboard: InlineKeyboard } {
  const buttons = expenses.map((e, index) => ({ text: `✏️ ${index + 1}`, callback_data: `xo:${e.id}` }))
  const rows: InlineKeyboard = []
  for (let i = 0; i < buttons.length; i += 5) rows.push(buttons.slice(i, i + 5))
  rows.push([{ text: '↩️ Deshacer todos', callback_data: 'xu' }])
  return { inline_keyboard: rows }
}

async function replyWithExpenses(chatId: number, progressId: number | null, profileId: string, extracted: ExtractedExpense[]) {
  const created = await createExpenses(profileId, extracted)
  if (!created.length) {
    await editOrSend(chatId, progressId, '😕 No pude guardar el gasto. Inténtalo de nuevo en un momento.')
    return
  }
  const weekLine = await weekTotalLine(profileId)
  if (created.length === 1) {
    await editOrSend(chatId, progressId, expenseCardText(created[0], 'created', weekLine), expenseKeyboard(created[0].id))
  } else {
    await editOrSend(chatId, progressId, expenseBatchText(created, weekLine), expenseBatchKeyboard(created))
  }
}

async function handleExpenseCallback(
  query: TelegramCallbackQuery,
  action: string,
  args: string[],
  chatId: number,
  messageId: number,
  profileId: string
) {
  // Deshacer un lote de gastos: los IDs salen de los botones del mensaje
  if (action === 'xu') {
    const ids = idsFromKeyboard(query.message!, 'xo')
    if (ids.length) {
      const { error } = await supabase.from('expenses').delete().in('id', ids).eq('user_id', profileId)
      if (error) throw error
    }
    await editMessage(chatId, messageId, `🗑️ He eliminado ${ids.length === 1 ? 'el gasto' : `los ${ids.length} gastos`}.`)
    return await answerCallback(query.id, 'Gastos eliminados')
  }

  const id = args[0]
  const expense = await loadOwnedExpense(id, profileId)
  if (!expense) {
    await editMessage(chatId, messageId, '🗑️ Este gasto ya no existe.')
    return await answerCallback(query.id)
  }

  switch (action) {
    case 'xo': // abrir un gasto de un lote
      await sendTelegramMessage(chatId, expenseCardText(expense, 'open'), expenseKeyboard(id))
      return await answerCallback(query.id)

    case 'xc': // elegir categoría
      await editMessage(chatId, messageId, expenseCardText(expense, 'pick-category'), expenseCategoryKeyboard(id))
      return await answerCallback(query.id)

    case 'xs': { // poner categoría: xs:<id>:<categoría>
      const category = args[1] as ExpenseCategory
      if (!EXPENSE_CATEGORIES.includes(category)) return await answerCallback(query.id)
      const updated = await updateExpense(id, { category })
      await editMessage(chatId, messageId, expenseCardText(updated, 'updated', await weekTotalLine(profileId)), expenseKeyboard(id))
      return await answerCallback(query.id, expenseLabel(category))
    }

    case 'xb': // volver
      await editMessage(chatId, messageId, expenseCardText(expense, 'updated', await weekTotalLine(profileId)), expenseKeyboard(id))
      return await answerCallback(query.id)

    case 'xr': { // deshacer
      const { error } = await supabase.from('expenses').delete().eq('id', id)
      if (error) throw error
      await editMessage(chatId, messageId, `🗑️ Gasto eliminado: <s>${money(expense.amount)}${expense.description ? ` · ${escapeHtml(expense.description)}` : ''}</s>`)
      return await answerCallback(query.id, 'Gasto eliminado')
    }

    default:
      return await answerCallback(query.id)
  }
}

// La tarjeta de un gasto lleva su ID en los botones (xc:<id>, xr:<id>…)
function cardExpenseFrom(reply?: TelegramMessage): string | null {
  if (!reply?.from?.is_bot) return null
  for (const row of reply.reply_markup?.inline_keyboard ?? []) {
    for (const button of row) {
      const [action, id] = button.callback_data?.split(':') ?? []
      if (['xc', 'xr', 'xs', 'xb'].includes(action) && /^[0-9a-f-]{36}$/i.test(id ?? '')) return id
    }
  }
  return null
}

async function applyExpenseEdit(chatId: number, profileId: string, id: string, instruction: string) {
  if (!(await aiAllowed(chatId, profileId))) return
  const expense = await loadOwnedExpense(id, profileId)
  if (!expense) {
    await sendTelegramMessage(chatId, '🗑️ Ese gasto ya no existe.')
    return
  }
  const current = {
    amount: Number(expense.amount),
    category: expense.category,
    description: expense.description,
    date: localDay(new Date(expense.spent_at))
  }

  const parsed = await groqJson([
    {
      role: 'system',
      content: 'Aplicas cambios a un gasto apuntado por un estudiante según lo que pide. Respondes SOLO con un objeto JSON válido.'
    },
    {
      role: 'user',
      content: `Calendario (hoy es la primera línea):
${pastDaysCalendar(14)}

Gasto actual: ${JSON.stringify(current)}

Lo que pide: """${instruction}"""

Devuelve SOLO los campos que cambian; null en los que no:
{
  "amount": número o null,
  "category": "${EXPENSE_CATEGORIES.join(' | ')} | null",
  "description": "nuevo texto corto o null",
  "date": "YYYY-MM-DD del calendario o null",
  "delete": true si pide borrarlo, si no false
}
Reglas: "eran 5,20" cambia amount a 5.2; "fue ayer" cambia date; "es de transporte" cambia category.`
    }
  ], 1200)

  if (!parsed) {
    await sendTelegramMessage(chatId, '😕 No pude entender el cambio ahora mismo. Usa los botones del gasto.')
    return
  }

  if (parsed.delete === true) {
    const { error } = await supabase.from('expenses').delete().eq('id', id)
    if (error) throw error
    await sendTelegramMessage(chatId, `🗑️ Gasto eliminado: <s>${money(expense.amount)}</s>`)
    return
  }

  const changes: Partial<Pick<ExpenseRow, 'amount' | 'category' | 'description' | 'spent_at'>> = {}
  const amount = parseAmount(parsed.amount)
  if (amount !== null && amount !== Number(expense.amount)) changes.amount = amount
  if (EXPENSE_CATEGORIES.includes(parsed.category as ExpenseCategory)) changes.category = parsed.category as ExpenseCategory
  if (typeof parsed.description === 'string' && parsed.description.trim() && parsed.description.trim().toLowerCase() !== 'null') {
    changes.description = truncate(parsed.description.trim(), 80)
  }
  if (typeof parsed.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.date) && parsed.date !== current.date) {
    changes.spent_at = spentAtIso(parsed.date)
  }

  if (Object.keys(changes).length === 0) {
    await sendTelegramMessage(chatId, '🤔 No vi qué cambiar. Prueba con «eran 5,20», «es de transporte» o «fue ayer».')
    return
  }
  const updated = await updateExpense(id, changes)
  await sendTelegramMessage(chatId, expenseCardText(updated, 'updated', await weekTotalLine(profileId)), expenseKeyboard(id))
}

// «4,50», "4.50", 4.5 → 4.5; nada que no sea un importe razonable
function parseAmount(value: unknown): number | null {
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value.replace(/[^\d.,]/g, '').replace(',', '.')) : NaN
  if (!Number.isFinite(n) || n <= 0 || n >= 100000) return null
  return Math.round(n * 100) / 100
}

// ── Resúmenes: /gastos y «¿cuánto llevo?» ────────────────────────────────

async function renderSpending(profileId: string, question: SpendingQuestion): Promise<string> {
  const today = localDay(new Date())
  const from = question.from ?? weekStart(today)
  const to = question.to ?? today
  let request = supabase
    .from('expenses')
    .select(EXPENSE_SELECT)
    .eq('user_id', profileId)
    .gte('spent_at', startOfLocalDayIso(from))
    .lte('spent_at', endOfLocalDayIso(to))
  if (question.category) request = request.eq('category', question.category)
  const { data, error } = await request.order('spent_at', { ascending: false }).limit(500)
  if (error) throw error
  const rows = (data ?? []) as ExpenseRow[]

  const label = question.label ?? (question.category ? EXPENSE_CATEGORY_LABEL[question.category].name : 'Esta semana')
  const title = `💸 <b>${escapeHtml(capitalize(label))}</b>`
  if (!rows.length) return `${title}\n\nNo tienes gastos apuntados${question.category ? ' en esa categoría' : ''} en esas fechas.`

  const total = rows.reduce((sum, e) => sum + Number(e.amount), 0)
  const lines = [title, '', `Total: <b>${money(total)}</b> · ${rows.length === 1 ? '1 gasto' : `${rows.length} gastos`}`]

  if (!question.category) {
    const byCategory = new Map<ExpenseCategory, number>()
    for (const e of rows) byCategory.set(e.category, (byCategory.get(e.category) ?? 0) + Number(e.amount))
    lines.push('')
    ;[...byCategory.entries()]
      .sort((a, b) => b[1] - a[1])
      .forEach(([category, amount]) => {
        lines.push(`${expenseLabel(category)}: ${money(amount)} · ${Math.round((amount / total) * 100)} %`)
      })
  }

  lines.push('', '<b>Últimos</b>')
  rows.slice(0, 5).forEach(e => {
    const day = localDay(new Date(e.spent_at))
    const when = day === today ? 'hoy' : shortDay(day)
    lines.push(`• ${money(e.amount)} · ${escapeHtml(truncate(e.description ?? EXPENSE_CATEGORY_LABEL[e.category].name, 50))} · ${when}`)
  })
  return lines.join('\n')
}

// /gastos: la semana en curso comparada con la anterior hasta el mismo día
async function renderWeeklySpending(profileId: string, scope: 'semana' | 'mes'): Promise<string> {
  const today = localDay(new Date())
  if (scope === 'mes') {
    return await renderSpending(profileId, { from: `${today.slice(0, 7)}-01`, to: today, category: null, label: 'Este mes' })
  }
  const start = weekStart(today)
  const text = await renderSpending(profileId, { from: start, to: today, category: null, label: 'Esta semana' })
  const lastWeek = await sumExpenses(profileId, addDays(start, -7), addDays(today, -7))
  const comparison = lastWeek > 0
    ? `La semana pasada, a estas alturas, llevabas ${money(lastWeek)}.`
    : 'La semana pasada no apuntaste gastos hasta este día.'
  const budget = await weekSpendingSummary(profileId)
  const budgetLine = budget.budget !== null ? `\n\n💰 ${budget.line}` : ''
  return `${text}${budgetLine}\n\n${comparison}\n<code>/gastos mes</code> para ver el mes.`
}

// "2026-12-04 viernes (hoy)" hacia atrás: los gastos suelen ser de hoy o días pasados
function pastDaysCalendar(days: number): string {
  const today = localDay(new Date())
  const lines: string[] = []
  for (let i = 0; i < days; i++) {
    const day = addDays(today, -i)
    const label = i === 0 ? ' (hoy)' : i === 1 ? ' (ayer)' : ''
    lines.push(`${day} ${weekdayFmt.format(new Date(`${day}T12:00:00Z`))}${label}`)
  }
  return lines.join('\n')
}
