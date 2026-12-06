/**
 * Edge Function: delete-account
 *
 * Borra la cuenta de quien la llama, sin vuelta atrás:
 * 1. Sus PDFs de estudio en Storage (study-pdfs/<id>/…), que no se borran solos.
 * 2. El usuario de Auth. Todas las tablas cuelgan de auth.users con ON DELETE
 *    CASCADE (perfil con Telegram y Moodle, tareas, subtareas, etiquetas,
 *    categorías, gastos, exámenes, sesiones de estudio, fragmentos, uso de IA…),
 *    así que se van con él.
 *
 * Solo borra la cuenta del token de la petición: nadie puede borrar la de otro.
 *
 * Variables: SUPABASE_URL, SUPABASE_ANON_KEY y SUPABASE_SERVICE_ROLE_KEY (las pone
 * Supabase). Opcional: ALLOWED_ORIGINS (ver _shared/cors.ts).
 *
 * Despliegue: supabase functions deploy delete-account
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeadersFor, isForbiddenOrigin } from '../_shared/cors.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

const STUDY_BUCKET = 'study-pdfs';

/** El nivel de la sesión (aal1: solo contraseña; aal2: también el código). */
function tokenAal(token: string): string {
  try {
    const payload = token.split('.')[1] ?? '';
    return JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/'))).aal ?? 'aal1';
  } catch {
    return 'aal1';
  }
}
const PAGE = 1000;

Deno.serve(async (req) => {
  const cors = corsHeadersFor(req);
  const reply = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (isForbiddenOrigin(req)) return reply({ error: 'Origen no permitido' }, 403);
  if (req.method !== 'POST') return reply({ error: 'Método no permitido' }, 405);

  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return reply({ error: 'Falta la sesión' }, 401);

  // Quién llama, según su propio token
  const asUser = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false },
  });
  const { data: { user }, error: userError } = await asUser.auth.getUser(token);
  if (userError || !user) return reply({ error: 'Sesión no válida' }, 401);

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false } });

  // Con verificación en dos pasos, solo una sesión que pasó el código puede borrarla
  const { data: factors } = await admin.auth.admin.mfa.listFactors({ userId: user.id });
  const hasFactor = (factors?.factors ?? []).some((f) => f.status === 'verified');
  if (hasFactor && tokenAal(token) !== 'aal2') {
    return reply({ error: 'Confirma antes el código de tu app autenticadora' }, 403);
  }

  try {
    // 1. PDFs de estudio: se listan por páginas y se borran
    for (;;) {
      const { data: files, error } = await admin.storage.from(STUDY_BUCKET).list(user.id, { limit: PAGE });
      if (error) throw error;
      if (!files?.length) break;
      const paths = files.map((f) => `${user.id}/${f.name}`);
      const { error: removeError } = await admin.storage.from(STUDY_BUCKET).remove(paths);
      if (removeError) throw removeError;
      if (files.length < PAGE) break;
    }

    // 2. El usuario; lo demás se borra en cascada
    const { error: deleteError } = await admin.auth.admin.deleteUser(user.id);
    if (deleteError) throw deleteError;

    return reply({ ok: true });
  } catch (err) {
    console.error('delete-account', user.id, err);
    return reply({ error: 'No se pudo eliminar la cuenta. Inténtalo de nuevo más tarde.' }, 500);
  }
});
