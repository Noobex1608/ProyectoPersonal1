/**
 * Edge Function: task-reminders
 *
 * Manda los recordatorios que el usuario eligió para cada tarea («Recordarme» en
 * el formulario: todos.reminders → todo_reminders). La ejecuta un cron de pg_cron
 * cada minuto (ver docs/SUPABASE_SETUP.md).
 *
 * Llegan como notificación push a todos los dispositivos donde se activaron
 * (push_subscriptions) y, si tiene el bot vinculado, también por Telegram. No
 * depende de profiles.notification_enabled: ese interruptor es para los avisos
 * automáticos; estos los pidió el usuario tarea por tarea.
 *
 * En la app de Android los hace sonar el propio teléfono: aquí solo se le pide que
 * sincronice cuando cambia alguna tarea (device_tokens.stale).
 *
 * claim_due_reminders marca cada recordatorio como mandado al tomarlo, así que
 * se avisa como mucho una vez aunque dos ejecuciones se crucen.
 *
 * Variables de entorno:
 * - VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT: para push (_shared/webpush.ts)
 * - TELEGRAM_BOT_TOKEN (opcional): para mandarlos también por Telegram
 * - FIREBASE_SERVICE_ACCOUNT (opcional): para la app de Android (_shared/fcm.ts)
 * - APP_URL (opcional): URL de la app para el enlace del mensaje de Telegram
 * - APP_TIMEZONE (opcional): zona horaria de las fechas, por defecto UTC
 * - SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY (las inyecta Supabase)
 */

import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { pushConfigured, sendPush, type PushTarget } from '../_shared/webpush.ts';
import { fcmConfigured, sendToDevice } from '../_shared/fcm.ts';
import { escapeHtml, sendTelegramMessage, TELEGRAM_BOT_TOKEN } from '../_shared/telegram.ts';
import { isServiceRoleRequest } from '../_shared/cronAuth.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const APP_URL = (Deno.env.get('APP_URL') ?? '').replace(/\/$/, '');
const APP_TIMEZONE = Deno.env.get('APP_TIMEZONE') ?? 'UTC';

