import type { Page } from '@playwright/test'
import { admin, expect, localSupabase, test, type TestUser } from './local-supabase'
import { totp } from './totp'

async function login(page: Page, user: TestUser) {
  await page.goto('/login')
  await page.getByLabel('Correo electrónico').fill(user.email)
  await page.getByLabel('Contraseña').fill(user.password)
  await page.getByRole('button', { name: 'Iniciar Sesión' }).click()
}

async function loginToDashboard(page: Page, user: TestUser) {
  await login(page, user)
  await expect(page).toHaveURL(/\/$/, { timeout: 20_000 })
}

/** Inicia sesión solo con la contraseña contra la API de Auth (sin el segundo paso). */
async function passwordOnlyToken(user: TestUser): Promise<string> {
  const { url, anonKey } = localSupabase()
  const res = await fetch(`${url}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: anonKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: user.email, password: user.password })
  })
  return ((await res.json()) as { access_token: string }).access_token
}

test.describe('Apariencia', () => {
  test('el tema elegido se aplica y se recuerda; Automático sigue al sistema', async ({ page, user }) => {
    await page.emulateMedia({ colorScheme: 'light' })
    await loginToDashboard(page, user)
    await page.goto('/profile')
    const html = page.locator('html')
    await expect(html).toHaveAttribute('data-theme', 'light')

    await page.getByText('Oscuro', { exact: true }).click()
    await expect(html).toHaveAttribute('data-theme', 'dark')
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#1d1f21')

    await page.reload()
    await expect(html).toHaveAttribute('data-theme', 'dark')

    await page.getByText('Automático', { exact: true }).click()
    await expect(html).toHaveAttribute('data-theme', 'light')
    await page.emulateMedia({ colorScheme: 'dark' })
    await expect(html).toHaveAttribute('data-theme', 'dark')
  })
})

test.describe('Calendario', () => {
  test('crea el enlace, el calendario trae las entregas y al cambiarlo el viejo deja de valer', async ({ page, user, request }) => {
    await admin().insert('todos', {
      user_id: user.id, title: 'Entrega para el calendario', status: 'pending', priority: 'high',
      due_date: new Date(Date.now() + 3 * 86_400_000).toISOString()
    })
    await loginToDashboard(page, user)
    await page.goto('/profile')

    await page.getByRole('button', { name: 'Crear enlace' }).click()
    const google = page.getByRole('link', { name: 'Añadir a Google Calendar' })
    await expect(google).toBeVisible()

    const cid = new URL((await google.getAttribute('href'))!).searchParams.get('cid')!
    const feedUrl = cid.replace(/^webcal:\/\//, 'http://')
    const feed = await request.get(feedUrl)
    expect(feed.status()).toBe(200)
    expect(feed.headers()['content-type']).toContain('text/calendar')
    expect(await feed.text()).toContain('SUMMARY:Entrega para el calendario')

    await page.getByRole('button', { name: 'Cambiar por uno nuevo' }).click()
    await expect.poll(async () => new URL((await google.getAttribute('href'))!).searchParams.get('cid')).not.toBe(cid)
    expect((await request.get(feedUrl)).status()).toBe(404)
  })
})

test.describe('Verificación en dos pasos', () => {
  test('se activa con el código, se pide al entrar y protege los datos en la API', async ({ page, user }) => {
    await admin().insert('todos', { user_id: user.id, title: 'Tarea protegida', status: 'pending', priority: 'medium' })
    await loginToDashboard(page, user)
    await page.goto('/profile')

    // Activarla: la clave que se muestra es la que usaría la app autenticadora
    await page.getByRole('button', { name: 'Activar', exact: true }).click()
    await expect(page.getByRole('img', { name: 'Código QR para la app autenticadora' })).toBeVisible()
    const secret = (await page.locator('code.secret').textContent())!.replace(/\s/g, '')
    await page.getByLabel('Código de la app').fill(totp(secret))
    await page.getByRole('button', { name: 'Activar la verificación' }).click()
    await expect(page.getByText(/Activada desde/)).toBeVisible()

    // Solo con la contraseña, la API no devuelve nada aunque haya tareas
    const token = await passwordOnlyToken(user)
    const { url, anonKey } = localSupabase()
    const rows = await fetch(`${url}/rest/v1/todos?select=title`, { headers: { apikey: anonKey, Authorization: `Bearer ${token}` } })
    expect(await rows.json()).toEqual([])

    // Entrar de nuevo: tras la contraseña, pide el código
    await page.evaluate(() => localStorage.clear())
    await login(page, user)
    await expect(page.getByText('Verificación en dos pasos')).toBeVisible()
    await page.goto('/todos')
    await expect(page).toHaveURL(/\/login/)

    // Un código equivocado avisa; el bueno deja entrar (el de la ventana siguiente, para no repetir el de antes)
    await page.getByLabel('Código de verificación').fill('000000')
    await page.getByRole('button', { name: 'Verificar' }).click()
    await expect(page.getByRole('alert').filter({ hasText: 'El código no es válido' })).toBeVisible()
    await page.getByLabel('Código de verificación').fill(totp(secret, 1))
    await page.getByRole('button', { name: 'Verificar' }).click()
    // Vuelve a donde iba antes de pedirle el código
    await expect(page).toHaveURL(url => url.pathname === '/todos', { timeout: 20_000 })
    await page.goto('/todos')
    await expect(page.getByText('Tarea protegida')).toBeVisible()
  })
})

test.describe('App para Android', () => {
  test('el perfil ofrece en Android la misma descarga que mira la app, y en otros equipos no', async ({ page, user, request }, info) => {
    const { url } = await (await request.get('/android.json')).json()
    await loginToDashboard(page, user)
    await page.goto('/profile')
    await expect(page.getByRole('heading', { name: 'Apariencia' })).toBeVisible()
    const download = page.getByRole('link', { name: 'Descargar la app' })
    if (info.project.name === 'movil') await expect(download).toHaveAttribute('href', url)
    else await expect(download).toHaveCount(0)
  })

  test.describe('en iPhone', () => {
    test.use({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1' })
    test('no sale la descarga y sí cómo instalar la web', async ({ page, user }) => {
      await loginToDashboard(page, user)
      await page.goto('/profile')
      await expect(page.getByRole('heading', { name: 'Instala Apunta' })).toBeVisible()
      await expect(page.getByRole('link', { name: 'Descargar la app' })).toHaveCount(0)
    })
  })
})
