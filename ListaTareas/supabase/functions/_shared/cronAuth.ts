/**
 * ¿La petición viene del cron, con la clave service_role?
 *
 * Comparar el texto con SUPABASE_SERVICE_ROLE_KEY no basta: el cron manda la clave
 * guardada en Vault (la service_role en formato JWT) y Supabase puede inyectar en
 * la función la misma clave en otro formato (las nuevas sb_secret_…). Por eso, si
 * no coincide tal cual, se le pregunta a Auth: su API de administración solo
 * responde a una clave service_role válida de este proyecto, sea del formato que sea.
 *
 * verify_jwt no sirve para esto: también deja pasar la anon key y los tokens de usuarios.
 */

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

export async function isServiceRoleRequest(req: Request): Promise<boolean> {
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
  if (!token) return false;
  if (SUPABASE_SERVICE_ROLE_KEY && token === SUPABASE_SERVICE_ROLE_KEY) return true;
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/admin/users?page=1&per_page=1`, {
      headers: { apikey: token, Authorization: `Bearer ${token}` },
    });
    await res.body?.cancel();
    return res.ok;
  } catch {
    return false;
  }
}
