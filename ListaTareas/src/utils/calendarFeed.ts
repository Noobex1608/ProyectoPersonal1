/**
 * Enlaces del calendario de entregas (Edge Function calendar-feed).
 *
 * - https: para copiar y pegar en cualquier calendario («Desde URL»).
 * - webcal: abre la suscripción directamente en Apple Calendar y Outlook.
 * - google: la pantalla de Google Calendar para añadirlo con un toque.
 */
export interface CalendarFeedUrls {
  https: string
  webcal: string
  google: string
}

export function calendarFeedUrls(supabaseUrl: string, token: string): CalendarFeedUrls {
  const https = `${supabaseUrl.replace(/\/$/, '')}/functions/v1/calendar-feed?token=${encodeURIComponent(token)}`
  const webcal = https.replace(/^https?:\/\//, 'webcal://')
  return {
    https,
    webcal,
    google: `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`
  }
}
