/**
 * Qué tipo de dispositivo es: un móvil o tablet con iOS, uno con Android, o un
 * ordenador. Sirve para ofrecer cosas que solo tienen sentido en el móvil
 * (instalar la app) y para elegir el calendario que se abre.
 */

export type DevicePlatform = 'ios' | 'android' | 'desktop'

export interface DeviceHints {
  userAgent: string
  /** Puntos táctiles: el iPad con iPadOS se presenta como un Mac, pero táctil */
  maxTouchPoints?: number
  /** navigator.userAgentData.mobile (Chrome y Edge); undefined donde no existe */
  uaDataMobile?: boolean
}

export function devicePlatform({ userAgent, maxTouchPoints = 0, uaDataMobile }: DeviceHints): DevicePlatform {
  if (/iPhone|iPad|iPod/i.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)) return 'ios'
  if (/Android/i.test(userAgent)) return 'android'
  // Otros móviles que no dicen Android (p. ej. algunos navegadores con «Mobi»)
  if (uaDataMobile === true || /Mobi/i.test(userAgent)) return 'android'
  return 'desktop'
}

/** El dispositivo en el que corre la app. */
export function currentPlatform(): DevicePlatform {
  if (typeof navigator === 'undefined') return 'desktop'
  const uaData = (navigator as Navigator & { userAgentData?: { mobile?: boolean } }).userAgentData
  return devicePlatform({
    userAgent: navigator.userAgent,
    maxTouchPoints: navigator.maxTouchPoints,
    uaDataMobile: uaData?.mobile
  })
}

export const isMobileDevice = () => currentPlatform() !== 'desktop'
