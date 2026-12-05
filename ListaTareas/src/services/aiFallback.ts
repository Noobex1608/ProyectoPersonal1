import { AIDailyLimitError } from './aiProxy'
import { logger } from '@/utils/logger'

/**
 * Ejecuta la llamada principal y, si falla, la de respaldo.
 * Si el usuario llegó a su límite diario no se intenta el respaldo: ambos proveedores
 * comparten el mismo cupo, así que también fallaría.
 * Si fallan las dos, se lanza el error de la principal, que suele ser el más descriptivo.
 */
export async function withFallback<T>(
  primary: () => Promise<T>,
  fallback: () => Promise<T>,
  task: string
): Promise<T> {
  try {
    return await primary()
  } catch (primaryError) {
    if (primaryError instanceof AIDailyLimitError) throw primaryError
    logger.warn(`⚠️ Falló la IA principal al ${task}; usando el respaldo...`, primaryError)
    try {
      return await fallback()
    } catch (fallbackError) {
      if (fallbackError instanceof AIDailyLimitError) throw fallbackError
      logger.error(`❌ Fallaron los dos servicios de IA al ${task}:`, fallbackError)
      throw primaryError
    }
  }
}
