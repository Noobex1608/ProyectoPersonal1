/**
 * Webhook del bot de Telegram de Apunta.
 *
 * - /start CODIGO y /link CODIGO vinculan la cuenta con un código temporal.
 * - Un audio (nota de voz o archivo) se transcribe con Groq Whisper y se convierte en tarea.
 *
 * Telegram reenvía la misma actualización mientras el webhook no responda 200,
 * así que esta función SIEMPRE responde 200 a una petición autenticada: los
 * fallos se le cuentan al usuario por el chat y se registran en los logs.
 *
 * Secrets: TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET, GROQ_API_KEY,
 * APP_TIMEZONE (opcional, por defecto UTC).
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const TELEGRAM_BOT_TOKEN = Deno.env.get('TELEGRAM_BOT_TOKEN') ?? ''
const TELEGRAM_WEBHOOK_SECRET = Deno.env.get('TELEGRAM_WEBHOOK_SECRET') ?? ''
const GROQ_API_KEY = Deno.env.get('GROQ_API_KEY') ?? ''
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const APP_TIMEZONE = Deno.env.get('APP_TIMEZONE') ?? 'UTC'

// Se prueban en orden; si el primero no está disponible se usa el siguiente.
// Groq retiró los modelos Llama 3.x en agosto de 2026.
const GROQ_CHAT_MODELS = ['openai/gpt-oss-120b', 'openai/gpt-oss-20b']
const WHISPER_MODEL = 'whisper-large-v3'

// Telegram corta el webhook si tarda demasiado; los audios largos no compensan
const MAX_AUDIO_SECONDS = 120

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

interface TelegramUpdate {
  update_id: number
  message?: {
    message_id: number
    from: { id: number; first_name: string; username?: string }
    chat: { id: number }
    text?: string
    voice?: TelegramAudio
    audio?: TelegramAudio
  }
}

interface TaskData {
  title: string
  description: string | null
  due_date: string | null
  priority: Priority
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)

const ok = () =>
  new Response(JSON.stringify({ ok: true }), {
    headers: { 'Content-Type': 'application/json' }
  })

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

  const message = update.message
  if (!message) return ok()

  const chatId = message.chat.id
  try {
    await handleMessage(message)
  } catch (error) {
    console.error(`Error procesando la actualización ${update.update_id}:`, error)
    await sendTelegramMessage(
      chatId,
      '😕 No pude procesar ese mensaje. Inténtalo de nuevo en un momento; si sigue fallando, crea la tarea desde la app.'
    )
  }
  return ok()
})

async function handleMessage(message: NonNullable<TelegramUpdate['message']>) {
  const chatId = message.chat.id
  const telegramUserId = message.from.id
  const text = message.text?.trim() ?? ''

  if (text.startsWith('/start')) {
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
      'Después podrás crear tareas enviándome notas de voz 🎤'
    ].join('\n'))
    return
  }

  if (text.startsWith('/help')) {
    await sendTelegramMessage(chatId, [
      '📖 <b>Ayuda</b>',
      '',
      '<b>Vincular cuenta</b>',
      '• Usa el enlace desde tu Perfil en Apunta, o',
      '• Genera un código y envía <code>/link CODIGO</code>',
      '',
      '<b>Crear una tarea</b>',
      '🎤 Envía una nota de voz describiéndola, por ejemplo:',
      '• «Entregar el informe de física el viernes»',
      '• «Estudiar para el examen de cálculo mañana, es urgente»',
      '',
      '<b>Comandos</b>',
      '/link CODIGO: vincular con código',
      '/help: ver esta ayuda'
    ].join('\n'))
    return
  }

  if (text.startsWith('/link')) {
    const code = text.split(/\s+/)[1]
    if (!code) {
      await sendTelegramMessage(chatId, 'Envía el código así: <code>/link 123456</code>')
      return
    }
    await linkWithCode(code, telegramUserId, chatId)
    return
  }

  const audio = message.voice ?? message.audio
  if (!audio) {
    await sendTelegramMessage(chatId, '🎤 Envíame una nota de voz con la tarea, por ejemplo: «Entregar el informe de física el viernes».')
    return
  }

  // Antes de gastar en transcribir, comprobar que la cuenta está vinculada
  const { data: profile } = await supabase
    .from('profiles')
    .select('id')
    .eq('telegram_id', telegramUserId)
    .maybeSingle()

  if (!profile) {
    await sendTelegramMessage(chatId, '🔗 Aún no has vinculado tu cuenta. Hazlo desde tu Perfil en Apunta o envía /help para ver cómo.')
    return
  }

  if (audio.duration > MAX_AUDIO_SECONDS) {
    await sendTelegramMessage(chatId, `⏱️ El audio es muy largo. Envía uno de menos de ${MAX_AUDIO_SECONDS / 60} minutos.`)
    return
  }

  const progressId = await sendTelegramMessage(chatId, '⏳ Escuchando tu audio…')

  const audioFile = await downloadTelegramFile(audio.file_id)
  const transcription = (await transcribeWithGroq(audioFile, audio.mime_type)).trim()

  if (!transcription) {
    await editOrSend(chatId, progressId, '🤔 No entendí nada en el audio. ¿Puedes repetirlo hablando un poco más claro?')
    return
  }

  await editOrSend(chatId, progressId, `⏳ Creando la tarea…\n\n<i>«${escapeHtml(transcription)}»</i>`)

  const taskData = await extractTaskInfo(transcription)

  const { error: taskError } = await supabase.from('todos').insert({
    user_id: profile.id,
    title: taskData.title,
    description: taskData.description,
    due_date: taskData.due_date,
    priority: taskData.priority,
    status: 'pending'
  })

  if (taskError) {
    console.error('Error creando tarea:', taskError)
    await editOrSend(chatId, progressId, '😕 No pude guardar la tarea. Inténtalo de nuevo en un momento.')
    return
  }

  const lines = [`✅ <b>Tarea creada</b>`, '', `📝 ${escapeHtml(taskData.title)}`]
  if (taskData.description) lines.push(`📄 ${escapeHtml(taskData.description)}`)
  if (taskData.due_date) lines.push(`📅 ${formatDate(taskData.due_date)}`)
  lines.push(`⚡ Prioridad: ${PRIORITY_LABEL[taskData.priority]}`)
  lines.push('', 'Ya la tienes en Apunta.')

  await editOrSend(chatId, progressId, lines.join('\n'))
}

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
    'Envíame una nota de voz y la convierto en tarea. Por ejemplo:',
    '«Entregar el informe de física el viernes, es urgente»'
  ].join('\n'))
}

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

// Si el modelo falla o responde algo inválido, la tarea se crea igual con la transcripción
async function extractTaskInfo(transcription: string): Promise<TaskData> {
  const fallback: TaskData = {
    title: truncate(transcription.split(/[.,;]/)[0].trim() || transcription, 80),
    description: transcription.length > 100 ? transcription : null,
    due_date: null,
    priority: 'medium'
  }

  // El modelo calcula mal fechas relativas: se le da el calendario ya resuelto
  const calendar = nextDaysCalendar(14)
  const messages = [
    {
      role: 'system',
      content: 'Conviertes notas de voz de estudiantes en una tarea. Respondes SOLO con un objeto JSON válido, sin texto antes ni después.'
    },
    {
      role: 'user',
      content: `Calendario (hoy es la primera línea):
${calendar}

Nota de voz transcrita: """${transcription}"""

Devuelve este JSON:
{
  "title": "qué hay que hacer, breve, en infinitivo, máximo 60 caracteres, sin la fecha",
  "description": "detalles útiles que no caben en el título, o null",
  "due_date": "YYYY-MM-DD tomado del calendario si se menciona un día, o null",
  "priority": "low | medium | high | urgent"
}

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
  const dueDate =
    typeof raw.due_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.due_date) && !isNaN(Date.parse(raw.due_date))
      ? raw.due_date
      : null
  const priority = PRIORITIES.includes(raw.priority as Priority) ? (raw.priority as Priority) : 'medium'
  return { title, description, due_date: dueDate, priority }
}

async function sendTelegramMessage(chatId: number, text: string): Promise<number | null> {
  try {
    const response = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'HTML' })
    })
    const data = await response.json()
    if (!data.ok) {
      console.error('sendMessage falló:', data.description)
      return null
    }
    return data.result.message_id
  } catch (error) {
    console.error('sendMessage falló:', error)
    return null
  }
}

// Reutiliza el mensaje de progreso para no llenar el chat de avisos
async function editOrSend(chatId: number, messageId: number | null, text: string) {
  if (messageId !== null) {
    try {
      const response = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/editMessageText`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, message_id: messageId, text, parse_mode: 'HTML' })
      })
      const data = await response.json()
      if (data.ok) return
      console.error('editMessageText falló:', data.description)
    } catch (error) {
      console.error('editMessageText falló:', error)
    }
  }
  await sendTelegramMessage(chatId, text)
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text
}

// "2026-12-04 viernes" para hoy y los días siguientes, en la zona horaria de la app
function nextDaysCalendar(days: number): string {
  const isoFmt = new Intl.DateTimeFormat('en-CA', { timeZone: APP_TIMEZONE })
  const dayFmt = new Intl.DateTimeFormat('es', { timeZone: APP_TIMEZONE, weekday: 'long' })
  const lines: string[] = []
  for (let i = 0; i < days; i++) {
    const d = new Date(Date.now() + i * 86400000)
    const label = i === 0 ? ' (hoy)' : i === 1 ? ' (mañana)' : ''
    lines.push(`${isoFmt.format(d)} ${dayFmt.format(d)}${label}`)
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

function formatDate(isoDate: string): string {
  // Mediodía UTC para que la zona horaria no mueva el día
  return new Intl.DateTimeFormat('es', {
    timeZone: 'UTC',
    weekday: 'long',
    day: 'numeric',
    month: 'long'
  }).format(new Date(`${isoDate}T12:00:00Z`))
}
