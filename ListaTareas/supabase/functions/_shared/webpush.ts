/**
 * Envío de notificaciones Web Push con las claves VAPID de los secretos:
 * VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY y VAPID_SUBJECT (una URL o un mailto:).
 * En local salen de supabase/functions/.env.
 */
import webpush from 'npm:web-push@3.6.7';

const PUBLIC_KEY = Deno.env.get('VAPID_PUBLIC_KEY') ?? '';
const PRIVATE_KEY = Deno.env.get('VAPID_PRIVATE_KEY') ?? '';
const SUBJECT = Deno.env.get('VAPID_SUBJECT') ?? 'https://proyecto-personal1.vercel.app';

export const pushConfigured = Boolean(PUBLIC_KEY && PRIVATE_KEY);
if (pushConfigured) webpush.setVapidDetails(SUBJECT, PUBLIC_KEY, PRIVATE_KEY);

export interface PushTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

/**
 * ok: entregada al servicio push. gone: la suscripción ya no existe (se
 * desinstaló la app o se quitó el permiso) y hay que borrarla.
 */
export type PushResult = { ok: true } | { ok: false; gone: boolean; error: string };

export async function sendPush(target: PushTarget, payload: PushPayload): Promise<PushResult> {
  if (!pushConfigured) return { ok: false, gone: false, error: 'VAPID no configurado' };
  try {
    await webpush.sendNotification(
      { endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } },
      JSON.stringify(payload),
      // Si el móvil está apagado, el aviso espera hasta 12 horas
      { TTL: 12 * 3600, urgency: 'high' },
    );
    return { ok: true };
  } catch (err) {
    const status = (err as { statusCode?: number }).statusCode ?? 0;
    return { ok: false, gone: status === 404 || status === 410, error: `${status} ${(err as Error).message}` };
  }
}
