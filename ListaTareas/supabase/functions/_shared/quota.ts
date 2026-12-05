/**
 * Límite diario de llamadas a IA por usuario (tabla public.ai_usage).
 *
 * Secrets opcionales:
 * - AI_DAILY_LIMIT        llamadas de texto/imagen por día (por defecto 60)
 * - AI_DAILY_EMBED_LIMIT  embeddings por día; cada PDF genera varios (por defecto 1500)
 * - APP_TIMEZONE          zona horaria en la que se reinicia el contador (por defecto UTC)
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

export type QuotaKind = 'generate' | 'embed';

export type QuotaResult = { allowed: boolean; used: number; limit: number };

const LIMITS: Record<QuotaKind, number> = {
  generate: readLimit('AI_DAILY_LIMIT', 60),
  embed: readLimit('AI_DAILY_EMBED_LIMIT', 1500),
};

const TIMEZONE = Deno.env.get('APP_TIMEZONE') || 'UTC';

const admin = createClient(
  Deno.env.get('SUPABASE_URL') ?? '',
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
  { auth: { persistSession: false } },
);

function readLimit(name: string, fallback: number): number {
  const value = Number(Deno.env.get(name));
  return Number.isFinite(value) && value >= 1 ? Math.floor(value) : fallback;
}

/** Día actual (YYYY-MM-DD) en la zona horaria de la app. */
function today(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TIMEZONE }).format(new Date());
}

/**
 * Suma una llamada al contador del usuario si todavía le queda cupo.
 * Si la base de datos falla se deja pasar la petición: es preferible a
 * bloquear a todos los usuarios por un error temporal.
 */
export async function consumeAIQuota(userId: string, kind: QuotaKind = 'generate'): Promise<QuotaResult> {
  const limit = LIMITS[kind];
  const { data, error } = await admin.rpc('consume_ai_quota', {
    p_user_id: userId,
    p_day: today(),
    p_kind: kind,
    p_limit: limit,
  });

  if (error) {
    console.error('consume_ai_quota error:', error.message);
    return { allowed: true, used: 0, limit };
  }

  const row = Array.isArray(data) ? data[0] : data;
  return { allowed: Boolean(row?.allowed), used: Number(row?.used ?? 0), limit };
}

export const DAILY_LIMIT_MESSAGE =
  'Llegaste al límite diario de uso de IA. Se reinicia mañana; mientras tanto puedes seguir usando el resto de Apunta.';
