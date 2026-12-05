import { describe, expect, it } from 'vitest'
import type { Category, Tag, TodoInsert } from '@/interfaces'
import { isLocalTodoId, loadQueue, newQueuedTodo, saveQueue, toLocalTodo } from './offlineTodos'

function memoryStorage() {
  const data = new Map<string, string>()
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
    data,
  }
}

const insert: TodoInsert = { title: 'Leer capítulo 4', priority: 'high', due_date: '2027-03-12T23:00:00Z', category_id: 'cat-1' }

describe('offlineTodos', () => {
  it('guarda y recupera la cola por usuario', () => {
    const storage = memoryStorage()
    const item = newQueuedTodo(insert, [])
    saveQueue('ana', [item], storage)
    expect(loadQueue('ana', storage)).toEqual([item])
    expect(loadQueue('otro', storage)).toEqual([])
  })

  it('vaciar la cola borra la clave; datos corruptos dan una cola vacía', () => {
    const storage = memoryStorage()
    saveQueue('ana', [newQueuedTodo(insert, [])], storage)
    saveQueue('ana', [], storage)
    expect(storage.data.size).toBe(0)
    storage.setItem('apunta:pending-todos:ana', '{no es json')
    expect(loadQueue('ana', storage)).toEqual([])
  })

  it('la tarea local lleva id local, su categoría y sus etiquetas', () => {
    const tag = { id: 't1', name: 'examen' } as Tag
    const item = newQueuedTodo(insert, [tag], new Date('2027-03-10T15:00:00Z'))
    const todo = toLocalTodo(item, 'ana', [{ id: 'cat-1', name: 'Universidad' } as Category])
    expect(isLocalTodoId(todo.id)).toBe(true)
    expect(todo).toMatchObject({
      title: 'Leer capítulo 4',
      status: 'pending',
      priority: 'high',
      user_id: 'ana',
      created_at: '2027-03-10T15:00:00.000Z',
      category: { name: 'Universidad' },
      tags: [tag],
    })
    expect(isLocalTodoId('3f2a-uuid-del-servidor')).toBe(false)
  })
})
