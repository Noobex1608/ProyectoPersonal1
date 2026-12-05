import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { determinePriority, filterMoodleAssignments, moodleEventToTask, parseICalContent, type MoodleEvent } from './moodle'

const NOW = new Date('2027-03-10T10:00:00Z')

const ICAL = [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'BEGIN:VEVENT',
  'UID:1234@moodle.uni.edu',
  'SUMMARY:[MAT101] Entrega del taller 2 vence',
  'DESCRIPTION:Sube el PDF\\, por favor.\\nMás info: https://moodle.uni.edu/mod/assign/view.php?id=9',
  'DTSTART:20270312T235900Z',
  'CATEGORIES:Cálculo I',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:5678@moodle.uni.edu',
  'SUMMARY:Examen parcial',
  'DTSTART;VALUE=DATE:20270320',
  'END:VEVENT',
  // Evento incompleto (sin UID): se descarta
  'BEGIN:VEVENT',
  'SUMMARY:Sin identificador',
  'DTSTART:20270320T100000Z',
  'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n')

function event(overrides: Partial<MoodleEvent> = {}): MoodleEvent {
  return {
    uid: 'x',
    summary: 'Evento',
    description: null,
    dtstart: new Date('2027-03-15T10:00:00Z'),
    dtend: null,
    location: null,
    categories: [],
    url: null,
    ...overrides,
  }
}

describe('parseICalContent', () => {
  it('lee los eventos completos y descarta los que no tienen UID', () => {
    const { events } = parseICalContent(ICAL)
    expect(events.map(e => e.uid)).toEqual(['1234@moodle.uni.edu', '5678@moodle.uni.edu'])
  })

  it('decodifica el texto escapado y extrae la URL de la descripción', () => {
    const first = parseICalContent(ICAL).events[0]!
    expect(first.description).toBe('Sube el PDF, por favor.\nMás info: https://moodle.uni.edu/mod/assign/view.php?id=9')
    expect(first.url).toBe('https://moodle.uni.edu/mod/assign/view.php?id=9')
    expect(first.categories).toEqual(['Cálculo I'])
  })

  it('interpreta fechas UTC y fechas de día completo', () => {
    const [first, second] = parseICalContent(ICAL).events as [MoodleEvent, MoodleEvent]
    expect(first.dtstart.toISOString()).toBe('2027-03-12T23:59:00.000Z')
    // Un evento de día completo vence al final de ese día (hora local)
    expect(second.dtstart.getDate()).toBe(20)
    expect(second.dtstart.getHours()).toBe(23)
  })

  it('une las líneas plegadas del formato iCal', () => {
    const folded = 'BEGIN:VEVENT\r\nUID:1\r\nSUMMARY:Entrega muy\r\n  larga\r\nDTSTART:20270312T100000Z\r\nEND:VEVENT'
    expect(parseICalContent(folded).events[0]!.summary).toBe('Entrega muy larga')
  })
})

describe('con la fecha fijada', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
  })
  afterEach(() => vi.useRealTimers())

  describe('determinePriority', () => {
    it.each([
      [2, 'urgent'],
      [30, 'high'],
      [100, 'medium'],
      [200, 'low'],
    ])('a %i horas es %s', (hours, expected) => {
      expect(determinePriority(new Date(NOW.getTime() + hours * 3_600_000))).toBe(expected)
    })
  })

  describe('filterMoodleAssignments', () => {
    it('excluye los eventos de asistencia aunque sean futuros', () => {
      expect(filterMoodleAssignments([event({ summary: 'Asistencia semana 3' })])).toEqual([])
    })

    it('incluye tareas por categoría, por título o por ser futuras', () => {
      const past = new Date('2027-01-01T00:00:00Z')
      const kept = filterMoodleAssignments([
        event({ uid: 'cat', dtstart: past, categories: ['Quiz'] }),
        event({ uid: 'title', dtstart: past, summary: 'Fecha límite del ensayo' }),
        event({ uid: 'future' }),
        event({ uid: 'old', dtstart: past, summary: 'Clase grabada' }),
      ])
      expect(kept.map(e => e.uid)).toEqual(['cat', 'title', 'future'])
    })
  })

  describe('moodleEventToTask', () => {
    it('limpia el título y arma la tarea', () => {
      const first = parseICalContent(ICAL).events[0]!
      const task = moodleEventToTask(first)
      expect(task).toMatchObject({
        title: 'Entrega del taller 2',
        due_date: '2027-03-12T23:59:00.000Z',
        priority: 'high',
        status: 'pending',
        moodle_uid: '1234@moodle.uni.edu',
        course_name: 'Cálculo I',
      })
      expect(task.description).toContain('🔗 https://moodle.uni.edu/mod/assign/view.php?id=9')
    })

    it('sin descripción usa solo el enlace', () => {
      const task = moodleEventToTask(event({ url: 'https://moodle.uni.edu/x' }))
      expect(task.description).toBe('🔗 https://moodle.uni.edu/x')
    })
  })
})
