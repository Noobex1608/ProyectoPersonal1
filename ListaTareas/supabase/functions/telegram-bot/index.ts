import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const TELEGRAM_BOT_TOKEN = Deno.env.get('TELEGRAM_BOT_TOKEN')!
const GROQ_API_KEY = Deno.env.get('GROQ_API_KEY')!
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

interface TelegramUpdate {
  message?: {
    message_id: number
    from: {
      id: number
      first_name: string
      username?: string
    }
    chat: {
      id: number
    }
    text?: string
    voice?: {
      file_id: string
      duration: number
    }
  }
}

interface TaskData {
  title: string
  description?: string
  due_date?: string
  priority?: 'low' | 'medium' | 'high'
  category_id?: number
}

// Secreto que Telegram envía en cada petición del webhook
// (se configura con setWebhook?secret_token=...). Sin él, cualquiera
// podría enviar actualizaciones falsas haciéndose pasar por un usuario.
const TELEGRAM_WEBHOOK_SECRET = Deno.env.get('TELEGRAM_WEBHOOK_SECRET') ?? ''

serve(async (req) => {
  if (!TELEGRAM_WEBHOOK_SECRET || req.headers.get('X-Telegram-Bot-Api-Secret-Token') !== TELEGRAM_WEBHOOK_SECRET) {
    return new Response('Unauthorized', { status: 401 })
  }

  try {
    const update: TelegramUpdate = await req.json()
    
    if (!update.message) {
      return new Response(JSON.stringify({ ok: true }), {
        headers: { 'Content-Type': 'application/json' }
      })
    }

    const chatId = update.message.chat.id
    const userId = update.message.from.id
    
    // Manejar comando /start con parámetro de vinculación
    if (update.message.text?.startsWith('/start')) {
      const params = update.message.text.split(' ')
      
      if (params.length > 1) {
        // El deep link trae un código temporal (igual que /link), nunca un ID de usuario
        await linkWithCode(params[1].trim(), userId, chatId)
        return new Response(JSON.stringify({ ok: true }), {
          headers: { 'Content-Type': 'application/json' }
        })
      }
      
      await sendTelegramMessage(chatId, `👋 ¡Hola! Soy tu asistente de tareas.

Para vincular tu cuenta:
1. Ve a la app web
2. Entra a tu Perfil
3. Haz clic en "Vincular con Telegram"
4. Sigue las instrucciones

Una vez vinculado, podrás crear tareas enviándome mensajes de voz 🎤`)
      
      return new Response(JSON.stringify({ ok: true }), {
        headers: { 'Content-Type': 'application/json' }
      })
    }
    
    // Manejar comando /help
    if (update.message.text?.startsWith('/help')) {
      await sendTelegramMessage(chatId, `📖 **Ayuda del Bot de Tareas**

**Vincular cuenta:**
Método 1: Usa el deep link desde la app web
Método 2: Genera un código en la app y envía \`/link CODIGO\`

**Crear tarea:**
🎤 Envía un mensaje de voz describiendo tu tarea

**Ejemplos:**
• "Comprar leche mañana"
• "Llamar al doctor el viernes, es urgente"  
• "Estudiar para el examen de matemáticas"

**Comandos:**
/start - Vincular cuenta (método 1)
/link CODIGO - Vincular con código (método 2)
/help - Ver esta ayuda

¿Necesitas más ayuda? Visita la app web.`)
      
      return new Response(JSON.stringify({ ok: true }), {
        headers: { 'Content-Type': 'application/json' }
      })
    }

    // Manejar comando /link con código
    if (update.message.text?.startsWith('/link')) {
      const params = update.message.text.split(' ')
      
      if (params.length < 2) {
        await sendTelegramMessage(chatId, '❌ Uso incorrecto.\n\nEnvía: `/link CODIGO`\n\nEjemplo: `/link 123456`')
        return new Response(JSON.stringify({ ok: true }), {
          headers: { 'Content-Type': 'application/json' }
        })
      }
      
      const code = params[1].trim()
      await linkWithCode(code, userId, chatId)
      
      return new Response(JSON.stringify({ ok: true }), {
        headers: { 'Content-Type': 'application/json' }
      })
    }
    
    // Ignorar mensajes sin voz
    if (!update.message.voice) {
      await sendTelegramMessage(chatId, '❌ Por favor envía un mensaje de voz para crear una tarea.\n\nEjemplo: Graba "Comprar leche mañana" 🎤')
      return new Response(JSON.stringify({ ok: true }), {
        headers: { 'Content-Type': 'application/json' }
      })
    }

    const fileId = update.message.voice.file_id

    // 1. Notificar que se está procesando
    await sendTelegramMessage(chatId, '⏳ Procesando tu audio...')

    // 2. Descargar el archivo de audio
    const audioBuffer = await downloadTelegramAudio(fileId)
    
    // 3. Transcribir con Groq Whisper
    await sendTelegramMessage(chatId, '🎤 Transcribiendo audio...')
    const transcription = await transcribeWithGroq(audioBuffer)
    
    // 4. Extraer información de la tarea con LLM
    await sendTelegramMessage(chatId, '🤖 Analizando tarea...')
    const taskData = await extractTaskInfo(transcription)
    
    // 5. Buscar o crear usuario en Supabase basado en Telegram ID
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)
    
    // Buscar usuario vinculado a este Telegram ID
    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('id, email')
      .eq('telegram_id', userId)
      .single()
    
    if (profileError || !profile) {
      await sendTelegramMessage(
        chatId, 
        '❌ No estás vinculado a la app. Por favor usa /start para vincular tu cuenta.'
      )
      return new Response(JSON.stringify({ ok: true }), {
        headers: { 'Content-Type': 'application/json' }
      })
    }

    // 6. Crear la tarea en Supabase
    const { data: task, error: taskError } = await supabase
      .from('todos')
      .insert({
        user_id: profile.id,
        title: taskData.title,
        description: taskData.description,
        due_date: taskData.due_date,
        priority: taskData.priority || 'medium',
        status: 'pending'
      })
      .select()
      .single()

    if (taskError) {
      console.error('Error creando tarea:', taskError)
      await sendTelegramMessage(chatId, '❌ Error al crear la tarea')
      return new Response(JSON.stringify({ ok: true }), {
        headers: { 'Content-Type': 'application/json' }
      })
    }

    // 7. Confirmar creación
    const confirmMessage = `✅ Tarea creada exitosamente!

📝 **${taskData.title}**
${taskData.description ? `\n📄 ${taskData.description}` : ''}
${taskData.due_date ? `\n📅 Fecha: ${taskData.due_date}` : ''}
${taskData.priority ? `\n⚡ Prioridad: ${taskData.priority}` : ''}

🔗 Revísala en tu app web`

    await sendTelegramMessage(chatId, confirmMessage)

    return new Response(JSON.stringify({ ok: true }), {
      headers: { 'Content-Type': 'application/json' }
    })

  } catch (error) {
    console.error('Error:', error)
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    })
  }
})

