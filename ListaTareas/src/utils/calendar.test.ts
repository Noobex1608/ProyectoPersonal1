import { describe, expect, it } from 'vitest'
import { buildMonth } from './calendar'

// Miércoles 10 de marzo de 2027 en Guayaquil
const NOW = new Date('2027-03-10T10:00:00-05:00')
const MARCH = new Date('2027-03-01T12:00:00-05:00')

const todo = (title: string, due: string | null, status = 'pending', priority: 'low' | 'medium' | 'high' | 'urgent' = 'medium') => ({
  title,
  due_date: due,
  status,
  priority,
  updated_at: '2027-03-01T00:00:00Z'
})

describe('buildMonth', () => {
  it('semanas de lunes a domingo que cubren el mes', () => {
    const weeks = buildMonth(MARCH, [], NOW)
    // Marzo de 2027 empieza en lunes y acaba en miércoles: 5 semanas
    expect(weeks).toHaveLength(5)
    expect(weeks[0]!.days[0]!.key).toBe('2027-03-01')
    expect(weeks[4]!.days[6]!.key).toBe('2027-04-04')
    expect(weeks[4]!.days[6]!.inMonth).toBe(false)
  })

  it('marca hoy y los días pasados', () => {
    const days = buildMonth(MARCH, [], NOW).flatMap(w => w.days)
    expect(days.find(d => d.isToday)?.key).toBe('2027-03-10')
    expect(days.find(d => d.key === '2027-03-09')?.isPast).toBe(true)
    expect(days.find(d => d.key === '2027-03-10')?.isPast).toBe(false)
  })

  it('pone las entregas pendientes en su día, por hora y prioridad, sin las hechas ni las sin fecha', () => {
    const weeks = buildMonth(MARCH, [
      todo('Tarde', '2027-03-12T18:00:00-05:00'),
      todo('Mañana urgente', '2027-03-12T08:00:00-05:00', 'in_progress', 'urgent'),
      todo('Hecha', '2027-03-12T09:00:00-05:00', 'completed'),
      todo('Sin fecha', null)
    ], NOW)
    const day = weeks.flatMap(w => w.days).find(d => d.key === '2027-03-12')!
    expect(day.items.map(t => t.title)).toEqual(['Mañana urgente', 'Tarde'])
    expect(day.load).toBe('medium')
  })

  it('carga del día y de la semana', () => {
    const at = (d: number) => `2027-03-${String(d).padStart(2, '0')}T12:00:00-05:00`
    const weeks = buildMonth(MARCH, [
      todo('a', at(15)), todo('b', at(15)), todo('c', at(15)),
      todo('d', at(17)), todo('e', at(19)),
      todo('f', at(23))
    ], NOW)
    const third = weeks[2]! // 15 al 21 de marzo
    expect(third.days[0]!.load).toBe('busy')
    expect(third.days[2]!.load).toBe('light')
    expect(third.count).toBe(5)
    expect(third.busy).toBe(true)
    expect(weeks[3]!.busy).toBe(false)
  })
})
