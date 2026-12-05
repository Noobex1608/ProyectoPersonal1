import { describe, expect, it } from 'vitest'
import { badgeCount, safeRedirect, sharedToTodo } from './pwa'

// Miércoles 10 de marzo de 2027, 10:00 en Guayaquil
const NOW = new Date('2027-03-10T10:00:00-05:00')

describe('badgeCount', () => {
  it('cuenta las atrasadas y las de hoy sin terminar', () => {
    const todos = [
      { due_date: '2027-03-08T12:00:00-05:00', status: 'pending' }, // atrasada
      { due_date: '2027-03-10T23:59:00-05:00', status: 'in_progress' }, // hoy
      { due_date: '2027-03-10T08:00:00-05:00', status: 'pending' }, // hoy, ya pasó la hora
      { due_date: '2027-03-09T12:00:00-05:00', status: 'completed' }, // hecha
      { due_date: '2027-03-11T08:00:00-05:00', status: 'pending' }, // mañana
      { due_date: null, status: 'pending' } // sin fecha
    ]
    expect(badgeCount(todos, NOW)).toBe(3)
  })

  it('sin tareas es 0', () => {
    expect(badgeCount([], NOW)).toBe(0)
  })
})

describe('sharedToTodo', () => {
  it('nada compartido no da tarea', () => {
    expect(sharedToTodo({})).toBeNull()
    expect(sharedToTodo({ title: '  ', text: '', url: null })).toBeNull()
  })

  it('con título, el texto va a la descripción y el enlace al final', () => {
    expect(sharedToTodo({ title: 'Taller 3', text: 'Entregar el viernes', url: 'https://aula.edu/t3' })).toEqual({
      title: 'Taller 3',
      description: 'Entregar el viernes\n\nhttps://aula.edu/t3'
    })
  })

  it('sin título, la primera línea del texto es el título', () => {
    expect(sharedToTodo({ text: 'Informe de laboratorio\nFormato APA\nMáx. 5 páginas' })).toEqual({
      title: 'Informe de laboratorio',
      description: 'Formato APA\nMáx. 5 páginas'
    })
  })

  it('no repite el enlace si ya viene en el texto', () => {
    expect(sharedToTodo({ text: 'Mira esto https://x.com/a', url: 'https://x.com/a' })).toEqual({
      title: 'Mira esto https://x.com/a',
      description: null
    })
  })

  it('solo un enlace: el enlace es el título', () => {
    expect(sharedToTodo({ url: 'https://aula.edu/t3' })).toEqual({ title: 'https://aula.edu/t3', description: null })
  })

  it('un título muy largo se corta y entero queda en la descripción', () => {
    const long = 'a'.repeat(200)
    const result = sharedToTodo({ text: long })!
    expect(result.title).toHaveLength(120)
    expect(result.title.endsWith('…')).toBe(true)
    expect(result.description).toBe(long)
  })
})

describe('safeRedirect', () => {
  it.each([
    ['/todos?title=Hola', '/todos?title=Hola'],
    ['/', '/'],
    ['//evil.com', '/'],
    ['/\\evil.com', '/'],
    ['https://evil.com', '/'],
    [undefined, '/'],
    [['/todos'], '/']
  ])('%s → %s', (value, expected) => {
    expect(safeRedirect(value)).toBe(expected)
  })
})
