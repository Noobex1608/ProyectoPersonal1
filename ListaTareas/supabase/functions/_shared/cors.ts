/**
 * CORS restringido a los orígenes de la app.
 *
 * Secret ALLOWED_ORIGINS: lista separada por comas, p. ej.
 *   supabase secrets set ALLOWED_ORIGINS=https://apunta.vercel.app
 * Los orígenes de desarrollo local (localhost / 127.0.0.1) siempre se aceptan.
 * Si ALLOWED_ORIGINS no está configurado se acepta cualquier origen, para no
 * romper un despliegue existente; configúralo en producción.
 *
 * Nota: CORS solo impide que OTRAS webs llamen a la función desde un navegador.
 * La protección real frente a abuso es la autenticación y el límite diario.
 */
const ALLOWED_ORIGINS = (Deno.env.get('ALLOWED_ORIGINS') ?? '')
  .split(',')
  .map((o) => o.trim().replace(/\/$/, ''))
  .filter(Boolean);

const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

const BASE_HEADERS = {
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  Vary: 'Origin',
};

function isAllowed(origin: string): boolean {
  if (ALLOWED_ORIGINS.length === 0) return true;
  return LOCAL_ORIGIN.test(origin) || ALLOWED_ORIGINS.includes(origin);
}

/** Cabeceras CORS para la petición: solo refleja el origen si está permitido. */
export function corsHeadersFor(req: Request): Record<string, string> {
  const origin = req.headers.get('Origin') ?? '';
  if (origin && isAllowed(origin)) {
    return { ...BASE_HEADERS, 'Access-Control-Allow-Origin': origin };
  }
  return { ...BASE_HEADERS };
}

/** true si la petición viene de un navegador en un origen no permitido. */
export function isForbiddenOrigin(req: Request): boolean {
  const origin = req.headers.get('Origin');
  return Boolean(origin) && !isAllowed(origin!);
}
