import { describe, expect, it } from 'vitest'
import { devicePlatform } from './device'

const UA = {
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  ipadAsMac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  chromeAndroid: 'Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  androidTablet: 'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  chromeWindows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  chromeMac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
}

describe('devicePlatform', () => {
  it('reconoce iPhone y el iPad que se presenta como Mac', () => {
    expect(devicePlatform({ userAgent: UA.iphone })).toBe('ios')
    expect(devicePlatform({ userAgent: UA.ipadAsMac, maxTouchPoints: 5 })).toBe('ios')
  })

  it('reconoce Android, también las tablets', () => {
    expect(devicePlatform({ userAgent: UA.chromeAndroid, maxTouchPoints: 5 })).toBe('android')
    expect(devicePlatform({ userAgent: UA.androidTablet, maxTouchPoints: 5 })).toBe('android')
  })

  it('los ordenadores son escritorio, aunque la pantalla sea táctil', () => {
    expect(devicePlatform({ userAgent: UA.chromeWindows })).toBe('desktop')
    expect(devicePlatform({ userAgent: UA.chromeWindows, maxTouchPoints: 10, uaDataMobile: false })).toBe('desktop')
    expect(devicePlatform({ userAgent: UA.chromeMac })).toBe('desktop')
  })

  it('se fía de userAgentData.mobile cuando el navegador lo da', () => {
    expect(devicePlatform({ userAgent: 'Mozilla/5.0 (X11; Linux x86_64)', uaDataMobile: true })).toBe('android')
  })
})
