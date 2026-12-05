import { describe, expect, it } from 'vitest'
import { findConflictCandidates } from './conflicts'

let nextId = 0
function task(due_date: string | null, status = 'pending', title = `Tarea ${++nextId}`) {
  return { id: String(nextId), title, priority: 'medium', status, description: null, due_date }
}

describe('findConflictCandidates', () => {
  it('agrupa por día aunque las horas sean distintas', () => {
    // Las tres vencen el 10 de marzo en hora local (America/Guayaquil, UTC-5)
    const result = findConflictCandidates([
      task('2027-03-10T08:00:00-05:00'),
      task('2027-03-10T14:30:00-05:00'),
      task('2027-03-10T23:59:59-05:00'),
    ])
    expect(result).toHaveLength(1)
    expect(result[0]!.date).toBe('2027-03-10')
    expect(result[0]!.tasks).toHaveLength(3)
  })

  it('usa el día local, no el de UTC', () => {
    // 2027-03-11T03:00Z es todavía el 10 de marzo en Guayaquil
    const result = findConflictCandidates([
      task('2027-03-10T09:00:00-05:00'),
      task('2027-03-10T18:00:00-05:00'),
      task('2027-03-11T03:00:00Z'),
    ])
    expect(result.map(r => r.date)).toEqual(['2027-03-10'])
  })

  it('ignora días con menos de 3 tareas', () => {
    expect(findConflictCandidates([task('2027-03-10T10:00:00-05:00'), task('2027-03-10T11:00:00-05:00')])).toEqual([])
  })

  it('ignora tareas sin fecha, completadas o canceladas', () => {
    const result = findConflictCandidates([
      task('2027-03-10T10:00:00-05:00'),
      task('2027-03-10T11:00:00-05:00'),
      task('2027-03-10T12:00:00-05:00', 'completed'),
      task('2027-03-10T13:00:00-05:00', 'cancelled'),
      task(null),
    ])
    expect(result).toEqual([])
  })

  it('devuelve los días ordenados y respeta minTasks', () => {
    const result = findConflictCandidates([
      task('2027-03-12T10:00:00-05:00'),
      task('2027-03-12T11:00:00-05:00'),
      task('2027-03-10T10:00:00-05:00'),
      task('2027-03-10T11:00:00-05:00'),
    ], 2)
    expect(result.map(r => r.date)).toEqual(['2027-03-10', '2027-03-12'])
  })

  it('conserva los datos que necesita la IA', () => {
    const [day] = findConflictCandidates([
      task('2027-03-10T10:00:00-05:00', 'pending', 'Examen de cálculo'),
      task('2027-03-10T11:00:00-05:00', 'in_progress'),
      task('2027-03-10T12:00:00-05:00'),
    ])
    expect(day!.tasks[0]).toEqual({ id: expect.any(String), title: 'Examen de cálculo', priority: 'medium', description: null })
  })
})