// Vincular cuenta con código PIN
async function linkWithCode(
  code: string,
  telegramUserId: number,
  chatId: number
): Promise<void> {
  try {
    const supabaseAdmin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)
    
    // Validar código (6 dígitos)
    if (!/^\d{6}$/.test(code)) {
      await sendTelegramMessage(chatId, '❌ Código inválido. Debe ser de 6 dígitos.')
      return
    }

    // Buscar el código en la base de datos
    const { data: linkData, error: linkError } = await supabaseAdmin
      .from('telegram_link_codes')
      .select('user_id, created_at')
      .eq('code', code)
      .eq('used', false)
      .single()

    if (linkError || !linkData) {
      await sendTelegramMessage(chatId, '❌ Código no encontrado o ya usado.\n\nGenera un nuevo código desde la app web.')
      return
    }

    // Verificar expiración (10 minutos)
    const createdAt = new Date(linkData.created_at)
    const now = new Date()
    const minutesElapsed = (now.getTime() - createdAt.getTime()) / 1000 / 60
    
    if (minutesElapsed > 10) {
      await sendTelegramMessage(chatId, '❌ Código expirado.\n\nLos códigos son válidos por 10 minutos. Genera uno nuevo desde la app web.')
      return
    }

    // Actualizar perfil con telegram_id
    const { error: updateError } = await supabaseAdmin
      .from('profiles')
      .update({ telegram_id: telegramUserId.toString() })
      .eq('id', linkData.user_id)

    if (updateError) {
      console.error('Error updating profile:', updateError)
      await sendTelegramMessage(chatId, '❌ Error al vincular cuenta. Inténtalo nuevamente.')
      return
    }

    // Marcar código como usado
    await supabaseAdmin
      .from('telegram_link_codes')
      .update({ used: true })
      .eq('code', code)

    await sendTelegramMessage(chatId, `✅ **¡Cuenta vinculada exitosamente!**

Ahora puedes enviarme mensajes de voz para crear tareas automáticamente.

🎤 **Cómo funciona:**
1. Graba un mensaje de voz
2. Envíamelo
3. Crearé la tarea automáticamente

**Ejemplo:**
"Comprar leche mañana a las 10 AM, es urgente"

¡Pruébalo ahora! 🚀`)
  } catch (error) {
    console.error('Error in linkWithCode:', error)
    await sendTelegramMessage(chatId, '❌ Error al procesar código. Inténtalo nuevamente.')
  }
}

