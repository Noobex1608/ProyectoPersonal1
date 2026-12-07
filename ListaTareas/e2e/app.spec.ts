import type { Page } from '@playwright/test'
import { admin, expect, test, type TestUser } from './local-supabase'

/** Inicia sesión desde la pantalla de login, como lo haría alguien. */
async function login(page: Page, user: TestUser) {
  await page.goto('/login')
  await page.getByLabel('Correo electrónico').fill(user.email)
  await page.getByLabel('Contraseña').fill(user.password)
  await page.getByRole('button', { name: 'Iniciar Sesión' }).click()
  // La primera vez Vite compila el inicio en frío: más margen que el resto
  await expect(page).toHaveURL(/\/$/, { timeout: 20_000 })
}

test.describe('Sesión', () => {
  test('sin sesión, las páginas privadas llevan al login', async ({ page }) => {
    await page.goto('/todos')
    await expect(page).toHaveURL(/\/login/)
    await expect(page.getByRole('button', { name: 'Iniciar Sesión' })).toBeVisible()
  })

  test('con una contraseña incorrecta avisa y no entra', async ({ page, user }) => {
    await page.goto('/login')
    await page.getByLabel('Correo electrónico').fill(user.email)
    await page.getByLabel('Contraseña').fill('otra-cosa-123')
    await page.getByRole('button', { name: 'Iniciar Sesión' }).click()
    await expect(page.getByRole('alert').filter({ hasText: 'Correo o contraseña incorrectos.' })).toBeVisible()
    await expect(page).toHaveURL(/\/login/)
  })

  test('entra y saluda por el nombre del perfil', async ({ page, user }) => {
    await login(page, user)
    await expect(page.getByText('Hola, Camila')).toBeVisible()
  })

  test('pide el enlace para recuperar la contraseña', async ({ page, user }) => {
    await page.goto('/login')
    await page.getByRole('link', { name: '¿Olvidaste tu contraseña?' }).click()
    await expect(page).toHaveURL(/\/forgot-password/)
    await page.getByLabel('Correo electrónico').fill(user.email)
    await page.getByRole('button', { name: 'Enviar enlace' }).click()
    await expect(page.getByText(/Si hay una cuenta con/)).toBeVisible()
  })
})

test.describe('Tareas', () => {
  test('apunta una tarea rápida y queda guardada', async ({ page, user }) => {
    await login(page, user)
    await page.goto('/todos')

    const input = page.getByPlaceholder('Apunta una tarea y pulsa Enter')
    await input.fill('Repasar derivadas')
    await input.press('Enter')

    await expect(page.getByText('Repasar derivadas')).toBeVisible()
    await expect.poll(async () => (await admin().select('todos', `user_id=eq.${user.id}&select=title`)).map(t => t.title))
      .toEqual(['Repasar derivadas'])

    // Sigue ahí al recargar: viene de la base de datos, no solo de la pantalla
    await page.reload()
    await expect(page.getByText('Repasar derivadas')).toBeVisible()
  })

  test('marca una tarea como hecha', async ({ page, user }) => {
    await admin().insert('todos', { user_id: user.id, title: 'Entregar el informe', status: 'pending', priority: 'medium' })
    await login(page, user)
    await page.goto('/todos')

    await page.getByRole('button', { name: 'Completar «Entregar el informe»' }).click()
    await expect.poll(async () => (await admin().select('todos', `user_id=eq.${user.id}&select=status`))[0]?.status)
      .toBe('completed')
  })

  test('elige recordatorios para una tarea y el servidor los programa', async ({ page, user }) => {
    const due = new Date(Date.now() + 3 * 24 * 3600_000)
    due.setSeconds(0, 0)
    await admin().insert('todos', { user_id: user.id, title: 'Exposición de física', status: 'pending', priority: 'medium', due_date: due.toISOString() })
    await login(page, user)
    await page.goto('/todos')

    // Se abre tocando la tarea (en el móvil no se ven los iconos de la fila)
    await page.getByRole('button', { name: /^Exposición de física/ }).click()
    await page.getByRole('button', { name: '1 día antes' }).click()
    await page.getByRole('button', { name: '1 hora antes' }).click()
    await expect(page.getByRole('button', { name: '1 día antes' })).toHaveAttribute('aria-pressed', 'true')
    await page.getByRole('button', { name: 'Actualizar' }).click()

    // La tarea guarda lo elegido y el trigger calcula cuándo suena cada uno
    await expect.poll(async () => (await admin().select('todos', `user_id=eq.${user.id}&select=reminders`))[0]?.reminders)
      .toEqual([{ before: 1440 }, { before: 60 }])
    const times = (await admin().select('todo_reminders', `user_id=eq.${user.id}&select=remind_at&order=remind_at`))
      .map(r => new Date(String(r.remind_at)).getTime())
    expect(times).toEqual([due.getTime() - 1440 * 60_000, due.getTime() - 60 * 60_000])

    // En la lista se ve que tiene recordatorio
    await expect(page.locator('.task-row', { hasText: 'Exposición de física' }).getByText('Recordatorio:')).toBeAttached()
  })

  test('no ve las tareas de otra persona', async ({ page, user }) => {
    const api = admin()
    const other = await api.createUser(`otra+${Date.now()}@example.test`, 'contraseña-de-prueba-123', 'Otra')
    try {
      await api.insert('todos', { user_id: other.id, title: 'Tarea ajena', status: 'pending', priority: 'medium' })
      await api.insert('todos', { user_id: user.id, title: 'Tarea propia', status: 'pending', priority: 'medium' })
      await login(page, user)
      await page.goto('/todos')
      await expect(page.getByText('Tarea propia')).toBeVisible()
      await expect(page.getByText('Tarea ajena')).toHaveCount(0)
    } finally {
      await api.deleteUser(other.id)
    }
  })
})

test.describe('Gastos', () => {
  test('apunta un gasto y queda guardado', async ({ page, user }) => {
    await login(page, user)
    await page.goto('/expenses')

    await page.getByLabel('Importe').fill('3.50')
    await page.getByLabel('En qué').fill('Almuerzo')
    await page.getByText('Comida', { exact: true }).click()
    await page.getByRole('button', { name: 'Apuntar', exact: true }).click()

    await expect(page.getByText('Almuerzo').first()).toBeVisible()
    await expect(page.getByText('$3.50').first()).toBeVisible()
    await expect.poll(async () => admin().select('expenses', `user_id=eq.${user.id}&select=amount,category,description,source`))
      .toEqual([{ amount: 3.5, category: 'comida', description: 'Almuerzo', source: 'app' }])
  })
})

test.describe('Cuenta', () => {
  test('eliminar la cuenta borra el usuario y sus datos', async ({ page, user }) => {
    await admin().insert('todos', { user_id: user.id, title: 'Algo que se borrará', status: 'pending', priority: 'low' })
    await login(page, user)
    await page.goto('/profile')

    await page.getByRole('button', { name: 'Eliminar cuenta' }).click()
    await page.getByLabel('Escribe tu correo para confirmar').fill(user.email)
    await page.getByRole('button', { name: 'Eliminar mi cuenta' }).click()

    await expect(page).toHaveURL(/\/login/, { timeout: 20_000 })
    await expect.poll(async () => (await admin().select('profiles', `id=eq.${user.id}`)).length).toBe(0)
    expect(await admin().select('todos', `user_id=eq.${user.id}`)).toEqual([])
  })
})
