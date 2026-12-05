import { describe, expect, it } from 'vitest'
import type { Category, Tag, TodoInsert, TodoWithRelations } from '@/interfaces'
import { applyTodoOps, isLocalTodoId, loadTodoOps, queueTodoCreate, queueTodoDelete, queueTodoUpdate, toLocalTodo } from './offlineTodos'

function memoryStorage() {
  const data = new Map<string, string>()
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k), data }
}

const insert: TodoInsert = { title: 'Leer capítulo 4', priority: 'high', due_date: '2027-03-12T23:00:00Z', category_id: 'cat-1' }
const server = (id: string, extra: Partial<TodoWithRelations> = {}) => ({ id, title: id, status: 'pending', tags: [], ...extra }) as TodoWithRelations

describe('offlineTodos', () => {
  it('la tarea local lleva id local, su categoría y sus etiquetas', () => {
    const tag = { id: 't1', name: 'examen' } as Tag
    const { op } = queueTodoCreate([], insert, [tag], new Date('2027-03-10T15:00:00Z'))
    const todo = toLocalTodo(op, 'ana', [{ id: 'cat-1', name: 'Universidad' } as Category])
    expect(isLocalTodoId(todo.id)).toBe(true)
    expect(todo).toMatchObject({ title: 'Leer capítulo 4', status: 'pending', priority: 'high', created_at: '2027-03-10T15:00:00.000Z', category: { name: 'Universidad' }, tags: [tag] })
  })

  it('pinta lo del servidor con los cambios pendientes encima', () => {
    let { ops } = queueTodoCreate([], { title: 'Nueva' }, [])
    ops = queueTodoUpdate(ops, 'a', { updates: { status: 'completed' } })
    ops = queueTodoDelete(ops, 'b')
    const list = applyTodoOps([server('a'), server('b'), server('c')], ops, 'ana')
    expect(list.map(t => [t.title, t.status])).toEqual([['Nueva', 'pending'], ['a', 'completed'], ['c', 'pending']])
  })

  it('migra la cola antigua (solo tareas creadas) al formato nuevo', () => {
    const storage = memoryStorage()
    storage.setItem('apunta:pending-todos:ana', JSON.stringify([
      { localId: 'local-2', createdAt: '2027-03-10T16:00:00Z', data: { title: 'Segunda' }, tags: [] },
      { localId: 'local-1', createdAt: '2027-03-10T15:00:00Z', data: { title: 'Primera' }, tags: [] },
    ]))
    const ops = loadTodoOps('ana', storage)
    expect(ops.map(op => op.kind === 'create' && op.payload.data.title)).toEqual(['Primera', 'Segunda'])
    expect(storage.getItem('apunta:pending-todos:ana')).toBeNull()
    expect(loadTodoOps('ana', storage)).toHaveLength(2)
  })
})
