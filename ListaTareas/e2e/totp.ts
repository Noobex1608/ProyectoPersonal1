import { createHmac } from 'node:crypto'

/**
 * Códigos TOTP (RFC 6238, SHA-1, 6 cifras, 30 s) como los de una app
 * autenticadora, para las pruebas de la verificación en dos pasos.
 */

function base32ToBytes(secret: string): Buffer {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  let bits = ''
  for (const char of secret.replace(/[\s=]/g, '').toUpperCase()) {
    const value = alphabet.indexOf(char)
    if (value < 0) throw new Error(`Carácter base32 no válido: ${char}`)
    bits += value.toString(2).padStart(5, '0')
  }
  const bytes = bits.match(/.{8}/g) ?? []
  return Buffer.from(bytes.map(b => parseInt(b, 2)))
}

/** El código de la ventana actual, o de la siguiente con `step = 1`. */
export function totp(secret: string, step = 0, now = Date.now()): string {
  const counter = Math.floor(now / 1000 / 30) + step
  const buffer = Buffer.alloc(8)
  buffer.writeBigUInt64BE(BigInt(counter))
  const hmac = createHmac('sha1', base32ToBytes(secret)).update(buffer).digest()
  const offset = hmac[hmac.length - 1]! & 0x0f
  const code = (hmac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000
  return String(code).padStart(6, '0')
}
