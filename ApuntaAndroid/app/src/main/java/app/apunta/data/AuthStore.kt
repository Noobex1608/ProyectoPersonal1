package app.apunta.data

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import app.apunta.background.Pomodoro
import app.apunta.background.Push
import app.apunta.BuildConfig
import app.apunta.logic.tokenAal
import io.github.jan.supabase.auth.OtpType
import io.github.jan.supabase.auth.SignOutScope
import io.github.jan.supabase.auth.auth
import io.github.jan.supabase.auth.mfa.FactorType
import io.github.jan.supabase.auth.mfa.MfaFactor
import io.github.jan.supabase.auth.providers.builtin.Email
import io.github.jan.supabase.auth.status.SessionStatus
import io.github.jan.supabase.auth.user.UserMfaFactor
import io.github.jan.supabase.auth.user.UserSession
import io.github.jan.supabase.postgrest.from
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch
import app.apunta.ui.Toasts
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.encodeToJsonElement
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/** Dónde va el enlace de recuperación del correo. */
sealed interface Recovery {
    data object Checking : Recovery
    data object Ready : Recovery
    data object Done : Recovery
    data class Invalid(val message: String) : Recovery
}

object AuthStore {
    /** Hasta leer la sesión guardada no se sabe qué pantalla toca. */
    var loading by mutableStateOf(true)
        private set
    var session by mutableStateOf<UserSession?>(null)
        private set
    var profile by mutableStateOf<Profile?>(null)
        private set
    var recovery by mutableStateOf<Recovery?>(null)

    val userId get() = session?.user?.id

    /** Con verificación en dos pasos y solo la contraseña puesta: falta el código. */
    val mfaPending get() = session?.let { s ->
        s.user?.factors.orEmpty().any { it.isVerified } && tokenAal(s.accessToken) != "aal2"
    } ?: false

    private val opened = CompletableDeferred<Unit>()

    /** Con la app cerrada, lo que arranca el proceso (una alarma, el widget) llega antes que la sesión guardada. */
    suspend fun ready() = opened.await()

    val signedIn get() = userId != null && !mfaPending

    private lateinit var files: LocalStore

    fun start(store: LocalStore) {
        files = store
        appScope.launch {
            // La sesión guardada basta para entrar, aunque haya caducado y no haya red para renovarla
            session = runCatching { supabase.auth.sessionManager.loadSession() }.getOrNull()
            if (signedIn) openStores(userId!!)
            loading = false
            opened.complete(Unit)
            supabase.auth.sessionStatus.collect { status ->
                when (status) {
                    is SessionStatus.Authenticated -> use(status.session)
                    is SessionStatus.NotAuthenticated -> forget()
                    // Renovando, o sin red para renovar: se sigue dentro con lo guardado
                    else -> Unit
                }
            }
        }
    }

    private fun use(next: UserSession) {
        session = next
        if (!signedIn) return
        openStores(userId!!)
        appScope.launch { refresh() }
    }

    /** Sube lo pendiente y trae lo nuevo de toda la cuenta. */
    suspend fun refresh() = coroutineScope {
        launch { TodosStore.fetch() }
        launch { ExpensesStore.fetch() }
        launch { fetchProfile() }
        launch { Push.register() }
    }

    val hasUnsynced get() = pendingProfile.isNotEmpty() || TodosStore.unsyncedIds.isNotEmpty() || ExpensesStore.unsyncedIds.isNotEmpty()

    /** Lo último que se cargó en este teléfono, para verlo al instante y sin red. */
    private fun openStores(id: String) {
        TodosStore.open(id)
        ExpensesStore.open(id)
        TelegramLink.open(id)
        if (profile != null) return
        pendingProfile = files.read(pendingKey(id))?.let { runCatching { AppJson.parseToJsonElement(it).jsonObject }.getOrNull() } ?: NOTHING
        show(files.readList("profile-$id.json", Profile.serializer()).firstOrNull())
    }

    private fun forget() {
        userId?.let {
            files.delete("profile-$it.json")
            TelegramLink.clear(it)
            Push.forget()
        }
        Moodle.reset()
        StudyStore.reset()
        Pomodoro.clear()
        session = null
        profile = null
        serverProfile = null
        pendingProfile = NOTHING
        TodosStore.close()
        ExpensesStore.close()
    }

    private val NOTHING = JsonObject(emptyMap())
    private var serverProfile: Profile? = null

    /** Columnas del perfil cambiadas sin conexión: se ven ya y se suben al volver la red. */
    private var pendingProfile = NOTHING
    private var syncingProfile = false

    private fun pendingKey(id: String) = "outbox-profile-$id.json"

    private fun show(fresh: Profile?) {
        serverProfile = fresh
        profile = fresh?.let { AppJson.decodeFromJsonElement<Profile>(JsonObject(AppJson.encodeToJsonElement(it).jsonObject + pendingProfile)) }
    }

    private fun setPending(id: String, updates: Map<String, JsonElement>) {
        pendingProfile = JsonObject(updates)
        if (updates.isEmpty()) files.delete(pendingKey(id)) else files.write(pendingKey(id), pendingProfile.toString())
        show(serverProfile)
    }

    private suspend fun uploadProfile(id: String, updates: JsonObject) {
        requireSession()
        val fresh = supabase.from("profiles").update(updates) { select(); filter { eq("id", id) } }.decodeSingle<Profile>()
        if (userId == id) keep(id, fresh)
    }

    private fun keep(id: String, fresh: Profile?) {
        files.writeList("profile-$id.json", Profile.serializer(), listOfNotNull(fresh))
        show(fresh)
    }

