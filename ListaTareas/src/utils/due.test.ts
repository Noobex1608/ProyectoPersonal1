import { describe, expect, it } from 'vitest'
import { dueInfo, scoreTone } from './due'

// Miércoles 10 de marzo de 2027, 10:00 en Guayaquil
const NOW = new Date('2027-03-10T10:00:00-05:00')

describe('dueInfo', () => {
  it('sin fecha', () => {
    expect(dueInfo(null, NOW)).toMatchObject({ short: 'Sin fecha', tone: 'none' })
  })

  it.each([
    ['2027-03-08T12:00:00-05:00', 'Atrasada', 'Atrasada 2 días', 'late'],
    ['2027-03-09T23:00:00-05:00', 'Atrasada', 'Atrasada 1 día', 'late'],
    ['2027-03-10T23:59:00-05:00', 'Hoy', 'Vence hoy', 'soon'],
    ['2027-03-11T08:00:00-05:00', 'Mañana', 'Vence mañana', 'soon'],
    ['2027-03-13T08:00:00-05:00', 'En 3 días', 'Vence en 3 días', 'soon'],
    ['2027-03-20T08:00:00-05:00', 'En 10 días', 'Vence en 10 días', 'later'],
  ])('%s → %s', (date, short, long, tone) => {
    expect(dueInfo(date, NOW)).toMatchObject({ short, long, tone })
  })

  it('cuenta días de calendario, no horas', () => {
    // A las 00:30 del día siguiente sigue siendo «Mañana» aunque falten 14 h
    expect(dueInfo('2027-03-11T00:30:00-05:00', NOW).short).toBe('Mañana')
  })

  it('da la fecha en español', () => {
    expect(dueInfo('2027-03-15T10:00:00-05:00', NOW).date).toBe('lunes 15 de marzo')
  })
})

describe('scoreTone', () => {
  it.each([
    [100, 'good'],
    [70, 'good'],
    [69, 'soon'],
    [50, 'soon'],
    [49, 'late'],
  ])('%i → %s', (score, tone) => {
    expect(scoreTone(score)).toBe(tone)
  })
})
