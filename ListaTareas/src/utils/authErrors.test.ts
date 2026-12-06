import { describe, expect, it } from 'vitest'
import { authErrorMessage } from './authErrors'

const err = (message: string, status?: number) => Object.assign(new Error(message), { status })

describe('authErrorMessage', () => {
  it.each([
    [err('For security purposes, you can only request this after 42 seconds.', 429), 'Espera 42 segundos antes de pedir otro correo.'],
    [err('Email rate limit exceeded', 429), 'Has pedido demasiados correos seguidos. Espera unos minutos.'],
    [err('New password should be different from the old password.'), 'La contraseña nueva tiene que ser distinta de la anterior.'],
    [err('Password should be at least 6 characters.'), 'La contraseña es demasiado corta o fácil de adivinar. Usa al menos 6 caracteres.'],
    [err('Token has expired or is invalid'), 'El enlace caducó o ya se usó. Pide uno nuevo.'],
    [err('Email link is invalid or has expired'), 'El enlace caducó o ya se usó. Pide uno nuevo.'],
    [err('Invalid login credentials', 400), 'Correo o contraseña incorrectos.'],
    [err('Invalid TOTP code entered', 422), 'El código no es válido. Comprueba que es el actual e inténtalo de nuevo.'],
    [err('MFA challenge has expired, verify against another challenge', 422), 'El código caducó. Escribe el que muestra ahora la app.'],
    [new TypeError('Failed to fetch'), 'Sin conexión. Revisa tu internet e inténtalo de nuevo.']
  ])('%s', (error, expected) => {
    expect(authErrorMessage(error)).toBe(expected)
  })

  it('lo desconocido usa el texto por defecto', () => {
    expect(authErrorMessage(err('Database error'), 'No se pudo.')).toBe('No se pudo.')
  })
})
