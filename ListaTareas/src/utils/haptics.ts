/**
 * Un toque corto de vibración, como en las apps nativas. Solo vibra en Android
 * (Safari no tiene la función) y nunca si el usuario pidió reducir el movimiento.
 */
export function tap(ms = 15): void {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return
  if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) return
  try {
    navigator.vibrate(ms)
  } catch {
    // Algunos navegadores lo bloquean sin un toque previo del usuario
  }
}
