import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useDate } from './useDate'

// Miércoles 10 de marzo de 2027, 10:00 en Guayaquil (UTC-5)
const NOW = new Date('2027-03-10T10:00:00-05:00')

describe('useDate', () => {
  const { formatDueDate, isDueSoon, isOverdue, formatDate } = useDate()

  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  describe('formatDueDate', () => {
    it('sin fecha', () => {
      expect(formatDueDate(null)).toBe('Sin fecha')
    })

    it('hoy y mañana', () => {
      expect(formatDueDate('2027-03-10T23:59:00-05:00')).toBe('Hoy')
      expect(formatDueDate('2027-03-11T08:00:00-05:00')).toBe('Mañana')
    })

    it('un día de esta semana muestra su nombre', () => {
      expect(formatDueDate('2027-03-12T12:00:00-05:00')).toBe('viernes')
    })

    it('más lejos muestra día y mes', () => {
      expect(formatDueDate('2027-04-02T12:00:00-05:00')).toBe('02 abr')
    })
  })

  describe('isDueSoon', () => {
    it('es verdadero dentro del margen de días', () => {
      expect(isDueSoon('2027-03-12T10:00:00-05:00')).toBe(true)
      expect(isDueSoon('2027-03-13T10:00:00-05:00', 3)).toBe(true)
    })

    it('es falso fuera del margen, en el pasado o sin fecha', () => {
      expect(isDueSoon('2027-03-20T10:00:00-05:00')).toBe(false)
      expect(isDueSoon('2027-03-08T10:00:00-05:00')).toBe(false)
      expect(isDueSoon(null)).toBe(false)
    })
  })

  describe('isOverdue', () => {
    it('ayer está atrasada', () => {
      expect(isOverdue('2027-03-09T18:00:00-05:00')).toBe(true)
    })

    it('hoy no cuenta como atrasada aunque la hora ya pasó', () => {
      expect(isOverdue('2027-03-10T08:00:00-05:00')).toBe(false)
    })

    it('el futuro y sin fecha no están atrasados', () => {
      expect(isOverdue('2027-03-11T08:00:00-05:00')).toBe(false)
      expect(isOverdue(null)).toBe(false)
    })
  })

  it('formatDate usa español', () => {
    expect(formatDate('2027-03-10T12:00:00-05:00', 'd MMMM yyyy')).toBe('10 marzo 2027')
  })
})
