import { describe, expect, it } from 'vitest'
import { EXPENSE_CATEGORIES, EXPENSE_CATEGORY_META, formatMoney, parseAmount } from './expenses'

describe('parseAmount', () => {
  it.each([
    ['4,50', 4.5],
    ['4.50', 4.5],
    ['$4.5', 4.5],
    ['  12 ', 12],
    ['0,99', 0.99],
    ['3.456', 3.46],
  ])('convierte %j en %d', (input, expected) => {
    expect(parseAmount(input)).toBe(expected)
  })

  it.each(['', 'abc', '0', '-', '100000', '250000'])('rechaza %j', input => {
    expect(parseAmount(input)).toBeNull()
  })

  it('ignora el signo negativo en lugar de devolver un importe negativo', () => {
    expect(parseAmount('-5')).toBe(5)
  })
})

describe('formatMoney', () => {
  it('formatea en dólares con dos decimales', () => {
    expect(formatMoney(4.5)).toBe('$4.50')
    expect(formatMoney(1234)).toBe('$1,234.00')
  })
})

describe('categorías de gasto', () => {
  it('cada categoría tiene nombre, icono y color', () => {
    for (const category of EXPENSE_CATEGORIES) {
      const meta = EXPENSE_CATEGORY_META[category]
      expect(meta.name).toBeTruthy()
      expect(meta.icon).toBeTruthy()
      expect(meta.color).toMatch(/^#[0-9A-F]{6}$/i)
    }
  })
})
