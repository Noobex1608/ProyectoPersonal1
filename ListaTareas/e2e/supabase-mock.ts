import type { Page, Route } from '@playwright/test'

/**
 * Un Supabase de mentira, en memoria, para las pruebas de extremo a extremo.
 *
 * Intercepta en el navegador las peticiones a SUPABASE_URL y responde como lo
 * harían Auth y PostgREST, lo justo para los flujos que se prueban: iniciar
 * sesión, leer y escribir filas (con filtros eq/gte/lte…) y las llamadas a
 * funciones. Así las pruebas no dependen de la red ni tocan datos reales.
 */

export const SUPABASE_URL = 'https://e2e.supabase.test'
export const ANON_KEY = 'e2e-anon-key'

export const USER = {
  id: '00000000-0000-4000-8000-000000000001',
  email: 'camila@example.test',
  password: 'contraseña-de-prueba'
}

type Row = Record<string, unknown>

export interface MockSupabase {
  tables: Record<string, Row[]>
  /** Peticiones de escritura recibidas, para comprobar qué guardó la app. */
  writes: { method: string; table: string; body: unknown }[]
}

const iso = () => new Date().toISOString()

function authUser() {
  return {
    id: USER.id,
    aud: 'authenticated',
    role: 'authenticated',
    email: USER.email,
    email_confirmed_at: '2026-10-01T12:00:00Z',
    app_metadata: { provider: 'email', providers: ['email'] },
    user_metadata: { full_name: 'Camila' },
    identities: [],
    created_at: '2026-10-01T12:00:00Z',
    updated_at: iso()
  }
}

