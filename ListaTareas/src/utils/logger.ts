/**
 * Logger mínimo: los mensajes de depuración solo aparecen en desarrollo
 * (`npm run dev`); en producción se descartan. Avisos y errores se muestran
 * siempre porque sirven para diagnosticar fallos reales.
 */
const isDev = import.meta.env.DEV

export const logger = {
  debug: (...args: unknown[]): void => {
    if (isDev) console.log(...args)
  },
  warn: (...args: unknown[]): void => console.warn(...args),
  error: (...args: unknown[]): void => console.error(...args),
}
