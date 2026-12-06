/**
 * Edge Function: calendar-feed
 *
 * Sirve el calendario (.ics) con las entregas de un usuario para suscribirse
 * desde Google Calendar, Apple Calendar u Outlook:
 *   GET /functions/v1/calendar-feed?token=<token de calendar_feeds>
 *
 * Los calendarios no mandan sesión de Supabase, así que se despliega con
 * verify_jwt = false (supabase/config.jsonc) y el token largo y aleatorio hace
 * de llave. Quien lo tenga ve los títulos de las entregas: desde Perfil se puede
 * cambiar por uno nuevo o quitar.
 *
 * Incluye las tareas pendientes con fecha y las hechas de los últimos 60 días
 * (marcadas con ✓), para que no desaparezcan de golpe del calendario.
 *
 * Variables: SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY (las pone Supabase),
 * APP_URL para el enlace a la app.
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { buildCalendar, type FeedTodo } from '../_shared/ics.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const APP_URL = Deno.env.get('APP_URL') ?? 'https://proyecto-personal1.vercel.app';

const DONE_DAYS = 60;
const MAX_EVENTS = 1000;

const text = (body: string, status: number) =>
  new Response(body, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });

Deno.serve(async (req) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return text('Método no permitido', 405);

  const token = new URL(req.url).searchParams.get('token') ?? '';
  if (!/^[a-f0-9]{40,128}$/.test(token)) return text('Enlace de calendario no válido', 404);

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false } });

  const { data: feed, error: feedError } = await admin
    .from('calendar_feeds')
    .select('user_id')
    .eq('token', token)
    .maybeSingle();
  if (feedError) {
    console.error('calendar-feed', feedError);
    return text('No se pudo leer el calendario', 500);
  }
  // Mismo mensaje que un token mal formado: no se distingue cuál existió
  if (!feed) return text('Enlace de calendario no válido', 404);

  const since = new Date(Date.now() - DONE_DAYS * 86_400_000).toISOString();
  const { data: rows, error } = await admin
    .from('todos')
    .select('id, title, description, due_date, status, priority, updated_at, category:categories(name)')
    .eq('user_id', feed.user_id)
    .not('due_date', 'is', null)
    .or(`status.in.(pending,in_progress),and(status.eq.completed,due_date.gte.${since})`)
    .order('due_date', { ascending: true })
    .limit(MAX_EVENTS);
  if (error) {
    console.error('calendar-feed', error);
    return text('No se pudo leer el calendario', 500);
  }

  const todos: FeedTodo[] = (rows ?? []).map((row) => {
    const category = row.category as { name: string } | { name: string }[] | null;
    return {
      id: row.id,
      title: row.title,
      description: row.description,
      due_date: row.due_date as string,
      status: row.status,
      priority: row.priority,
      updated_at: row.updated_at,
      category_name: (Array.isArray(category) ? category[0]?.name : category?.name) ?? null,
    };
  });

  const body = buildCalendar(todos, { appUrl: APP_URL });
  return new Response(req.method === 'HEAD' ? null : body, {
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'inline; filename="apunta.ics"',
      'Cache-Control': 'private, max-age=300',
    },
  });
});