function session() {
  // Un JWT que el cliente solo decodifica (no verifica la firma)
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
  const exp = Math.floor(Date.now() / 1000) + 3600
  const accessToken = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, email: USER.email, role: 'authenticated', aud: 'authenticated', exp })}.firma`
  return {
    access_token: accessToken,
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: exp,
    refresh_token: 'e2e-refresh',
    user: authUser()
  }
}

/** Filtros de PostgREST que usa la app: col=eq.x, gte., lte., gt., lt., is.null, in.(a,b) */
function matches(row: Row, params: URLSearchParams): boolean {
  for (const [key, raw] of params) {
    if (['select', 'order', 'limit', 'offset', 'columns', 'on_conflict'].includes(key)) continue
    const dot = raw.indexOf('.')
    if (dot < 0) continue
    const op = raw.slice(0, dot)
    const value = raw.slice(dot + 1)
    const cell = row[key]
    const text = cell == null ? null : String(cell)
    switch (op) {
      case 'eq': if (text !== value) return false; break
      case 'neq': if (text === value) return false; break
      case 'gte': if (text == null || text < value) return false; break
      case 'gt': if (text == null || text <= value) return false; break
      case 'lte': if (text == null || text > value) return false; break
      case 'lt': if (text == null || text >= value) return false; break
      case 'is': if (value === 'null' ? cell != null : String(cell) !== value) return false; break
      case 'in': if (!value.replace(/^\(|\)$/g, '').split(',').includes(text ?? '')) return false; break
      default: break
    }
  }
  return true
}

function applyOrder(rows: Row[], order: string | null): Row[] {
  if (!order) return rows
  const [col, dir] = order.split(',')[0]!.split('.')
  const sign = dir === 'desc' ? -1 : 1
  return [...rows].sort((a, b) => String(a[col!] ?? '').localeCompare(String(b[col!] ?? '')) * sign)
}

export async function mockSupabase(page: Page, seed: Partial<Record<string, Row[]>> = {}): Promise<MockSupabase> {
  const state: MockSupabase = {
    tables: {
      profiles: [{
        id: USER.id,
        email: USER.email,
        full_name: 'Camila',
        weekly_budget: null,
        telegram_chat_id: null,
        created_at: '2026-10-01T12:00:00Z',
        updated_at: '2026-10-01T12:00:00Z'
      }],
      todos: [],
      categories: [],
      subtasks: [],
      tags: [],
      todo_tags: [],
      expenses: [],
      ...seed
    } as Record<string, Row[]>,
    writes: []
  }
  const table = (name: string) => (state.tables[name] ??= [])

  /** Las tareas vienen con su categoría, subtareas y etiquetas, como en el select de la app. */
  const withRelations = (name: string, row: Row): Row => {
    if (name !== 'todos') return row
    return {
      ...row,
      category: table('categories').find(c => c.id === row.category_id) ?? null,
      subtasks: table('subtasks').filter(s => s.todo_id === row.id),
      tags: []
    }
  }

  const json = (route: Route, status: number, body: unknown, headers: Record<string, string> = {}) =>
    route.fulfill({
      status,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*', ...headers },
      body: body === undefined ? '' : JSON.stringify(body)
    })

  await page.route(`${SUPABASE_URL}/**`, async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const path = url.pathname
    const method = req.method()

    if (method === 'OPTIONS') {
      return route.fulfill({
        status: 204,
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-headers': '*',
          'access-control-allow-methods': 'GET,POST,PATCH,PUT,DELETE,OPTIONS'
        }
      })
    }

    // ---- Auth ----
    if (path === '/auth/v1/token') {
      const body = req.postDataJSON() as { email?: string; password?: string } | null
      if (url.searchParams.get('grant_type') === 'password' && (body?.email !== USER.email || body?.password !== USER.password)) {
        return json(route, 400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' })
      }
      return json(route, 200, session())
    }
    if (path === '/auth/v1/user') return json(route, 200, authUser())
    if (path === '/auth/v1/logout') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } })
    if (path.startsWith('/auth/v1/')) return json(route, 200, {})

    // ---- Funciones y RPC: respuesta vacía ----
    if (path.startsWith('/functions/v1/')) return json(route, 200, { ok: true })
    if (path.startsWith('/rest/v1/rpc/')) return json(route, 200, null)
    if (path.startsWith('/storage/v1/')) return json(route, 200, [])

    // ---- PostgREST ----
    const match = path.match(/^\/rest\/v1\/([a-z_]+)$/)
    if (!match) return json(route, 404, { message: `Ruta no simulada: ${path}` })
    const name = match[1]!
    const rows = table(name)
    const wantsObject = (req.headers()['accept'] ?? '').includes('vnd.pgrst.object')
    const reply = (data: Row[]) => {
      const out = data.map(r => withRelations(name, r))
      const range = `0-${Math.max(out.length - 1, 0)}/${out.length}`
      if (wantsObject) {
        return out.length === 1
          ? json(route, 200, out[0], { 'content-range': range })
          : json(route, 406, { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' })
      }
      return json(route, 200, out, { 'content-range': range })
    }

    if (method === 'GET' || method === 'HEAD') {
      let found = applyOrder(rows.filter(r => matches(r, url.searchParams)), url.searchParams.get('order'))
      const offset = Number(url.searchParams.get('offset') ?? 0)
      const limit = url.searchParams.get('limit')
      found = found.slice(offset, limit ? offset + Number(limit) : undefined)
      return reply(found)
    }

    if (method === 'POST') {
      const body = req.postDataJSON() as Row | Row[]
      state.writes.push({ method, table: name, body })
      const created = (Array.isArray(body) ? body : [body]).map(item => ({
        id: crypto.randomUUID(),
        user_id: USER.id,
        created_at: iso(),
        updated_at: iso(),
        ...item
      }))
      rows.push(...created)
      return reply(created)
    }

    if (method === 'PATCH') {
      const body = req.postDataJSON() as Row
      state.writes.push({ method, table: name, body })
      const changed = rows.filter(r => matches(r, url.searchParams))
      for (const r of changed) Object.assign(r, body, { updated_at: iso() })
      return reply(changed)
    }

    if (method === 'DELETE') {
      state.writes.push({ method, table: name, body: Object.fromEntries(url.searchParams) })
      const gone = rows.filter(r => matches(r, url.searchParams))
      state.tables[name] = rows.filter(r => !gone.includes(r))
      return reply(gone)
    }

    return json(route, 405, { message: 'Método no simulado' })
  })

  // Sin Realtime en las pruebas
  await page.routeWebSocket(/\/realtime\/v1\//, ws => ws.close())

  return state
}
