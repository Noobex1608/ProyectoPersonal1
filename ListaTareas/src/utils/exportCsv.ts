import { format } from 'date-fns'

/**
 * «Descargar mis datos»: tareas y gastos en CSV. Separado por punto y coma y con
 * BOM UTF-8 para que Excel en español lo abra en columnas y con tildes; Google
 * Sheets y LibreOffice lo detectan igual.
 */

const SEPARATOR = ';'

function cell(value: unknown): string {
  if (value === null || value === undefined) return ''
  const text = String(value)
  return /[";\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

export function toCsv(header: string[], rows: unknown[][]): string {
  const lines = [header, ...rows].map(row => row.map(cell).join(SEPARATOR))
  return '﻿' + lines.join('\r\n') + '\r\n'
}

function dateTime(value: string | null | undefined): string {
  return value ? format(new Date(value), 'yyyy-MM-dd HH:mm') : ''
}

const STATUS: Record<string, string> = {
  pending: 'Pendiente',
  in_progress: 'En curso',
  completed: 'Hecha',
  cancelled: 'Cancelada'
}

const PRIORITY: Record<string, string> = {
  low: 'Baja',
  medium: 'Media',
  high: 'Alta',
  urgent: 'Urgente'
}

export interface ExportTodo {
  title: string
  description: string | null
  status: string
  priority: string
  due_date: string | null
  completed_at: string | null
  created_at: string
  category?: { name: string } | null
  tags?: { name: string }[] | null
  subtasks?: { completed: boolean | null }[] | null
}

export function todosCsv(todos: ExportTodo[]): string {
  const header = ['Título', 'Descripción', 'Estado', 'Prioridad', 'Materia', 'Etiquetas', 'Entrega', 'Completada', 'Subtareas hechas', 'Creada']
  const rows = todos.map(t => [
    t.title,
    t.description,
    STATUS[t.status] ?? t.status,
    PRIORITY[t.priority] ?? t.priority,
    t.category?.name,
    (t.tags ?? []).map(tag => tag.name).join(', '),
    dateTime(t.due_date),
    dateTime(t.completed_at),
    t.subtasks?.length ? `${t.subtasks.filter(s => s.completed).length}/${t.subtasks.length}` : '',
    dateTime(t.created_at)
  ])
  return toCsv(header, rows)
}

export interface ExportExpense {
  amount: number
  category: string
  description: string | null
  spent_at: string
  source: string
}

const CATEGORY: Record<string, string> = {
  comida: 'Comida',
  transporte: 'Transporte',
  universidad: 'Universidad',
  compras: 'Compras',
  ocio: 'Ocio',
  otros: 'Otros'
}

const SOURCE: Record<string, string> = { app: 'App', telegram: 'Telegram' }

export function expensesCsv(expenses: ExportExpense[]): string {
  const header = ['Fecha', 'Importe', 'Categoría', 'Descripción', 'Apuntado desde']
  const rows = expenses.map(e => [
    dateTime(e.spent_at),
    // Punto decimal y dos cifras: el número se reconoce como número al abrirlo
    Number(e.amount).toFixed(2),
    CATEGORY[e.category] ?? e.category,
    e.description,
    SOURCE[e.source] ?? e.source
  ])
  return toCsv(header, rows)
}

/** Descarga un texto como archivo, sin pasar por ningún servidor. */
export function downloadText(content: string, fileName: string, type = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
