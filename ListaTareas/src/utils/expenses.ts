// Gastos: categorías fijas (las mismas que acepta la tabla expenses y que usa el bot de Telegram)
import type { Component } from 'vue'
import {
  CakeIcon,
  TruckIcon,
  AcademicCapIcon,
  ShoppingBagIcon,
  FilmIcon,
  CubeIcon
} from '@heroicons/vue/24/outline'

export type ExpenseCategory = 'comida' | 'transporte' | 'universidad' | 'compras' | 'ocio' | 'otros'

export interface Expense {
  id: string
  user_id: string
  amount: number
  category: ExpenseCategory
  description: string | null
  spent_at: string
  source: 'app' | 'telegram'
  created_at: string
}

export interface ExpenseInput {
  amount: number
  category: ExpenseCategory
  description: string | null
  spent_at: string
}

export const EXPENSE_CATEGORIES: ExpenseCategory[] = ['comida', 'transporte', 'universidad', 'compras', 'ocio', 'otros']

export const EXPENSE_CATEGORY_META: Record<ExpenseCategory, { name: string; icon: Component; color: string }> = {
  comida: { name: 'Comida', icon: CakeIcon, color: '#F06543' },
  transporte: { name: 'Transporte', icon: TruckIcon, color: '#3D7EA6' },
  universidad: { name: 'Universidad', icon: AcademicCapIcon, color: '#6C63A8' },
  compras: { name: 'Compras', icon: ShoppingBagIcon, color: '#C2577A' },
  ocio: { name: 'Ocio', icon: FilmIcon, color: '#2A9D8F' },
  otros: { name: 'Otros', icon: CubeIcon, color: '#5F6B73' }
}

// Una sola moneda por ahora, igual que en el bot: $4.50
const moneyFmt = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })

export function formatMoney(amount: number): string {
  return moneyFmt.format(amount)
}

// «4,50», «4.50» o «$4.5» → 4.5; null si no es un importe válido
export function parseAmount(value: string): number | null {
  const n = Number(value.replace(/[^\d.,]/g, '').replace(',', '.'))
  if (!Number.isFinite(n) || n <= 0 || n >= 100000) return null
  return Math.round(n * 100) / 100
}
