import { describe, expect, it } from 'vitest'
import { exampleWeek, todayParts } from './authWeek'

describe('exampleWeek', () => {
  const sunday = new Date(2026, 11, 6, 21, 30)

  it('son siete días seguidos y el primero es hoy', () => {
    const week = exampleWeek(sunday)
    expect(week).toHaveLength(7)
    expect(week.map((d) => d.day)).toEqual([6, 7, 8, 9, 10, 11, 12])
    expect(week.filter((d) => d.isToday).map((d) => d.day)).toEqual([6])
  })

  it('cruza de mes sin saltarse días', () => {
    expect(exampleWeek(new Date(2026, 0, 29)).map((d) => d.day)).toEqual([29, 30, 31, 1, 2, 3, 4])
  })

  it('las entregas de ejemplo llevan su aviso en palabras', () => {
    const week = exampleWeek(sunday)
    expect(week[1]?.task?.chip).toEqual({ label: 'Urgente', tone: 'urgent' })
    expect(week[3]?.task?.chip?.label).toBe('En 3 días')
    expect(week[2]?.task).toBeUndefined()
  })
})

describe('todayParts', () => {
  it('da el día de la semana con mayúscula y la fecha en español', () => {
    expect(todayParts(new Date(2026, 11, 6))).toEqual({ weekday: 'Domingo', date: '6 de diciembre' })
  })
})
