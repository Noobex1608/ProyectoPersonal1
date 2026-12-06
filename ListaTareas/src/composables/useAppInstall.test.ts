import { describe, expect, it } from 'vitest'
import { installBrowser } from './useAppInstall'

const UA = {
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  ipad: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  samsung: 'Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/27.0 Chrome/125.0.0.0 Mobile Safari/537.36',
  chromeAndroid: 'Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  firefoxAndroid: 'Mozilla/5.0 (Android 14; Mobile; rv:133.0) Gecko/133.0 Firefox/133.0',
  safariMac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  oldSafariMac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Safari/605.1.15',
  chromeMac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  firefoxWindows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0'
}

describe('installBrowser', () => {
  it.each([
    ['iphone', 0, 'ios'],
    ['ipad', 5, 'ios'],
    ['samsung', 5, 'samsung'],
    ['chromeAndroid', 5, 'android'],
    ['firefoxAndroid', 5, 'firefox-android'],
    ['safariMac', 0, 'safari-mac'],
    ['oldSafariMac', 0, null],
    ['chromeMac', 0, null],
    ['firefoxWindows', 0, null]
  ] as const)('%s → %s', (name, touch, expected) => {
    expect(installBrowser(UA[name], touch)).toBe(expected)
  })

  it('Brave en Android se distingue de Chrome por navigator.brave', () => {
    expect(installBrowser(UA.chromeAndroid, 5, true)).toBe('brave-android')
    // En escritorio Brave instala como Chrome: no se trata aparte
    expect(installBrowser(UA.chromeMac, 0, true)).toBeNull()
  })
})
