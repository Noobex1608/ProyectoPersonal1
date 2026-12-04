/**
 * Webhook del bot de Telegram de Apunta.
 *
 * - /start CODIGO y /link CODIGO vinculan la cuenta con un código temporal.
 * - Un mensaje de texto o un audio (nota de voz o archivo) se convierte en tarea;
 *   los audios se transcriben antes con Groq Whisper.
 * - Cada tarea creada llega con botones para corregir título, fecha y prioridad, o deshacerla.
 * - /hoy y /semana listan lo pendiente con un botón para marcar cada tarea como hecha.
 *
 * Telegram reenvía la misma actualización mientras el webhook no responda 200,
 * así que esta función SIEMPRE responde 200 a una petición autenticada: los
 * fallos se le cuentan al usuario por el chat y se registran en los logs.
 *
 * Secrets: TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET, GROQ_API_KEY,
 * APP_TIMEZONE (opcional, por defecto UTC), APP_URL (opcional).
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const TELEGRAM_BOT_TOKEN = Deno.env.get('TELEGRAM_BOT_TOKEN') ?? ''
const TELEGRAM_WEBHOOK_SECRET = Deno.env.get('TELEGRAM_WEBHOOK_SECRET') ?? ''
const GROQ_API_KEY = Deno.env.get('GROQ_API_KEY') ?? ''
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const APP_TIMEZONE = Deno.env.get('APP_TIMEZONE') ?? 'UTC'
const APP_URL = (Deno.env.get('APP_URL') ?? '').replace(/\/$/, '')

// Se prueban en orden; si el primero no está disponible se usa el siguiente.
// Groq retiró los modelos Llama 3.x en agosto de 2026.
const GROQ_CHAT_MODELS = ['openai/gpt-oss-120b', 'openai/gpt-oss-20b']
const WHISPER_MODEL = 'whisper-large-v3'

// Telegram corta el webhook si tarda demasiado; los audios largos no compensan
const MAX_AUDIO_SECONDS = 120
const MAX_TEXT_CHARS = 1000
const MAX_LIST_ITEMS = 15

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
  reply_to_message?: TelegramMessage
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

interface TaskData {
  is_task: boolean
  title: string
  description: string | null
  due_day: string | null
  priority: Priority
}

interface TodoRow {
  id: string
  user_id: string
  title: string
  description: string | null
  due_date: string | null
  priority: Priority
  status: string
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
    await handleCallback(update.callback_query)
    return ok()
  }

  const message = update.message
  // Solo chats privados: en un grupo cualquiera podría crear tareas en tu cuenta
  if (!message || !message.from || message.chat.type !== 'private') return ok()

  try {
    await handleMessage(message)
  } catch (error) {
    console.error(`Error procesando la actualización ${update.update_id}:`, error)
    await sendTelegramMessage(
      message.chat.id,
      '😕 No pude procesar ese mensaje. Inténtalo de nuevo en un momento; si sigue fallando, crea la tarea desde la app.'
    )
  }
  return ok()
})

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
      '<b>Crear una tarea</b>',
      'Escríbeme o mándame una nota de voz 🎤, por ejemplo:',
      '• «Entregar el informe de física el viernes»',
      '• «Examen de cálculo mañana, es urgente»',
      'Si algo no sale bien, corrígelo con los botones que aparecen debajo.',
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

  const audio = message.voice ?? message.audio
  if (!audio && !text) {
    await sendTelegramMessage(chatId, '✍️ Escríbeme la tarea o mándame una nota de voz, por ejemplo: «Entregar el informe de física el viernes».')
    return
  }

  let source: string
  let progressId: number | null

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
    await editOrSend(chatId, progressId, `⏳ Creando la tarea…\n\n<i>«${escapeHtml(source)}»</i>`)
  } else {
    if (text.length > MAX_TEXT_CHARS) {
      await sendTelegramMessage(chatId, '✂️ Ese mensaje es muy largo. Escribe la tarea en unas pocas frases.')
      return
    }
    source = text
    progressId = await sendTelegramMessage(chatId, '⏳ Creando la tarea…')
  }

  const taskData = await extractTaskInfo(source)

  if (!taskData.is_task) {
    await editOrSend(chatId, progressId, [
      '🤔 No parece una tarea, así que no he creado nada.',
      '',
      'Prueba con algo como «Entregar el informe de física el viernes», o usa /hoy para ver lo pendiente.'
    ].join('\n'))
    return
  }

  const { data: created, error: taskError } = await supabase
    .from('todos')
    .insert({
      user_id: profileId,
      title: taskData.title,
      description: taskData.description,
      due_date: taskData.due_day ? endOfLocalDayIso(taskData.due_day) : null,
      priority: taskData.priority,
      status: 'pending'
    })
    .select('id, user_id, title, description, due_date, priority, status')
    .single()

  if (taskError || !created) {
    console.error('Error creando tarea:', taskError)
    await editOrSend(chatId, progressId, '😕 No pude guardar la tarea. Inténtalo de nuevo en un momento.')
    return
  }

  await editOrSend(chatId, progressId, taskCardText(created as TodoRow, 'created'), mainKeyboard(created.id))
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

    // Marcar como hecha desde /hoy o /semana: dn:<h|w>:<id>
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
      const view = await renderTaskList(profileId, scope === 'w' ? 'w' : 'h')
      await editMessage(chatId, messageId, view.text, view.markup)
      return await answerCallback(query.id, `✅ Hecha: ${truncate(task.title, 60)}`)
    }

    const id = args[0]
    const task = await loadOwnedTask(id, profileId)
    if (!task) {
      await editMessage(chatId, messageId, '🗑️ Esta tarea ya no existe.')
      return await answerCallback(query.id)
    }

    switch (action) {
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

function taskCardText(task: TodoRow, state: 'created' | 'updated' | 'pick-date' | 'pick-priority'): string {
  const heading = {
    created: '✅ <b>Tarea creada</b>',
    updated: '✏️ <b>Tarea actualizada</b>',
    'pick-date': '📅 <b>¿Para cuándo es?</b>',
    'pick-priority': '⚡ <b>¿Qué prioridad tiene?</b>'
  }[state]

  const lines = [heading, '', `📝 ${escapeHtml(task.title)}`]
  if (task.description) lines.push(`📄 ${escapeHtml(truncate(task.description, 300))}`)
  lines.push(task.due_date ? `📅 ${capitalize(formatDay(localDay(new Date(task.due_date))))}` : '📅 Sin fecha')
  lines.push(`⚡ Prioridad: ${PRIORITY_LABEL[task.priority] ?? task.priority}`)
  if (state === 'created') lines.push('', '¿Algo no cuadra? Corrígelo con los botones.')
  return lines.join('\n')
}

// ── /hoy y /semana ───────────────────────────────────────────────────────

async function renderTaskList(profileId: string, scope: 'h' | 'w'): Promise<{ text: string; markup?: { inline_keyboard: InlineKeyboard } }> {
  const today = localDay(new Date())
  const lastDay = addDays(today, scope === 'h' ? 0 : 7)

  const { data, error } = await supabase
    .from('todos')
    .select('id, user_id, title, description, due_date, priority, status')
    .eq('user_id', profileId)
    .in('status', ['pending', 'in_progress'])
    .not('due_date', 'is', null)
    .lte('due_date', endOfLocalDayIso(lastDay))
    .order('due_date', { ascending: true })
    .limit(MAX_LIST_ITEMS + 1)

  if (error) throw error
  const tasks = (data ?? []) as TodoRow[]
  const title = scope === 'h'
    ? `📋 <b>Para hoy</b> · ${formatDay(today)}`
    : '🗓️ <b>Próximos 7 días</b>'

  if (tasks.length === 0) {
    return {
      text: scope === 'h'
        ? `${title}\n\n🎉 No tienes nada para hoy ni atrasado.\nUsa /semana para ver lo que viene.`
        : `${title}\n\n🎉 No tienes entregas en los próximos 7 días.`
    }
  }

  const shown = tasks.slice(0, MAX_LIST_ITEMS)
  const lines = [title]
  let currentGroup = ''
  shown.forEach((task, index) => {
    const day = localDay(new Date(task.due_date!))
    const diff = dayDiff(day, today)
    const group = diff < 0 ? 'Atrasadas' : diff === 0 ? 'Hoy' : diff === 1 ? 'Mañana' : capitalize(formatDay(day))
    if (group !== currentGroup) {
      lines.push('', `<b>${group}</b>`)
      currentGroup = group
    }
    const late = diff < 0 ? ` · ${-diff === 1 ? 'ayer' : `hace ${-diff} días`}` : ''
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
    .select('id, user_id, title, description, due_date, priority, status')
    .eq('id', id)
    .eq('user_id', profileId)
    .maybeSingle()
  return (data as TodoRow) ?? null
}

async function updateTask(id: string, changes: Partial<Pick<TodoRow, 'title' | 'due_date' | 'priority'>>): Promise<TodoRow> {
  const { data, error } = await supabase
    .from('todos')
    .update(changes)
    .eq('id', id)
    .select('id, user_id, title, description, due_date, priority, status')
    .single()
  if (error || !data) throw error ?? new Error('La tarea no se actualizó')
  return data as TodoRow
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

// Si el modelo falla o responde algo inválido, la tarea se crea igual con el texto
async function extractTaskInfo(source: string): Promise<TaskData> {
  const fallback: TaskData = {
    is_task: true,
    title: truncate(source.split(/[.,;]/)[0].trim() || source, 80),
    description: source.length > 100 ? source : null,
    due_day: null,
    priority: 'medium'
  }

  // El modelo calcula mal fechas relativas: se le da el calendario ya resuelto
  const calendar = nextDaysCalendar(14)
  const messages = [
    {
      role: 'system',
      content: 'Conviertes mensajes de estudiantes (escritos o notas de voz transcritas) en una tarea. Respondes SOLO con un objeto JSON válido, sin texto antes ni después.'
    },
    {
      role: 'user',
      content: `Calendario (hoy es la primera línea):
${calendar}

Mensaje: """${source}"""

Devuelve este JSON:
{
  "is_task": true o false,
  "title": "qué hay que hacer, breve, en infinitivo, máximo 60 caracteres, sin la fecha",
  "description": "detalles útiles que no caben en el título, o null",
  "due_date": "YYYY-MM-DD tomado del calendario si se menciona un día, o null",
  "priority": "low | medium | high | urgent"
}

is_task es false solo si el mensaje no pide hacer nada: un saludo, un agradecimiento, una pregunta sobre el bot o texto sin sentido. Ante la duda, true.
Reglas para la fecha: "hoy" y "mañana" son las dos primeras líneas; un día de la semana ("el lunes", "para el viernes") es la PRÓXIMA aparición de ese día en el calendario, nunca hoy; "el 12" es el próximo día 12.
Reglas para la prioridad: urgent si lo dice o vence hoy o mañana; high si es un examen, entrega final o vence en 3 días; low si es opcional; si no, medium.`
    }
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
          max_completion_tokens: 1500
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
      return normalizeTask(parsed, fallback)
    } catch (error) {
      console.error(`Error extrayendo la tarea con ${model}:`, error)
    }
  }

  return fallback
}

// El modelo puede inventar campos o formatos: solo pasa lo que la tabla acepta
function normalizeTask(raw: Record<string, unknown>, fallback: TaskData): TaskData {
  const title = typeof raw.title === 'string' && raw.title.trim() ? truncate(raw.title.trim(), 100) : fallback.title
  const description =
    typeof raw.description === 'string' && raw.description.trim() && raw.description.trim().toLowerCase() !== 'null'
      ? raw.description.trim()
      : null
  const dueDay =
    typeof raw.due_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.due_date) && !isNaN(Date.parse(raw.due_date))
      ? raw.due_date
      : null
  const priority = PRIORITIES.includes(raw.priority as Priority) ? (raw.priority as Priority) : 'medium'
  return { is_task: raw.is_task !== false, title, description, due_day: dueDay, priority }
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
