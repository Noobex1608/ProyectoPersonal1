import { isNetworkError } from './networkError'

/** Los errores de Supabase Auth en español y con qué hacer, para las pantallas de acceso. */
export function authErrorMessage(err: unknown, fallback = 'Algo salió mal. Inténtalo de nuevo.'): string {
  if (isNetworkError(err)) return 'Sin conexión. Revisa tu internet e inténtalo de nuevo.'
  const message = err instanceof Error ? err.message : typeof err === 'string' ? err : ''
  const status = (err as { status?: number } | null)?.status

  if (/for security purposes|rate limit|too many/i.test(message) || status === 429) {
    const seconds = message.match(/after (\d+) seconds?/i)?.[1]
    return seconds
      ? `Espera ${seconds} segundos antes de pedir otro correo.`
      : 'Has pedido demasiados correos seguidos. Espera unos minutos.'
  }
  if (/should be different|same.*password/i.test(message)) return 'La contraseña nueva tiene que ser distinta de la anterior.'
  if (/at least \d+ characters|password should be|weak password/i.test(message)) {
    return 'La contraseña es demasiado corta o fácil de adivinar. Usa al menos 6 caracteres.'
  }
  // Antes que la regla de enlaces: «Invalid TOTP code» también contiene «otp»
  if (/totp|mfa|challenge|factor/i.test(message)) {
    return /expired/i.test(message)
      ? 'El código caducó. Escribe el que muestra ahora la app.'
      : 'El código no es válido. Comprueba que es el actual e inténtalo de nuevo.'
  }
  if (/expired|invalid.*(token|otp|link)|token.*(invalid|not found)|otp/i.test(message)) {
    return 'El enlace caducó o ya se usó. Pide uno nuevo.'
  }
  if (/invalid login credentials/i.test(message)) return 'Correo o contraseña incorrectos.'
  if (/email not confirmed/i.test(message)) return 'Primero confirma tu correo con el enlace que te enviamos.'
  return fallback
}
