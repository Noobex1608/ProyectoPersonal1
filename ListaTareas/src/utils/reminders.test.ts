import { describe, expect, it } from 'vitest'
import {
  MAX_REMINDERS,
  addReminder,
  nextReminderTime,
  parseReminders,
  reminderLabel,
  reminderTime,
  silentReminders,
  sortReminders
} from './reminders'

const DUE = '2026-12-10T22:00:00.000Z'
const NOW = new Date('2026-12-08T12:00:00.000Z')

describe('reminders', () => {
  it('descarta lo que no es un recordatorio', () => {
    expect(parseReminders(null)).toEqual([])
    expect(parseReminders('[]')).toEqual([])
    expect(
      parseReminders([{ before: 60 }, { before: -5 }, { before: 1.5 }, { at: 'mañana' }, { at: '2026-12-09T13:00:00Z' }, 7])
    ).toEqual([{ before: 60 }, { at: '2026-12-09T13:00:00.000Z' }])
  })

  it('no repite ni pasa del máximo', () => {
    let list = addReminder([], { before: 60 })
    list = addReminder(list, { before: 60 })
    expect(list).toHaveLength(1)
    list = addReminder(list, { at: '2026-12-09T13:00:00Z' })
    expect(addReminder(list, { at: '2026-12-09T13:00:00.000Z' })).toHaveLength(2)
    for (let i = 0; i < 10; i++) list = addReminder(list, { before: i * 10 + 1 })
    expect(list).toHaveLength(MAX_REMINDERS)
  })

  it('calcula la hora: relativa a la entrega o exacta', () => {
    expect(reminderTime({ before: 1440 }, DUE)?.toISOString()).toBe('2026-12-09T22:00:00.000Z')
    expect(reminderTime({ before: 60 }, null)).toBeNull()
    expect(reminderTime({ at: '2026-12-09T13:00:00.000Z' }, null)?.toISOString()).toBe('2026-12-09T13:00:00.000Z')
  })

  it('el próximo aviso es el más cercano que aún no pasó', () => {
    const list = [{ before: 0 }, { before: 2880 * 2 }, { at: '2026-12-09T13:00:00Z' }]
    expect(nextReminderTime(list, DUE, NOW)?.toISOString()).toBe('2026-12-09T13:00:00.000Z')
    expect(nextReminderTime([{ before: 60 }], null, NOW)).toBeNull()
    expect(nextReminderTime(undefined, DUE, NOW)).toBeNull()
  })

  it('señala los que ya no van a sonar', () => {
    const list = [{ before: 60 }, { before: 10080 }, { at: '2026-12-01T10:00:00Z' }]
    expect(silentReminders(list, DUE, NOW)).toEqual([{ before: 10080 }, { at: '2026-12-01T10:00:00Z' }])
    expect(silentReminders([{ before: 60 }], null, NOW)).toEqual([{ before: 60 }])
  })

  it('ordena por cuándo suenan', () => {
    const list = [{ before: 0 }, { before: 60 }, { before: 1440 }]
    expect(sortReminders(list, DUE)).toEqual([{ before: 1440 }, { before: 60 }, { before: 0 }])
  })

  it('nombres legibles', () => {
    expect(reminderLabel({ before: 1440 })).toBe('1 día antes')
    expect(reminderLabel({ before: 120 })).toBe('2 horas antes')
    expect(reminderLabel({ before: 4320 })).toBe('3 días antes')
    expect(reminderLabel({ before: 45 })).toBe('45 min antes')
  })
})
