/**
 * Verificación en dos pasos: si a una sesión le falta el segundo paso.
 *
 * Se mira solo la sesión (sin red): el nivel `aal` del token y si la cuenta
 * tiene un factor verificado. Con factor y aal1, solo se ha puesto la
 * contraseña y hay que pedir el código antes de dejar entrar.
 */

interface SessionLike {
  access_token: string
  user: { factors?: Array<{ status: string }> | null }
}

/** El `aal` del token (aal1 si no se puede leer). */
export function tokenAal(accessToken: string): string {
  try {
    const payload = accessToken.split('.')[1] ?? ''
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(payload.length / 4) * 4, '='))
    return (JSON.parse(json) as { aal?: string }).aal ?? 'aal1'
  } catch {
    return 'aal1'
  }
}

export function needsSecondFactor(session: SessionLike | null | undefined): boolean {
  if (!session) return false
  const hasFactor = (session.user.factors ?? []).some(f => f.status === 'verified')
  return hasFactor && tokenAal(session.access_token) !== 'aal2'
}

/** Solo seis cifras (se aceptan espacios al pegarlo). */
export function cleanTotpCode(value: string): string {
  return value.replace(/\D/g, '').slice(0, 6)
}