    suspend fun updateProfile(updates: JsonObject): SaveResult {
        val id = userId ?: return SaveResult.Failed
        if (Connectivity.online && pendingProfile.isEmpty()) {
            try {
                uploadProfile(id, updates)
                return SaveResult.Saved
            } catch (e: Exception) {
                logError("No se pudo guardar el perfil", e)
                if (userId != id || !isRetryable(e)) return SaveResult.Failed
            }
        }
        setPending(id, pendingProfile + updates)
        appScope.launch { syncProfile() }
        return SaveResult.Queued
    }

    private suspend fun syncProfile() {
        val id = userId ?: return
        val sent = pendingProfile
        if (syncingProfile || !Connectivity.online || sent.isEmpty()) return
        syncingProfile = true
        try {
            uploadProfile(id, sent)
            if (userId != id) return
            // Lo que se cambió mientras se subía sigue pendiente
            setPending(id, pendingProfile.filter { (key, value) -> sent[key] != value })
            Toasts.success("Se subieron los cambios del perfil hechos sin conexión")
        } catch (e: Exception) {
            logError("No se pudo subir el perfil", e)
            if (userId != id) return
            if (isRetryable(e)) Connectivity.retryLater()
            else {
                setPending(id, emptyMap())
                Toasts.error("Un cambio del perfil hecho sin conexión no se pudo aplicar")
            }
        } finally {
            syncingProfile = false
        }
    }

    suspend fun fetchProfile() {
        syncProfile()
        val id = userId ?: return
        try {
            requireSession()
            val fresh = supabase.from("profiles").select { filter { eq("id", id) } }.decodeSingleOrNull<Profile>()
            if (userId != id) return
            keep(id, fresh)
        } catch (e: Exception) {
            logError("No se pudo cargar el perfil", e)
        }
    }

    suspend fun signIn(email: String, password: String) {
        supabase.auth.signInWith(Email) {
            this.email = email
            this.password = password
        }
        // Ya, sin esperar al aviso: la pantalla necesita saber si pide el código
        supabase.auth.currentSessionOrNull()?.let { session = it }
    }

    suspend fun signUp(email: String, password: String, fullName: String) {
        supabase.auth.signUpWith(Email) {
            this.email = email
            this.password = password
            data = buildJsonObject {
                put("full_name", fullName)
                // Nombre de pila para saludar en los correos de cuenta
                fullName.trim().split(Regex("\\s+")).first().takeIf { it.isNotEmpty() }?.let { put("first_name", it) }
            }
        }
    }

    suspend fun verifyMfa(code: String) {
        val factor = supabase.auth.mfa.retrieveFactorsForCurrentUser().firstOrNull { it.isVerified && it.factorType == "totp" }
            ?: error("Esta cuenta no tiene la verificación en dos pasos activada")
        val verified = supabase.auth.mfa.createChallengeAndVerify(factor.id, code)
        // La respuesta puede no traer los factores; con aal2 ya no hacen falta
        session = if (verified.user == null) verified.copy(user = session?.user) else verified
    }

    /** Como en la web, cierra también las demás sesiones de la cuenta. */
    suspend fun signOut() {
        supabase.auth.signOut(SignOutScope.GLOBAL)
        forget()
    }

    /** Borra la cuenta en el servidor y todo lo suyo en este teléfono, también lo que no se había subido. */
    suspend fun deleteAccount() {
        val id = userId ?: return
        callFunction("delete-account")
        forget()
        files.deleteAccount(id)
        supabase.auth.clearSession()
    }

    /** La verificación en dos pasos de la cuenta, si está activada. */
    suspend fun verifiedFactor(): UserMfaFactor? {
        requireSession()
        return supabase.auth.mfa.retrieveFactorsForCurrentUser().firstOrNull { it.isVerified && it.factorType == "totp" }
    }

    suspend fun enrollTotp(): MfaFactor<FactorType.TOTP.Response> {
        requireSession()
        // Un intento anterior a medias impediría empezar otro
        supabase.auth.mfa.retrieveFactorsForCurrentUser().filter { !it.isVerified && it.factorType == "totp" }.forEach { supabase.auth.mfa.unenroll(it.id) }
        return supabase.auth.mfa.enroll(FactorType.TOTP, "Apunta") { issuer = "Apunta" }
    }

    suspend fun confirmTotp(factorId: String, code: String) {
        supabase.auth.mfa.createChallengeAndVerify(factorId, code)
    }

    suspend fun unenroll(factorId: String, verified: Boolean) {
        requireSession()
        supabase.auth.mfa.unenroll(factorId)
        // La sesión sigue marcada con los dos pasos hasta renovarla
        if (verified) supabase.auth.refreshCurrentSession()
    }

    suspend fun requestPasswordReset(email: String) =
        supabase.auth.resetPasswordForEmail(email, redirectUrl = "${BuildConfig.WEB_URL}/reset-password")

    /** El enlace del correo: /reset-password?token_hash=… */
    fun openRecovery(tokenHash: String?) {
        recovery = Recovery.Checking
        appScope.launch {
            recovery = try {
                requireNotNull(tokenHash) { "invalid link" }
                supabase.auth.verifyEmailOtp(OtpType.Email.RECOVERY, tokenHash = tokenHash)
                supabase.auth.currentSessionOrNull()?.let { session = it }
                Recovery.Ready
            } catch (e: Exception) {
                logError("Enlace de recuperación", e)
                Recovery.Invalid(authErrorMessage(e, "El enlace caducó o ya se usó. Pide uno nuevo."))
            }
        }
    }

    suspend fun updatePassword(password: String) {
        supabase.auth.updateUser { this.password = password }
        recovery = Recovery.Done
    }
}
