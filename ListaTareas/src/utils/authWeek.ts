/**
 * La semana de ejemplo de las pantallas de acceso: siete días desde hoy con
 * algunas entregas inventadas (se muestran rotuladas como «Ejemplo»), para
 * enseñar cómo ordena Apunta las cosas antes de entrar.
 */

export type ExampleTone = 'urgent' | 'soon'

export interface ExampleDay {
  key: string
  weekday: string
  day: number
  isToday: boolean
  task?: { title: string; chip?: { label: string; tone: ExampleTone } }
}

/** Entregas de ejemplo según los días que faltan desde hoy */
const EXAMPLES: Record<number, ExampleDay['task']> = {
  0: { title: 'Leer capítulo 4' },
  1: { title: 'Examen parcial de cálculo', chip: { label: 'Urgente', tone: 'urgent' } },
  3: { title: 'Informe de laboratorio', chip: { label: 'En 3 días', tone: 'soon' } },
  5: { title: 'Entregar resumen' }
}

const weekdayShort = new Intl.DateTimeFormat('es', { weekday: 'short' })

export function exampleWeek(today: Date = new Date()): ExampleDay[] {
  return Array.from({ length: 7 }, (_, offset) => {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset)
    return {
      key: date.toISOString().slice(0, 10),
      weekday: weekdayShort.format(date).replace('.', ''),
      day: date.getDate(),
      isToday: offset === 0,
      task: EXAMPLES[offset]
    }
  })
}

/** «Domingo» y «6 de diciembre» por separado, para componerlos a distinta escala */
export function todayParts(today: Date = new Date()): { weekday: string; date: string } {
  const weekday = new Intl.DateTimeFormat('es', { weekday: 'long' }).format(today)
  const date = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'long' }).format(today)
  return { weekday: weekday.charAt(0).toUpperCase() + weekday.slice(1), date }
}
