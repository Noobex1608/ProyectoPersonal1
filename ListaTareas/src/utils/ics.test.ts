import { describe, expect, it } from 'vitest'
import { buildCalendar, escapeText, foldLine, icsDate, type FeedTodo } from '../../supabase/functions/_shared/ics'

const NOW = new Date('2026-12-05T15:00:00Z')

const todo = (over: Partial<FeedTodo> = {}): FeedTodo => ({
  id: 't1',
  title: 'Taller 4: integrales',
  description: null,
  due_date: '2026-12-08T04:59:00Z',
  status: 'pending',
  priority: 'urgent',
  updated_at: '2026-12-01T10:00:00Z',
  category_name: 'Cálculo II',
  ...over
})

const unfold = (ics: string) => ics.replace(/\r\n /g, '')

describe('icsDate y escapeText', () => {
  it('fecha en UTC sin separadores ni milisegundos', () => {
    expect(icsDate(new Date('2026-12-08T04:59:00.000Z'))).toBe('20261208T045900Z')
  })

  it('escapa comas, punto y coma, barras y saltos de línea', () => {
    expect(escapeText('a, b; c\\d\ne')).toBe('a\\, b\\; c\\\\d\\ne')
  })
})

describe('foldLine', () => {
  it('no toca las líneas cortas', () => {
    expect(foldLine('SUMMARY:Hola')).toBe('SUMMARY:Hola')
  })

  it('parte a 75 bytes sin romper caracteres de varios bytes', () => {
    const line = 'SUMMARY:' + 'á'.repeat(60)
    const folded = foldLine(line)
    const parts = folded.split('\r\n')
    expect(parts.length).toBeGreaterThan(1)
    for (const part of parts) expect(new TextEncoder().encode(part).length).toBeLessThanOrEqual(75)
    expect(unfold(folded)).toBe(line)
  })
})

describe('buildCalendar', () => {
  it('un evento de 30 minutos que acaba a la hora límite, con la materia en el título', () => {
    const ics = unfold(buildCalendar([todo()], { appUrl: 'https://apunta.test/', now: NOW }))
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true)
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true)
    expect(ics).toContain('UID:t1@apunta')
    expect(ics).toContain('DTSTART:20261208T042900Z')
    expect(ics).toContain('DTEND:20261208T045900Z')
    expect(ics).toContain('SUMMARY:[Cálculo II] Taller 4: integrales')
    expect(ics).toContain('DESCRIPTION:Prioridad: Urgente\\n\\nVer en Apunta: https://apunta.test/todos')
    expect(ics).toContain('DTSTAMP:20261205T150000Z')
  })

  it('las hechas llevan ✓ y lo dicen', () => {
    const ics = unfold(buildCalendar([todo({ status: 'completed', category_name: null })], { appUrl: 'https://apunta.test', now: NOW }))
    expect(ics).toContain('SUMMARY:✓ Taller 4: integrales')
    expect(ics).toContain('Ya está hecha.')
  })

  it('todas las líneas terminan en CRLF y ninguna pasa de 75 bytes', () => {
    const long = todo({ description: 'Leer el capítulo completo, hacer los ejercicios; y repasar.\n'.repeat(5) })
    const ics = buildCalendar([long], { appUrl: 'https://apunta.test', now: NOW })
    expect(ics.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/)
    for (const line of ics.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75)
  })

  it('sin entregas, un calendario vacío pero válido', () => {
    const ics = buildCalendar([], { appUrl: 'https://apunta.test', now: NOW })
    expect(ics).not.toContain('BEGIN:VEVENT')
    expect(ics).toContain('X-WR-CALNAME:Apunta · Entregas')
  })
})
