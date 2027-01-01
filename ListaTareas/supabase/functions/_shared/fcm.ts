/**
 * Avisos a la app de Android por Firebase Cloud Messaging.
 * FIREBASE_SERVICE_ACCOUNT es el JSON de la cuenta de servicio, entero.
 */
import { JWT } from 'npm:google-auth-library@9.15.1';
import type { PushResult } from './webpush.ts';

// Un secreto mal pegado no debe parar también los avisos por Telegram
function readAccount() {
  try {
    return JSON.parse(Deno.env.get('FIREBASE_SERVICE_ACCOUNT') || 'null');
  } catch {
    console.error('FIREBASE_SERVICE_ACCOUNT no es un JSON válido');
    return null;
  }
}

const account = readAccount();

export const fcmConfigured = Boolean(account);

// Guarda el token de acceso y lo renueva solo
const auth = account && new JWT({
  email: account.client_email,
  key: account.private_key,
  scopes: ['https://www.googleapis.com/auth/firebase.messaging'],
});

// Si el móvil está apagado, el aviso espera hasta 12 horas
const NOTICE = { priority: 'HIGH', ttl: '43200s' };

/** Solo datos: la notificación la monta la app, con sus botones. Los valores tienen que ser texto. */
export async function sendToDevice(token: string, data: Record<string, string>, android: Record<string, string> = NOTICE): Promise<PushResult> {
  if (!auth) return { ok: false, gone: false, error: 'Firebase no configurado' };
  try {
    const { token: access } = await auth.getAccessToken();
    const res = await fetch(`https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${access}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: { token, data, android } }),
    });
    const text = await res.text();
    if (res.ok) return { ok: true };
    return { ok: false, gone: text.includes('"UNREGISTERED"'), error: `${res.status} ${text.slice(0, 300)}` };
  } catch (err) {
    return { ok: false, gone: false, error: (err as Error).message };
  }
}
