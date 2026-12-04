/**
 * Edge Function: telegram-reminders
 *
 * Avisa por Telegram de las tareas urgentes que vencen en las próximas 72 horas.
 * La ejecuta cada hora un cron de pg_cron (ver docs/SUPABASE_SETUP.md).
 *
 * Solo se avisa a usuarios que:
 * - tienen Telegram vinculado (profiles.telegram_id)
 * - tienen las notificaciones activadas (profiles.notification_enabled)
 * Cada tarea se avisa una sola vez (todos.reminder_sent).
 *
 * Variables de entorno requeridas:
 * - TELEGRAM_BOT_TOKEN
 * - APP_URL (opcional): URL de la app para el enlace del mensaje
 * - APP_TIMEZONE (opcional): zona horaria de las fechas, por defecto UTC
 * - SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY (las inyecta Supabase)
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const TELEGRAM_BOT_TOKEN = Deno.env.get('TELEGRAM_BOT_TOKEN') ?? '';
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const APP_URL = (Deno.env.get('APP_URL') ?? '').replace(/\/$/, '');
// Zona horaria para mostrar la fecha límite (p. ej. America/Mexico_City)
const APP_TIMEZONE = Deno.env.get('APP_TIMEZONE') ?? 'UTC';

// Ventana de aviso y pausa entre mensajes (Telegram admite ~30 mensajes/segundo)
const HOURS_AHEAD = 72;
const DELAY_BETWEEN_MESSAGES_MS = 100;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** Escapa texto del usuario para el modo HTML de Telegram. */
function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function buildMessage(title: string, description: string | null, dueDate: Date, hoursLeft: number): string {
  const due = dueDate.toLocaleString('es-ES', {
    dateStyle: 'full',
    timeStyle: 'short',
    timeZone: APP_TIMEZONE,
  });
  const lines = [
    '⚠️ <b>Tarea urgente próxima a vencer</b>',
    '',
    `📋 <b>${escapeHtml(title)}</b>`,
  ];
  if (description) lines.push(escapeHtml(description.slice(0, 500)));
  lines.push('', `⏰ Quedan ${hoursLeft} hora(s)`, `📅 ${due}`);
  if (APP_URL) lines.push('', `🔗 <a href="${APP_URL}/todos">Ver mis tareas</a>`);
  return lines.join('\n');
}

async function sendTelegramMessage(chatId: number, text: string): Promise<{ ok: boolean; error?: string }> {
  const response = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
    }),
  });
  const data = await response.json().catch(() => ({}));
  return data.ok ? { ok: true } : { ok: false, error: data.description ?? `HTTP ${response.status}` };
}

Deno.serve(async (req) => {
  // Solo el cron (con la service role key) puede ejecutar esta función.
  // verify_jwt no basta: también acepta la anon key y los tokens de usuarios.
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!SUPABASE_SERVICE_ROLE_KEY || token !== SUPABASE_SERVICE_ROLE_KEY) {
    return json({ error: 'No autorizado' }, 401);
  }
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);
  if (!TELEGRAM_BOT_TOKEN) return json({ error: 'TELEGRAM_BOT_TOKEN no configurado' }, 500);

  try {
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    const now = new Date();
    const until = new Date(now.getTime() + HOURS_AHEAD * 60 * 60 * 1000);

    const { data: todos, error: todosError } = await supabase
      .from('todos')
      .select('id, title, description, due_date, user_id')
      .eq('priority', 'urgent')
      .eq('reminder_sent', false)
      .in('status', ['pending', 'in_progress'])
      .gte('due_date', now.toISOString())
      .lte('due_date', until.toISOString());

    if (todosError) throw todosError;
    if (!todos || todos.length === 0) {
      return json({ success: true, notifications_sent: 0, message: 'No hay tareas urgentes por avisar' });
    }

    const userIds = [...new Set(todos.map((t) => t.user_id))];
    const { data: profiles, error: profilesError } = await supabase
      .from('profiles')
      .select('id, telegram_id')
      .in('id', userIds)
      .eq('notification_enabled', true)
      .not('telegram_id', 'is', null);

    if (profilesError) throw profilesError;
    const chatByUser = new Map((profiles ?? []).map((p) => [p.id, Number(p.telegram_id)]));

    let sent = 0;
    const errors: Array<{ todo_id: string; error: string }> = [];

    for (const todo of todos) {
      const chatId = chatByUser.get(todo.user_id);
      if (!chatId) continue; // sin Telegram vinculado o con avisos desactivados

      const dueDate = new Date(todo.due_date);
      const hoursLeft = Math.max(0, Math.round((dueDate.getTime() - now.getTime()) / 3_600_000));
      const message = buildMessage(todo.title, todo.description, dueDate, hoursLeft);

      const result = await sendTelegramMessage(chatId, message);
      if (!result.ok) {
        errors.push({ todo_id: todo.id, error: result.error ?? 'Error desconocido' });
        continue;
      }

      await supabase.from('todos').update({ reminder_sent: true }).eq('id', todo.id);
      await supabase.from('notifications').insert({
        user_id: todo.user_id,
        todo_id: todo.id,
        type: 'due_soon',
        scheduled_for: now.toISOString(),
        sent: true,
        sent_at: new Date().toISOString(),
        message,
      });
      sent++;

      await new Promise((resolve) => setTimeout(resolve, DELAY_BETWEEN_MESSAGES_MS));
    }

    console.log(`✅ Recordatorios enviados: ${sent}, errores: ${errors.length}`);
    return json({ success: true, notifications_sent: sent, errors });
  } catch (error) {
    console.error('❌ Error en telegram-reminders:', error);
    return json({ error: error instanceof Error ? error.message : 'Error interno' }, 500);
  }
});
