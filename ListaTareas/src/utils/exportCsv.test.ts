import { describe, expect, it } from 'vitest'
import { expensesCsv, todosCsv, toCsv } from './exportCsv'

const lines = (csv: string) => csv.replace(/^﻿/, '').trimEnd().split('\r\n')

describe('toCsv', () => {
  it('empieza con BOM y separa con punto y coma', () => {
    const csv = toCsv(['A', 'B'], [[1, 'x']])
    expect(csv.startsWith('﻿')).toBe(true)
    expect(lines(csv)).toEqual(['A;B', '1;x'])
  })

  it('entrecomilla lo que lleva separador, comillas o saltos de línea', () => {
    expect(lines(toCsv(['T'], [['uno; dos'], ['dijo "hola"'], ['a\nb']]))).toEqual([
      'T',
      '"uno; dos"',
      '"dijo ""hola"""',
      '"a\nb"'
    ])
  })

  it('vacíos para null y undefined', () => {
    expect(lines(toCsv(['A', 'B'], [[null, undefined]]))[1]).toBe(';')
  })
})

describe('todosCsv', () => {
  it('traduce estado y prioridad y resume subtareas', () => {
    const csv = todosCsv([
      {
        title: 'Taller 4',
        description: null,
        status: 'in_progress',
        priority: 'urgent',
        due_date: '2027-03-10T23:59:00-05:00',
        completed_at: null,
        created_at: '2027-03-01T08:00:00-05:00',
        category: { name: 'Cálculo II' },
        tags: [{ name: 'examen' }, { name: 'grupo' }],
        subtasks: [{ completed: true }, { completed: false }]
      }
    ])
    expect(lines(csv)[1]).toBe('Taller 4;;En curso;Urgente;Cálculo II;examen, grupo;2027-03-10 23:59;;1/2;2027-03-01 08:00')
  })
})

describe('expensesCsv', () => {
  it('importe con dos decimales y nombres en español', () => {
    const csv = expensesCsv([
      { amount: 3.5, category: 'comida', description: 'Almuerzo', spent_at: '2027-03-10T13:15:00-05:00', source: 'telegram' }
    ])
    expect(lines(csv)).toEqual([
      'Fecha;Importe;Categoría;Descripción;Apuntado desde',
      '2027-03-10 13:15;3.50;Comida;Almuerzo;Telegram'
    ])
  })
})
