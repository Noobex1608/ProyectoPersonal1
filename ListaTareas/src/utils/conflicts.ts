import { format } from 'date-fns'

export interface ConflictCandidateTask {
  id: string
  title: string
  priority: string
  description: string | null
}

export interface ConflictCandidate {
  /** Día en formato YYYY-MM-DD (hora local) */
  date: string
  tasks: ConflictCandidateTask[]
}

interface TaskLike {
  id: string
  title: string
  priority: string
  status: string
  description: string | null
  due_date: string | null
}

/**
 * Agrupa las tareas pendientes por DÍA de entrega (en hora local) y devuelve los días
 * con más de `minTasks` tareas, ordenados por fecha. Son los candidatos a conflicto que
 * después analiza la IA.
 */
export function findConflictCandidates(tasks: TaskLike[], minTasks = 3): ConflictCandidate[] {
  const byDay = new Map<string, ConflictCandidateTask[]>()

  for (const task of tasks) {
    if (!task.due_date || task.status === 'completed' || task.status === 'cancelled') continue
    const day = format(new Date(task.due_date), 'yyyy-MM-dd')
    const list = byDay.get(day) ?? []
    list.push({ id: task.id, title: task.title, priority: task.priority, description: task.description })
    byDay.set(day, list)
  }

  return [...byDay.entries()]
    .filter(([, list]) => list.length >= minTasks)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, list]) => ({ date, tasks: list }))
}
