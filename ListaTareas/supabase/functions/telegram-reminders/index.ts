/**
 * Edge Function: telegram-reminders
 *
 * Avisa de las tareas urgentes que vencen en las próximas 72 horas, por Telegram,
 * con notificaciones push en los dispositivos donde se activaron
 * (push_subscriptions) y en los teléfonos con la app de Android (device_tokens).
 * La ejecuta cada hora un cron de pg_cron (ver docs/SUPABASE_SETUP.md).
 *
 * Con el cuerpo {"job": "weekly-summary"} manda en su lugar el resumen de la semana
 * (gastos frente al presupuesto y entregas de la semana siguiente). Lo lanza otro cron
 * el domingo por la noche.
 *
 * Las tareas con recordatorios elegidos por el usuario (todos.reminders) no
 * entran aquí: esos los manda task-reminders a la hora pedida.
 *
 * Solo se avisa a usuarios con las notificaciones activadas
 * (profiles.notification_enabled) y con Telegram vinculado (profiles.telegram_id)
 * o algún dispositivo suscrito. Cada tarea se avisa una sola vez
 * (todos.reminder_sent): basta con que llegue por uno de los caminos.
 *
 * Variables de entorno:
 * - TELEGRAM_BOT_TOKEN (sin él, solo push; el resumen del domingo es solo Telegram)
 * - VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT: para push (_shared/webpush.ts)
 * - FIREBASE_SERVICE_ACCOUNT: para la app de Android (_shared/fcm.ts)
 * - APP_URL (opcional): URL de la app para el enlace del mensaje
 * - APP_TIMEZONE (opcional): zona horaria de las fechas, por defecto UTC
 * - SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY (las inyecta Supabase)
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { pushConfigured, sendPush, type PushTarget } from '../_shared/webpush.ts';
import { fcmConfigured, sendToDevice } from '../_shared/fcm.ts';
import { escapeHtml, sendTelegramMessage, TELEGRAM_BOT_TOKEN } from '../_shared/telegram.ts';
import { isServiceRoleRequest } from '../_shared/cronAuth.ts';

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

Deno.serve(async (req) => {
  // Solo el cron (con la service role key) puede ejecutar esta función.
  // verify_jwt no basta: también acepta la anon key y los tokens de usuarios.
  if (!(await isServiceRoleRequest(req))) {
    return json({ error: 'No autorizado' }, 401);
  }
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);

  const body = await req.json().catch(() => ({}));
  if (body?.job === 'weekly-summary') {
    if (!TELEGRAM_BOT_TOKEN) return json({ error: 'TELEGRAM_BOT_TOKEN no configurado' }, 500);
    try {
      return json(await sendWeeklySummaries());
    } catch (error) {
      console.error('❌ Error en el resumen semanal:', error);
      return json({ error: error instanceof Error ? error.message : 'Error interno' }, 500);
    }
  }

  try {
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    const now = new Date();
    const until = new Date(now.getTime() + HOURS_AHEAD * 60 * 60 * 1000);

    const { data: todos, error: todosError } = await supabase
      .from('todos')
      .select('id, title, description, due_date, user_id')
      .eq('priority', 'urgent')
      .eq('reminder_sent', false)
      // Las que tienen recordatorios elegidos los reciben a su hora (task-reminders)
      .eq('reminders', '[]')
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
      .eq('notification_enabled', true);

    if (profilesError) throw profilesError;
    const enabled = new Set((profiles ?? []).map((p) => p.id));
    const chatByUser = new Map(
      (profiles ?? []).filter((p) => p.telegram_id != null).map((p) => [p.id, Number(p.telegram_id)]),
    );

    // Dispositivos con push de esos usuarios
    const pushByUser = new Map<string, Array<PushTarget & { id: string }>>();
    if (pushConfigured && enabled.size > 0) {
      const { data: subs, error: subsError } = await supabase
        .from('push_subscriptions')
        .select('id, user_id, endpoint, p256dh, auth')
        .in('user_id', [...enabled]);
      if (subsError) throw subsError;
      for (const sub of subs ?? []) {
        const list = pushByUser.get(sub.user_id) ?? [];
        list.push(sub);
        pushByUser.set(sub.user_id, list);
      }
    }

    const phonesByUser = new Map<string, string[]>();
    if (fcmConfigured && enabled.size > 0) {
      const { data: phones, error: phonesError } = await supabase
        .from('device_tokens')
        .select('token, user_id')
        .in('user_id', [...enabled]);
      if (phonesError) throw phonesError;
      for (const { token, user_id } of phones ?? []) {
        phonesByUser.set(user_id, [...(phonesByUser.get(user_id) ?? []), token]);
      }
    }

    let sent = 0;
    let pushed = 0;
    const errors: Array<{ todo_id: string; error: string }> = [];

    for (const todo of todos) {
      if (!enabled.has(todo.user_id)) continue; // con avisos desactivados
      const chatId = TELEGRAM_BOT_TOKEN ? chatByUser.get(todo.user_id) : undefined;
      const devices = pushByUser.get(todo.user_id) ?? [];
      const phones = phonesByUser.get(todo.user_id) ?? [];
      if (!chatId && devices.length === 0 && phones.length === 0) continue; // sin ningún camino para avisar

      const dueDate = new Date(todo.due_date);
      const hoursLeft = Math.max(0, Math.round((dueDate.getTime() - now.getTime()) / 3_600_000));
      const message = buildMessage(todo.title, todo.description, dueDate, hoursLeft);
      let delivered = false;

      if (chatId) {
        const result = await sendTelegramMessage(chatId, message);
        if (result.ok) delivered = true;
        else errors.push({ todo_id: todo.id, error: `telegram: ${result.error ?? 'Error desconocido'}` });
      }

      const title = `Vence pronto: ${todo.title}`.slice(0, 120);
      const pushBody = `Quedan ${hoursLeft} h · ${dueDate.toLocaleString('es-ES', { weekday: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: APP_TIMEZONE })}`;

      for (const device of devices) {
        const result = await sendPush(device, {
          title,
          body: pushBody,
          url: '/todos',
          tag: `due-${todo.id}`,
        });
        if (result.ok) {
          delivered = true;
          pushed++;
          await supabase.from('push_subscriptions').update({ last_used_at: new Date().toISOString() }).eq('id', device.id);
        } else if (result.gone) {
          // Se desinstaló la app o se quitó el permiso: fuera
          await supabase.from('push_subscriptions').delete().eq('id', device.id);
        } else {
          errors.push({ todo_id: todo.id, error: `push: ${result.error}` });
        }
      }

      for (const token of phones) {
        const result = await sendToDevice(token, { title, body: pushBody, todo_id: todo.id, user_id: todo.user_id });
        if (result.ok) {
          delivered = true;
          pushed++;
          await supabase.from('device_tokens').update({ last_used_at: new Date().toISOString() }).eq('token', token);
        } else if (result.gone) {
          await supabase.from('device_tokens').delete().eq('token', token);
        } else {
          errors.push({ todo_id: todo.id, error: `android: ${result.error}` });
        }
      }

      if (!delivered) continue;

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

    console.log(`✅ Recordatorios enviados: ${sent} (${pushed} push), errores: ${errors.length}`);
    return json({ success: true, notifications_sent: sent, push_sent: pushed, errors });
  } catch (error) {
    console.error('❌ Error en telegram-reminders:', error);
    return json({ error: error instanceof Error ? error.message : 'Error interno' }, 500);
  }
});

// ── Resumen del domingo ─────────────────────────────────────────────────────

type ExpenseCategory = 'comida' | 'transporte' | 'universidad' | 'compras' | 'ocio' | 'otros';

const CATEGORY_LABEL: Record<ExpenseCategory, string> = {
  comida: '🍽️ Comida',
  transporte: '🚌 Transporte',
  universidad: '🎓 Universidad',
  compras: '🛍️ Compras',
  ocio: '🎮 Ocio',
  otros: '📦 Otros',
};

const MAX_TASKS_IN_SUMMARY = 5;

function money(amount: number): string {
  return `$${amount.toFixed(2)}`;
}

const localDayFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: APP_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

// Día del calendario (YYYY-MM-DD) en la zona horaria de la app
function localDay(date: Date): string {
  return localDayFmt.format(date);
}

function addDays(day: string, n: number): string {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + n);
  return date.toISOString().slice(0, 10);
}

function weekStart(day: string): string {
  const weekday = new Date(`${day}T12:00:00Z`).getUTCDay();
  return addDays(day, -((weekday + 6) % 7));
}

function tzOffsetMs(at: Date): number {
  const name = new Intl.DateTimeFormat('en-US', { timeZone: APP_TIMEZONE, timeZoneName: 'longOffset' })
    .formatToParts(at)
    .find((part) => part.type === 'timeZoneName')?.value ?? 'GMT';
  const match = name.match(/GMT([+-])(\d{1,2}):?(\d{2})?/);
  if (!match) return 0;
  const sign = match[1] === '-' ? -1 : 1;
  return sign * (Number(match[2]) * 60 + Number(match[3] ?? 0)) * 60000;
}

// Primer instante del día local, en UTC
function startOfLocalDayIso(day: string): string {
  const guess = Date.parse(`${day}T00:00:00Z`);
  return new Date(guess - tzOffsetMs(new Date(guess))).toISOString();
}

const shortDayFmt = new Intl.DateTimeFormat('es', { timeZone: 'UTC', day: 'numeric', month: 'short' });
const weekdayFmt = new Intl.DateTimeFormat('es', { timeZone: 'UTC', weekday: 'long', day: 'numeric' });

function shortDay(day: string): string {
  return shortDayFmt.format(new Date(`${day}T12:00:00Z`)).replace('.', '');
}

interface SummaryProfile {
  id: string;
  telegram_id: number | string;
  weekly_budget: number | string | null;
}

interface SummaryExpense {
  user_id: string;
  amount: number | string;
  category: ExpenseCategory;
  spent_at: string;
}

interface SummaryTodo {
  user_id: string;
  title: string;
  due_date: string;
  priority: string;
}

async function sendWeeklySummaries() {
  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

  // Se lanza el domingo por la noche; restar unas horas evita saltar a la semana nueva si el cron se retrasa
  const reference = localDay(new Date(Date.now() - 12 * 3_600_000));
  const start = weekStart(reference);
  const nextStart = addDays(start, 7);
  const previousStart = addDays(start, -7);
  const afterNext = addDays(start, 14);

  const { data: profiles, error: profilesError } = await supabase
    .from('profiles')
    .select('id, telegram_id, weekly_budget')
    .eq('notification_enabled', true)
    .not('telegram_id', 'is', null);
  if (profilesError) throw profilesError;
  if (!profiles?.length) return { success: true, summaries_sent: 0 };

  const ids = profiles.map((p) => p.id);

  const { data: expenses, error: expensesError } = await supabase
    .from('expenses')
    .select('user_id, amount, category, spent_at')
    .in('user_id', ids)
    .gte('spent_at', startOfLocalDayIso(previousStart))
    .lt('spent_at', startOfLocalDayIso(nextStart));
  if (expensesError) throw expensesError;

  const { data: todos, error: todosError } = await supabase
    .from('todos')
    .select('user_id, title, due_date, priority')
    .in('user_id', ids)
    .in('status', ['pending', 'in_progress'])
    .gte('due_date', startOfLocalDayIso(nextStart))
    .lt('due_date', startOfLocalDayIso(afterNext))
    .order('due_date', { ascending: true });
  if (todosError) throw todosError;

  const thisWeekFrom = startOfLocalDayIso(start);
  let sent = 0;
  const errors: Array<{ user_id: string; error: string }> = [];

  for (const profile of profiles as SummaryProfile[]) {
    const mine = ((expenses ?? []) as SummaryExpense[]).filter((e) => e.user_id === profile.id);
    const thisWeek = mine.filter((e) => e.spent_at >= thisWeekFrom);
    const lastWeek = mine.filter((e) => e.spent_at < thisWeekFrom);
    const upcoming = ((todos ?? []) as SummaryTodo[]).filter((t) => t.user_id === profile.id);
    const budget = profile.weekly_budget === null ? null : Number(profile.weekly_budget);

    // Sin gastos, sin presupuesto y sin entregas no hay nada que contar
    if (!thisWeek.length && budget === null && !upcoming.length) continue;

    const message = buildWeeklySummary({ start, thisWeek, lastWeek, upcoming, budget });
    const result = await sendTelegramMessage(Number(profile.telegram_id), message);
    if (!result.ok) {
      errors.push({ user_id: profile.id, error: result.error ?? 'Error desconocido' });
      continue;
    }
    sent++;
    await new Promise((resolve) => setTimeout(resolve, DELAY_BETWEEN_MESSAGES_MS));
  }

  console.log(`✅ Resúmenes semanales enviados: ${sent}, errores: ${errors.length}`);
  return { success: true, summaries_sent: sent, errors };
}

function buildWeeklySummary(input: {
  start: string;
  thisWeek: SummaryExpense[];
  lastWeek: SummaryExpense[];
  upcoming: SummaryTodo[];
  budget: number | null;
}): string {
  const { start, thisWeek, lastWeek, upcoming, budget } = input;
  const total = thisWeek.reduce((sum, e) => sum + Number(e.amount), 0);
  const previous = lastWeek.reduce((sum, e) => sum + Number(e.amount), 0);

  const lines = [`📊 <b>Tu semana</b> · ${shortDay(start)} – ${shortDay(addDays(start, 6))}`, ''];

  if (thisWeek.length) {
    lines.push(`💸 Gastaste <b>${money(total)}</b> en ${thisWeek.length === 1 ? '1 gasto' : `${thisWeek.length} gastos`}.`);
  } else {
    lines.push('💸 No apuntaste gastos esta semana.');
  }

  if (budget !== null) {
    const percent = Math.round((total / budget) * 100);
    lines.push(
      total > budget
        ? `🚨 Te pasaste del presupuesto de ${money(budget)} por ${money(total - budget)} (${percent} %).`
        : `✅ Te mantuviste en el presupuesto: sobraron ${money(budget - total)} de ${money(budget)} (${percent} %).`,
    );
  }

  if (previous > 0 && thisWeek.length) {
    const diff = total - previous;
    lines.push(
      Math.abs(diff) < 0.005
        ? `Lo mismo que la semana anterior (${money(previous)}).`
        : `${money(Math.abs(diff))} ${diff > 0 ? 'más' : 'menos'} que la semana anterior (${money(previous)}).`,
    );
  }

  if (thisWeek.length) {
    const byCategory = new Map<ExpenseCategory, number>();
    for (const e of thisWeek) byCategory.set(e.category, (byCategory.get(e.category) ?? 0) + Number(e.amount));
    lines.push('', '<b>En qué</b>');
    [...byCategory.entries()]
      .sort((a, b) => b[1] - a[1])
      .forEach(([category, amount]) => {
        lines.push(`${CATEGORY_LABEL[category] ?? category}: ${money(amount)} · ${Math.round((amount / total) * 100)} %`);
      });
  }

  lines.push('');
  if (upcoming.length) {
    lines.push(`📅 <b>La semana que viene</b>: ${upcoming.length === 1 ? '1 entrega' : `${upcoming.length} entregas`}`);
    upcoming.slice(0, MAX_TASKS_IN_SUMMARY).forEach((task) => {
      const day = weekdayFmt.format(new Date(`${localDay(new Date(task.due_date))}T12:00:00Z`));
      const flag = task.priority === 'urgent' ? ' ⚠️' : '';
      lines.push(`• ${escapeHtml(task.title.slice(0, 70))} · ${day}${flag}`);
    });
    if (upcoming.length > MAX_TASKS_IN_SUMMARY) lines.push(`…y ${upcoming.length - MAX_TASKS_IN_SUMMARY} más.`);
  } else {
    lines.push('📅 La semana que viene no tienes entregas apuntadas.');
  }

  if (APP_URL) lines.push('', `🔗 <a href="${APP_URL}/expenses">Ver tus gastos</a>`);
  return lines.join('\n');
}