interface DueReminder {
  reminder_id: string;
  todo_id: string;
  user_id: string;
  title: string;
  due_date: string | null;
  remind_at: string;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const dueFmt = new Intl.DateTimeFormat('es-ES', {
  weekday: 'long',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: APP_TIMEZONE,
});

/** «Vence en 2 h · martes, 8 dic, 23:59» o, sin fecha, solo el recordatorio. */
function dueLine(dueDate: string | null, now: Date): string {
  if (!dueDate) return 'Te pediste un recordatorio de esta tarea';
  const due = new Date(dueDate);
  const minutes = Math.round((due.getTime() - now.getTime()) / 60000);
  const when = dueFmt.format(due);
  if (minutes < 0) return `Venció el ${when}`;
  if (minutes < 60) return `Vence en ${Math.max(1, minutes)} min · ${when}`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `Vence en ${hours} h · ${when}`;
  return `Vence en ${Math.round(hours / 24)} días · ${when}`;
}

/** Pide a los teléfonos con tareas cambiadas que sincronicen. Si falla, los recordatorios salen igual. */
async function syncDevices(supabase: SupabaseClient): Promise<void> {
  if (!fcmConfigured) return;
  // Se desmarcan antes de mandar: un cambio que llegue entretanto los vuelve a marcar
  const { data: devices, error } = await supabase.from('device_tokens').update({ stale: false }).eq('stale', true).select('token');
  if (error) {
    console.error('❌ No se pudo ver qué teléfonos sincronizar:', error);
    return;
  }
  await Promise.all((devices ?? []).map(async ({ token }) => {
    // Prioridad normal: con la pantalla encendida llega al momento, y si no, no despierta al teléfono.
    // Pasada una hora sobra, porque la app sincroniza sola
    const result = await sendToDevice(token, { sync: '1' }, { priority: 'NORMAL', ttl: '3600s', collapse_key: 'sync' });
    if (result.ok) return;
    if (result.gone) await supabase.from('device_tokens').delete().eq('token', token);
    else {
      console.error('❌ No se pudo pedir la sincronización:', result.error);
      await supabase.from('device_tokens').update({ stale: true }).eq('token', token);
    }
  }));
}

Deno.serve(async (req) => {
  // Solo el cron (con la service role key). verify_jwt no basta: también acepta la
  // anon key y los tokens de usuarios.
  if (!(await isServiceRoleRequest(req))) {
    return json({ error: 'No autorizado' }, 401);
  }
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);

  try {
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    const [{ data, error }] = await Promise.all([
      supabase.rpc('claim_due_reminders', { max_rows: 200 }),
      syncDevices(supabase),
    ]);
    if (error) throw error;
    const reminders = (data ?? []) as DueReminder[];
    if (reminders.length === 0) return json({ success: true, reminders_sent: 0 });

    const userIds = [...new Set(reminders.map((r) => r.user_id))];

    const pushByUser = new Map<string, Array<PushTarget & { id: string }>>();
    if (pushConfigured) {
      const { data: subs, error: subsError } = await supabase
        .from('push_subscriptions')
        .select('id, user_id, endpoint, p256dh, auth')
        .in('user_id', userIds);
      if (subsError) throw subsError;
      for (const sub of subs ?? []) {
        const list = pushByUser.get(sub.user_id) ?? [];
        list.push(sub);
        pushByUser.set(sub.user_id, list);
      }
    }

    const chatByUser = new Map<string, number>();
    if (TELEGRAM_BOT_TOKEN) {
      const { data: profiles, error: profilesError } = await supabase
        .from('profiles')
        .select('id, telegram_id')
        .in('id', userIds)
        .not('telegram_id', 'is', null);
      if (profilesError) throw profilesError;
      for (const p of profiles ?? []) chatByUser.set(p.id, Number(p.telegram_id));
    }

    const now = new Date();
    let delivered = 0;
    let pushed = 0;
    const gone = new Set<string>();
    const errors: Array<{ reminder_id: string; error: string }> = [];

    for (const reminder of reminders) {
      const body = dueLine(reminder.due_date, now);
      let ok = false;

      for (const device of pushByUser.get(reminder.user_id) ?? []) {
        if (gone.has(device.id)) continue;
        const result = await sendPush(device, {
          title: `Recordatorio: ${reminder.title}`.slice(0, 120),
          body,
          url: '/todos',
          // Uno nuevo de la misma tarea sustituye al anterior en vez de apilarse
          tag: `reminder-${reminder.todo_id}`,
        });
        if (result.ok) {
          ok = true;
          pushed++;
          await supabase.from('push_subscriptions').update({ last_used_at: new Date().toISOString() }).eq('id', device.id);
        } else if (result.gone) {
          // Se desinstaló la app o se quitó el permiso: fuera
          gone.add(device.id);
          await supabase.from('push_subscriptions').delete().eq('id', device.id);
        } else {
          errors.push({ reminder_id: reminder.reminder_id, error: `push: ${result.error}` });
        }
      }

      const chatId = chatByUser.get(reminder.user_id);
      if (chatId) {
        const lines = [`⏰ <b>Recordatorio</b>`, '', `📋 <b>${escapeHtml(reminder.title)}</b>`, body];
        if (APP_URL) lines.push('', `🔗 <a href="${APP_URL}/todos">Ver mis tareas</a>`);
        const result = await sendTelegramMessage(chatId, lines.join('\n'));
        if (result.ok) ok = true;
        else errors.push({ reminder_id: reminder.reminder_id, error: `telegram: ${result.error ?? 'Error desconocido'}` });
      }

      if (ok) delivered++;
    }

    console.log(`✅ Recordatorios: ${delivered}/${reminders.length} entregados (${pushed} push), errores: ${errors.length}`);
    return json({ success: true, reminders_due: reminders.length, reminders_sent: delivered, push_sent: pushed, errors });
  } catch (error) {
    console.error('❌ Error en task-reminders:', error);
    return json({ error: error instanceof Error ? error.message : 'Error interno' }, 500);
  }
});
