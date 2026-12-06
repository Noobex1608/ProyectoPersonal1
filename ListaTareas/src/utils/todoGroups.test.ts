import { describe, expect, it } from 'vitest'
import type { Priority } from '@/interfaces'
import {
  byDueThenPriority,
  nextTodo,
  groupByDue,
  groupCompleted,
  openTodosSummary,
  searchTodos,
  type GroupableTodo,
} from './todoGroups'

// Miércoles 10 de marzo de 2027, 10:00 en Guayaquil
const NOW = new Date('2027-03-10T10:00:00-05:00')

function todo(title: string, due_date: string | null, priority: Priority = 'medium', extra: Partial<GroupableTodo> = {}): GroupableTodo {
  return { title, due_date, priority, updated_at: '2027-03-01T00:00:00Z', ...extra }
}

describe('byDueThenPriority', () => {
  it('fecha antes que prioridad y sin fecha al final', () => {
    const list = [
      todo('sin fecha urgente', null, 'urgent'),
      todo('viernes baja', '2027-03-12T10:00:00-05:00', 'low'),
      todo('jueves baja', '2027-03-11T10:00:00-05:00', 'low'),
      todo('viernes urgente', '2027-03-12T10:00:00-05:00', 'urgent'),
    ]
    expect([...list].sort(byDueThenPriority).map(t => t.title)).toEqual([
      'jueves baja',
      'viernes urgente',
      'viernes baja',
      'sin fecha urgente',
    ])
  })
})

describe('searchTodos', () => {
  const list = [
    todo('Informe de física', null, 'medium', { category: { name: 'Laboratorio' } }),
    todo('Comprar pan', null, 'low', { description: 'Integral', tags: [{ name: 'Casa' }] }),
  ]

  it('busca en título, descripción, categoría y etiquetas', () => {
    expect(searchTodos(list, 'FÍSICA').map(t => t.title)).toEqual(['Informe de física'])
    expect(searchTodos(list, 'laborat').map(t => t.title)).toEqual(['Informe de física'])
    expect(searchTodos(list, 'integral').map(t => t.title)).toEqual(['Comprar pan'])
    expect(searchTodos(list, 'casa').map(t => t.title)).toEqual(['Comprar pan'])
  })

  it('sin búsqueda devuelve la lista tal cual', () => {
    expect(searchTodos(list, '   ')).toBe(list)
  })
})

describe('openTodosSummary', () => {
  it('cuenta vencidas, hoy y próximos 7 días', () => {
    expect(openTodosSummary([
      todo('a', '2027-03-09T10:00:00-05:00'),
      todo('b', '2027-03-10T23:00:00-05:00'),
      todo('c', '2027-03-17T10:00:00-05:00'),
      todo('d', '2027-03-18T10:00:00-05:00'), // a 8 días: no cuenta
      todo('e', null),
    ], NOW)).toBe('1 vencida · 1 para hoy · 1 en los próximos 7 días')
  })

  it('mensajes sin nada urgente', () => {
    expect(openTodosSummary([todo('a', null)], NOW)).toBe('Nada vence esta semana')
    expect(openTodosSummary([], NOW)).toBe('Nada pendiente')
  })
})

describe('groupByDue', () => {
  it('ordena los grupos y nombra los días de la semana', () => {
    const groups = groupByDue([
      todo('sin fecha', null),
      todo('más adelante', '2027-03-25T10:00:00-05:00'),
      todo('viernes', '2027-03-12T10:00:00-05:00'),
      todo('mañana', '2027-03-11T10:00:00-05:00'),
      todo('hoy', '2027-03-10T22:00:00-05:00'),
      todo('vencida', '2027-03-01T10:00:00-05:00'),
      todo('martes', '2027-03-16T10:00:00-05:00'),
    ], NOW)
    expect(groups.map(g => [g.key, g.label, g.tone])).toEqual([
      ['overdue', 'Vencidas', 'overdue'],
      ['today', 'Hoy', 'today'],
      ['tomorrow', 'Mañana', 'soon'],
      ['2027-03-12', 'Viernes', 'soon'],
      ['2027-03-16', 'Martes', 'later'],
      ['later', 'Más adelante', 'later'],
      ['none', 'Sin fecha', 'none'],
    ])
    expect(groups.find(g => g.key === 'later')!.sublabel).toBe('desde 17 mar')
  })

  it('dentro de cada grupo ordena por hora y prioridad', () => {
    const [today] = groupByDue([
      todo('tarde', '2027-03-10T20:00:00-05:00', 'urgent'),
      todo('pronto baja', '2027-03-10T12:00:00-05:00', 'low'),
      todo('pronto urgente', '2027-03-10T12:00:00-05:00', 'urgent'),
    ], NOW)
    expect(today!.items.map(t => t.title)).toEqual(['pronto urgente', 'pronto baja', 'tarde'])
  })
})

describe('groupCompleted', () => {
  it('de la más reciente a la más antigua', () => {
    const [group] = groupCompleted([
      todo('vieja', null, 'low', { completed_at: '2027-03-01T10:00:00Z' }),
      todo('sin completed_at', null, 'low', { updated_at: '2027-03-05T10:00:00Z' }),
      todo('nueva', null, 'low', { completed_at: '2027-03-09T10:00:00Z' }),
    ])
    expect(group!.items.map(t => t.title)).toEqual(['nueva', 'sin completed_at', 'vieja'])
  })

  it('sin tareas no hay grupo', () => {
    expect(groupCompleted([])).toEqual([])
  })
})

describe('nextTodo', () => {
  const base = { updated_at: '2027-03-01T00:00:00Z', priority: 'medium' as const, status: 'pending' }
  it('elige la que vence antes, atrasadas incluidas, y salta las hechas', () => {
    const todos = [
      { ...base, title: 'Luego', due_date: '2027-03-20T10:00:00-05:00' },
      { ...base, title: 'Hecha', due_date: '2027-03-01T10:00:00-05:00', status: 'completed' },
      { ...base, title: 'Atrasada', due_date: '2027-03-05T10:00:00-05:00' },
      { ...base, title: 'Sin fecha', due_date: null, priority: 'urgent' as const }
    ]
    expect(nextTodo(todos)?.title).toBe('Atrasada')
  })

  it('a igual fecha gana la prioridad; sin fechas, también', () => {
    const at = '2027-03-10T10:00:00-05:00'
    expect(nextTodo([{ ...base, title: 'Media', due_date: at }, { ...base, title: 'Alta', due_date: at, priority: 'high' as const }])?.title).toBe('Alta')
    expect(nextTodo([{ ...base, title: 'Baja', due_date: null, priority: 'low' as const }, { ...base, title: 'Urgente', due_date: null, priority: 'urgent' as const }])?.title).toBe('Urgente')
  })

  it('nada pendiente: null', () => {
    expect(nextTodo([{ ...base, title: 'Hecha', due_date: null, status: 'completed' }])).toBeNull()
  })
})
