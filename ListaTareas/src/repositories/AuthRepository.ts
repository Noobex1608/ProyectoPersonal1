import { supabase } from '@/lib/supabase'
import type { User, Session } from '@supabase/supabase-js'
import type { Profile } from '@/interfaces'

/**
 * AuthRepository - Maneja todas las operaciones de autenticación
 */
export class AuthRepository {
  /**
   * Obtiene la sesión actual
   * @returns Sesión actual o null
   */
  async getSession(): Promise<Session | null> {
    const { data: { session }, error } = await supabase.auth.getSession()
    if (error) throw error
    return session
  }

  /**
   * Obtiene el usuario actual
   * @returns Usuario actual o null
   */
  async getCurrentUser(): Promise<User | null> {
    const session = await this.getSession()
    return session?.user ?? null
  }

  /**
   * Registra un nuevo usuario
   * @param email - Email del usuario
   * @param password - Contraseña
   * @param fullName - Nombre completo (opcional)
   * @returns Usuario creado
   */
  async signUp(email: string, password: string, fullName?: string) {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: fullName,
          // Nombre de pila para saludar en los correos de cuenta
          first_name: fullName?.trim().split(/\s+/)[0] || undefined
        }
      }
    })

    if (error) throw error
    return data
  }

  /**
   * Inicia sesión
   * @param email - Email del usuario
   * @param password - Contraseña
   * @returns Datos de autenticación
   */
  async signIn(email: string, password: string) {
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password
    })

    if (error) throw error
    return data
  }

  /**
   * Manda el correo para crear una contraseña nueva. El enlace del correo lleva a
   * /reset-password (plantilla supabase/templates/recuperar-contrasena.html).
   */
  async requestPasswordReset(email: string): Promise<void> {
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`
    })
    if (error) throw error
  }

  /**
   * Abre la sesión de recuperación con el token del enlace del correo. Funciona
   * aunque el correo se abra en otro dispositivo (a diferencia del flujo PKCE).
   */
  async verifyRecovery(tokenHash: string): Promise<void> {
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: 'recovery' })
    if (error) throw error
  }

  /** Cambia la contraseña del usuario con sesión (la de recuperación incluida). */
  async updatePassword(password: string): Promise<void> {
    const { error } = await supabase.auth.updateUser({ password })
    if (error) throw error
  }

  /**
   * Borra la cuenta y todos sus datos en el servidor (función delete-account).
   * No se puede deshacer.
   */
  async deleteAccount(): Promise<void> {
    const { data, error } = await supabase.functions.invoke('delete-account', { method: 'POST' })
    if (error) throw error
    if (!data?.ok) throw new Error(data?.error ?? 'No se pudo eliminar la cuenta')
  }

  // ── Verificación en dos pasos (TOTP con app autenticadora) ──────────────────

  /** El factor TOTP verificado de la cuenta, si lo hay. */
  async verifiedTotpFactor(): Promise<{ id: string; created_at: string } | null> {
    const { data, error } = await supabase.auth.mfa.listFactors()
    if (error) throw error
    return data.totp.find(f => f.status === 'verified') ?? null
  }

  /**
   * Empieza a activar la verificación: devuelve el QR y la clave para la app
   * autenticadora. Antes quita un intento anterior sin terminar.
   */
  async enrollTotp(): Promise<{ factorId: string; qrCode: string; secret: string }> {
    const { data: factors, error: listError } = await supabase.auth.mfa.listFactors()
    if (listError) throw listError
    for (const factor of factors.all.filter(f => f.factor_type === 'totp' && f.status !== 'verified')) {
      await supabase.auth.mfa.unenroll({ factorId: factor.id })
    }
    const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Apunta', issuer: 'Apunta' })
    if (error) throw error
    return { factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret }
  }

  /** Comprueba un código de 6 cifras del factor (al activarlo o al entrar). */
  async verifyTotp(factorId: string, code: string): Promise<void> {
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code })
    if (error) throw error
  }

  /** Quita la verificación en dos pasos (necesita una sesión que ya pasó el segundo paso). */
  async unenrollTotp(factorId: string): Promise<void> {
    const { error } = await supabase.auth.mfa.unenroll({ factorId })
    if (error) throw error
    // La sesión sigue marcada como aal2 hasta renovarla: se renueva ya
    await supabase.auth.refreshSession()
  }

  /** Cierra la sesión solo en este dispositivo (p. ej. si el usuario ya no existe). */
  async signOutLocal(): Promise<void> {
    await supabase.auth.signOut({ scope: 'local' })
  }

  /**
   * Cierra sesión
   */
  async signOut(): Promise<void> {
    const { error } = await supabase.auth.signOut()
    if (error) throw error
  }

  /**
   * Obtiene el perfil de un usuario
   * @param userId - ID del usuario
   * @returns Perfil del usuario o null
   */
  async getProfile(userId: string): Promise<Profile | null> {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .single()

    if (error) throw error
    return data
  }

  /**
   * Actualiza el perfil de un usuario
   * @param userId - ID del usuario
   * @param updates - Datos a actualizar
   * @returns Perfil actualizado
   */
  async updateProfile(userId: string, updates: Partial<Profile>): Promise<Profile> {
    const { data, error } = await supabase
      .from('profiles')
      .update(updates)
      .eq('id', userId)
      .select()
      .single()

    if (error) throw error
    return data
  }

  /**
   * Escucha cambios en el estado de autenticación
   * @param callback - Función a ejecutar cuando cambie el estado
   */
  onAuthStateChange(callback: (event: string, session: Session | null) => void) {
    return supabase.auth.onAuthStateChange(callback)
  }
}
