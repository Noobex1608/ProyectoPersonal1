import { describe, expect, it } from 'vitest'
import { calendarFeedUrls } from './calendarFeed'

describe('calendarFeedUrls', () => {
  const urls = calendarFeedUrls('https://abc.supabase.co/', 'f00d'.repeat(12))

  it('enlace https a la función, sin barra doble', () => {
    expect(urls.https).toBe(`https://abc.supabase.co/functions/v1/calendar-feed?token=${'f00d'.repeat(12)}`)
  })

  it('webcal para los calendarios del sistema', () => {
    expect(urls.webcal).toBe(`webcal://abc.supabase.co/functions/v1/calendar-feed?token=${'f00d'.repeat(12)}`)
  })

  it('Google Calendar recibe el webcal codificado en cid', () => {
    const google = new URL(urls.google)
    expect(google.origin).toBe('https://calendar.google.com')
    expect(google.searchParams.get('cid')).toBe(urls.webcal)
  })
})
