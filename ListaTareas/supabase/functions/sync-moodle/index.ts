import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { corsHeadersFor, isForbiddenOrigin } from '../_shared/cors.ts'

interface MoodleEvent {
  uid: string
  summary: string
  description: string | null
  dtstart: string
  dtend: string | null
  location: string | null
  categories: string[]
  url: string | null
}

function parseICalDate(dateStr: string): string | null {
  if (!dateStr) return null
  
  const cleanDate = dateStr.split(':').pop() || dateStr
  
  try {
    if (cleanDate.includes('T')) {
      const year = parseInt(cleanDate.substring(0, 4))
      const month = parseInt(cleanDate.substring(4, 6)) - 1
      const day = parseInt(cleanDate.substring(6, 8))
      const hour = parseInt(cleanDate.substring(9, 11)) || 0
      const minute = parseInt(cleanDate.substring(11, 13)) || 0
      const second = parseInt(cleanDate.substring(13, 15)) || 0
      
      if (cleanDate.endsWith('Z')) {
        return new Date(Date.UTC(year, month, day, hour, minute, second)).toISOString()
      }
      return new Date(year, month, day, hour, minute, second).toISOString()
    }
    
    const year = parseInt(cleanDate.substring(0, 4))
    const month = parseInt(cleanDate.substring(4, 6)) - 1
    const day = parseInt(cleanDate.substring(6, 8))
    return new Date(year, month, day, 23, 59, 59).toISOString()
  } catch (e) {
    console.error('Error parsing iCal date:', dateStr, e)
    return null
  }
}

function decodeICalText(text: string): string {
  if (!text) return ''
  
  return text
    .replace(/\\n/g, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\')
    .replace(/\\N/g, '\n')
}

function extractUrlFromDescription(description: string): string | null {
  if (!description) return null
  const urlMatch = description.match(/https?:\/\/[^\s<>"]+/i)
  return urlMatch ? urlMatch[0] : null
}

function parseICalContent(icalContent: string): { events: MoodleEvent[], errors: string[] } {
  const events: MoodleEvent[] = []
  const errors: string[] = []
  
  const normalizedContent = icalContent
    .replace(/\r\n/g, '\n')
    .replace(/\n /g, '')
    .replace(/\n\t/g, '')
  
  const lines = normalizedContent.split('\n')
  
  let currentEvent: Partial<MoodleEvent> | null = null
  let inEvent = false
  
  for (const line of lines) {
    const trimmedLine = line.trim()
    
    if (trimmedLine === 'BEGIN:VEVENT') {
      inEvent = true
      currentEvent = { categories: [] }
      continue
    }
    
    if (trimmedLine === 'END:VEVENT') {
      if (currentEvent && currentEvent.uid && currentEvent.summary && currentEvent.dtstart) {
        events.push(currentEvent as MoodleEvent)
      }
      currentEvent = null
      inEvent = false
      continue
    }
    
    if (!inEvent || !currentEvent) continue
    
    const colonIndex = trimmedLine.indexOf(':')
    if (colonIndex === -1) continue
    
    const propertyPart = trimmedLine.substring(0, colonIndex)
    const valuePart = trimmedLine.substring(colonIndex + 1)
    const propertyName = propertyPart.split(';')[0].toUpperCase()
    
    switch (propertyName) {
      case 'UID':
        currentEvent.uid = valuePart
        break
      case 'SUMMARY':
        currentEvent.summary = decodeICalText(valuePart)
        break
      case 'DESCRIPTION':
        currentEvent.description = decodeICalText(valuePart)
        currentEvent.url = extractUrlFromDescription(currentEvent.description || '')
        break
      case 'DTSTART':
        currentEvent.dtstart = parseICalDate(valuePart) || new Date().toISOString()
        break
      case 'DTEND':
        currentEvent.dtend = parseICalDate(valuePart)
        break
      case 'LOCATION':
        currentEvent.location = decodeICalText(valuePart)
        break
      case 'CATEGORIES':
        currentEvent.categories = valuePart.split(',').map(c => c.trim())
        break
      case 'URL':
        if (!currentEvent.url) {
          currentEvent.url = valuePart
        }
        break
    }
  }
  
  return { events, errors }
}

serve(async (req) => {
  const corsHeaders = corsHeadersFor(req)
  if (req.method !== 'OPTIONS' && isForbiddenOrigin(req)) {
    return new Response(JSON.stringify({ error: 'Origen no permitido' }), {
      status: 403,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    })
  }

  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    // Solo usuarios con sesión: la anon key también es un JWT válido, así que
    // verify_jwt por sí solo no impide que cualquiera use esta función.
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } }
    )
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      return new Response(
        JSON.stringify({ error: 'No autorizado' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const { icalUrl } = await req.json()

    if (!icalUrl) {
      return new Response(
        JSON.stringify({ error: 'URL del calendario iCal es requerida' }),
        {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      )
    }

    // Solo URLs https públicas (evita usar la función para acceder a la red interna)
    let parsedUrl: URL
    try {
      parsedUrl = new URL(icalUrl)
    } catch {
      parsedUrl = new URL('invalid:')
    }
    const host = parsedUrl.hostname.toLowerCase()
    if (
      parsedUrl.protocol !== 'https:' ||
      host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal') ||
      /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.)/.test(host) ||
      host.startsWith('[')
    ) {
      return new Response(
        JSON.stringify({ error: 'La URL del calendario debe ser una dirección https pública' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    console.log('🔄 Obteniendo calendario desde:', icalUrl)

    // Fetch the iCal content
    const response = await fetch(icalUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; TaskManager/1.0)',
        'Accept': 'text/calendar, text/plain, */*'
      }
    })

    if (!response.ok) {
      console.error('❌ Error HTTP:', response.status, response.statusText)
      return new Response(
        JSON.stringify({ 
          error: `Error al obtener calendario: ${response.status} ${response.statusText}` 
        }),
        { 
          status: 400, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    const icalContent = await response.text()
    console.log('📅 Contenido recibido, longitud:', icalContent.length)

    // Parse the iCal content
    const { events, errors } = parseICalContent(icalContent)
    
    console.log(`✅ Parseados ${events.length} eventos`)
    if (errors.length > 0) {
      console.warn('⚠️ Errores:', errors)
    }

    // Filter only future events
    const now = new Date()
    const futureEvents = events.filter(e => new Date(e.dtstart) >= now)

    return new Response(
      JSON.stringify({
        success: true,
        events: futureEvents,
        totalEvents: events.length,
        futureEvents: futureEvents.length,
        errors
      }),
      { 
        status: 200, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    )

  } catch (error) {
    console.error('❌ Error en sync-moodle:', error)
    return new Response(
      JSON.stringify({ 
        error: error.message || 'Error interno del servidor' 
      }),
      { 
        status: 500, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    )
  }
})