async function downloadTelegramAudio(fileId: string): Promise<ArrayBuffer> {
  // Obtener info del archivo
  const fileResponse = await fetch(
    `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/getFile?file_id=${fileId}`
  )
  const fileData = await fileResponse.json()
  
  if (!fileData.ok) {
    throw new Error('No se pudo obtener el archivo')
  }

  const filePath = fileData.result.file_path
  
  // Descargar el archivo
  const audioResponse = await fetch(
    `https://api.telegram.org/file/bot${TELEGRAM_BOT_TOKEN}/${filePath}`
  )
  
  return await audioResponse.arrayBuffer()
}

async function transcribeWithGroq(audioBuffer: ArrayBuffer): Promise<string> {
  const formData = new FormData()
  const audioBlob = new Blob([audioBuffer], { type: 'audio/ogg' })
  formData.append('file', audioBlob, 'audio.ogg')
  formData.append('model', 'whisper-large-v3')
  formData.append('language', 'es')
  formData.append('response_format', 'json')

  const response = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${GROQ_API_KEY}`
    },
    body: formData
  })

  if (!response.ok) {
    throw new Error('Error en transcripción')
  }

  const data = await response.json()
  return data.text
}

async function extractTaskInfo(transcription: string): Promise<TaskData> {
  const prompt = `Eres un asistente que extrae información de tareas a partir de texto.

Texto: "${transcription}"

Extrae:
1. Título de la tarea (máximo 100 caracteres, conciso)
2. Descripción (opcional, detalles adicionales)
3. Fecha de vencimiento (formato ISO YYYY-MM-DD, si se menciona)
4. Prioridad (low, medium, high basado en urgencia mencionada)

IMPORTANTE: Si el usuario dice "hoy", "mañana", "esta semana", calcula la fecha.
Hoy es: ${new Date().toISOString().split('T')[0]}

Responde SOLO con JSON válido:
{
  "title": "título aquí",
  "description": "descripción aquí o null",
  "due_date": "YYYY-MM-DD o null",
  "priority": "low/medium/high"
}`

  const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${GROQ_API_KEY}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model: 'llama-3.3-70b-versatile',
      messages: [
        { role: 'system', content: 'Eres un asistente que extrae información estructurada. Responde SOLO con JSON válido.' },
        { role: 'user', content: prompt }
      ],
      temperature: 0.3,
      response_format: { type: 'json_object' }
    })
  })

  if (!response.ok) {
    throw new Error('Error extrayendo información')
  }

  const data = await response.json()
  const content = data.choices[0].message.content
  
  try {
    return JSON.parse(content)
  } catch {
    // Fallback si el LLM no devuelve JSON válido
    return {
      title: transcription.substring(0, 100),
      description: transcription.length > 100 ? transcription : undefined,
      priority: 'medium'
    }
  }
}

async function sendTelegramMessage(chatId: number, text: string) {
  await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text: text,
      parse_mode: 'Markdown'
    })
  })
}
