import { expect, test, type Page } from '@playwright/test'
import { mockSupabase, USER } from './supabase-mock'

/** Inicia sesión desde la pantalla de login, como lo haría alguien. */
async function login(page: Page) {
  await page.goto('/login')
  await page.getByLabel('Correo electrónico').fill(USER.email)
  await page.getByLabel('Contraseña').fill(USER.password)
  await page.getByRole('button', { name: 'Iniciar Sesión' }).click()
  await expect(page).toHaveURL(/\/$/)
}

test.describe('Sesión', () => {
  test('sin sesión, las páginas privadas llevan al login', async ({ page }) => {
    await mockSupabase(page)
    await page.goto('/todos')
    await expect(page).toHaveURL(/\/login/)
    await expect(page.getByRole('button', { name: 'Iniciar Sesión' })).toBeVisible()
  })

  test('con una contraseña incorrecta avisa y no entra', async ({ page }) => {
    await mockSupabase(page)
    await page.goto('/login')
    await page.getByLabel('Correo electrónico').fill(USER.email)
    await page.getByLabel('Contraseña').fill('otra-cosa')
    await page.getByRole('button', { name: 'Iniciar Sesión' }).click()
    await expect(page.getByRole('alert').filter({ hasText: 'Correo o contraseña incorrectos.' })).toBeVisible()
    await expect(page).toHaveURL(/\/login/)
  })

  test('entra y saluda por el nombre', async ({ page }) => {
    await mockSupabase(page)
    await login(page)
    await expect(page.getByText('Hola, Camila')).toBeVisible()
  })

  test('el enlace de recuperar contraseña lleva a su pantalla', async ({ page }) => {
    await mockSupabase(page)
    await page.goto('/login')
    await page.getByRole('link', { name: '¿Olvidaste tu contraseña?' }).click()
    await expect(page).toHaveURL(/\/forgot-password/)
    await page.getByLabel('Correo electrónico').fill(USER.email)
    await page.getByRole('button', { name: 'Enviar enlace' }).click()
    await expect(page.getByText(/Si hay una cuenta con/)).toBeVisible()
  })
})

test.describe('Tareas', () => {
  test('apunta una tarea rápida y aparece en la lista', async ({ page }) => {
    const db = await mockSupabase(page)
    await login(page)
    await page.goto('/todos')

    const input = page.getByPlaceholder('Apunta una tarea y pulsa Enter')
    await input.fill('Repasar derivadas')
    await input.press('Enter')

    await expect(page.getByText('Repasar derivadas')).toBeVisible()
    expect(db.tables.todos!.map(t => t.title)).toContain('Repasar derivadas')
  })

  test('marca una tarea como hecha', async ({ page }) => {
    const db = await mockSupabase(page, {
      todos: [{
        id: 'todo-1', user_id: USER.id, title: 'Entregar el informe', description: null,
        status: 'pending', priority: 'medium', category_id: null, due_date: null,
        completed_at: null, created_at: '2026-12-01T12:00:00Z', updated_at: '2026-12-01T12:00:00Z'
      }]
    })
    await login(page)
    await page.goto('/todos')
    await expect(page.getByText('Entregar el informe')).toBeVisible()

    await page.getByRole('button', { name: 'Completar «Entregar el informe»' }).click()
    await expect.poll(() => db.tables.todos![0]!.status).toBe('completed')
  })
})

test.describe('Gastos', () => {
  test('apunta un gasto y suma al total de la semana', async ({ page }) => {
    const db = await mockSupabase(page)
    await login(page)
    await page.goto('/expenses')

    await page.getByLabel('Importe').fill('3.50')
    await page.getByLabel('En qué').fill('Almuerzo')
    await page.getByText('Comida', { exact: true }).click()
    await page.getByRole('button', { name: 'Apuntar', exact: true }).click()

    await expect(page.getByText('Almuerzo').first()).toBeVisible()
    await expect(page.getByText('$3.50').first()).toBeVisible()
    const saved = db.tables.expenses![0]!
    expect(saved).toMatchObject({ amount: 3.5, category: 'comida', description: 'Almuerzo' })
  })
})
