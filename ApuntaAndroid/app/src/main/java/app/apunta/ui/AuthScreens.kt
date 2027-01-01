package app.apunta.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.autofill.ContentType
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentType
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.Hyphens
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import app.apunta.R
import app.apunta.data.AuthStore
import app.apunta.data.Recovery
import app.apunta.data.authErrorMessage
import app.apunta.data.logError
import app.apunta.logic.ExampleTone
import app.apunta.logic.capitalized
import app.apunta.logic.cleanTotpCode
import app.apunta.logic.exampleDays
import app.apunta.logic.text
import java.time.ZonedDateTime
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch

enum class AuthScreen { Login, Signup, Forgot }

@Composable
fun AuthScreens() {
    var screen by rememberSaveable { mutableStateOf(AuthScreen.Login) }
    BackHandler(screen != AuthScreen.Login) { screen = AuthScreen.Login }
    when {
        AuthStore.recovery != null -> ResetPassword { screen = it }
        AuthStore.mfaPending -> SecondFactor()
        screen == AuthScreen.Signup -> Signup { screen = it }
        screen == AuthScreen.Forgot -> ForgotPassword { screen = it }
        else -> Login { screen = it }
    }
}

/** Marco de las pantallas de acceso: hoy arriba, el formulario en medio y la semana de ejemplo debajo. */
@Composable
private fun AuthLayout(title: String, lead: String? = null, footer: (@Composable () -> Unit)?, content: @Composable ColumnScope.() -> Unit) {
    val now = remember { ZonedDateTime.now() }
    Column(Modifier.fillMaxSize().background(colors.gray50).verticalScroll(rememberScrollState()).imePadding(), horizontalAlignment = Alignment.CenterHorizontally) {
        Column(Modifier.widthIn(max = 30.rem).fillMaxWidth().statusBarsPadding().padding(1.25.rem)) {
            Row(Modifier, Arrangement.spacedBy(0.5.rem), Alignment.CenterVertically) {
                Image(painterResource(R.drawable.brand_mark), null, Modifier.size(1.875.rem))
                Text("Apunta", fontSize = 1.25.remSp, fontWeight = FontWeight.Bold)
            }
            Text(now.text("EEEE").capitalized(), Modifier.padding(top = 1.75.rem), color = colors.accentInk, fontWeight = FontWeight.SemiBold)
            Text(
                now.text("d 'de' MMMM"), Modifier.padding(top = 0.25.rem),
                fontSize = 2.25.remSp, fontWeight = FontWeight.Bold, lineHeight = 1.em, letterSpacing = (-0.025).em,
            )
        }

        HorizontalDivider(color = colors.line)
        Box(Modifier.fillMaxWidth().background(colors.surface), Alignment.TopCenter) {
            Column(Modifier.widthIn(max = 32.5.rem).padding(start = 1.25.rem, end = 1.25.rem, top = 1.75.rem, bottom = 2.rem)) {
                Text(title, Modifier.semantics { heading() }, fontSize = 1.5.remSp, fontWeight = FontWeight.SemiBold, lineHeight = 1.2.em, letterSpacing = (-0.015).em)
                lead?.let { Text(it, Modifier.padding(top = 0.5.rem), color = colors.gray500) }
                Column(Modifier.padding(top = 2.rem), content = content)
                if (footer != null) Row(
                    Modifier.fillMaxWidth().padding(top = 1.25.rem), Arrangement.Center, Alignment.CenterVertically,
                ) { footer() }
            }
        }
        HorizontalDivider(color = colors.line)

        Column(Modifier.widthIn(max = 30.rem).fillMaxWidth().navigationBarsPadding().padding(start = 1.25.rem, end = 1.25.rem, top = 1.5.rem, bottom = 2.rem)) {
            Row(Modifier.height(IntrinsicSize.Max), Arrangement.spacedBy(0.5.rem)) {
                for (day in remember { exampleDays(now.toLocalDate()) }) {
                    val shape = RoundedCornerShape(12.dp)
                    Column(
                        Modifier.weight(1f).fillMaxHeight().background(if (day.isToday) colors.accentWash else colors.surface, shape)
                            .border(1.dp, if (day.isToday) colors.accentTint else colors.line, shape).padding(0.625.rem),
                        Arrangement.spacedBy(0.375.rem),
                    ) {
                        Text(day.name.uppercase(), fontSize = 0.75.remSp, fontWeight = FontWeight.SemiBold, letterSpacing = 0.04.em, color = if (day.isToday) colors.accentInk else colors.gray500)
                        Text("${day.number}", fontSize = 1.5.remSp, fontWeight = FontWeight.Bold, lineHeight = 1.1.em, color = if (day.isToday) colors.accentInk else colors.gray900)
                        day.task?.let { task ->
                            Column(
                                Modifier.padding(top = 0.25.rem).fillMaxWidth().background(colors.surface, RoundedCornerShape(8.dp))
                                    .border(1.dp, colors.line, RoundedCornerShape(8.dp)).padding(0.5.rem, 0.4375.rem),
                                Arrangement.spacedBy(0.375.rem),
                            ) {
                                Text(task, fontSize = 0.875.remSp, lineHeight = 1.3.em, color = colors.gray800, style = LocalTextStyle.current.copy(hyphens = Hyphens.Auto))
                                day.chip?.let { (label, tone) ->
                                    Chip(label, if (tone == ExampleTone.Urgent) colors.errorWash else colors.amberWash, if (tone == ExampleTone.Urgent) colors.errorInk else colors.amberInk, 99.dp)
                                }
                            }
                        }
                    }
                }
            }
            Text(
                buildAnnotatedString {
                    withStyle(SpanStyle(color = colors.accentInk, fontWeight = FontWeight.SemiBold)) { append("Ejemplo.") }
                    append(" Así se ve una semana con tus entregas en Apunta.")
                },
                Modifier.padding(top = 1.rem), fontSize = 0.875.remSp, color = colors.gray500)
        }
    }
}

@Composable
private fun Field(
    label: String,
    value: String,
    onChange: (String) -> Unit,
    type: ContentType,
    enabled: Boolean,
    placeholder: String = "",
    keyboard: KeyboardType = KeyboardType.Text,
    hint: String? = null,
    labelLink: (@Composable () -> Unit)? = null,
    modifier: Modifier = Modifier,
    onDone: (() -> Unit)? = null,
) {
    Column(Modifier.padding(bottom = 1.25.rem)) {
        Row(Modifier.fillMaxWidth().padding(bottom = if (labelLink == null) 0.5.rem else 0.dp), Arrangement.SpaceBetween, Alignment.CenterVertically) {
            Text(label, fontSize = 0.875.remSp, fontWeight = FontWeight.Medium, color = colors.gray700)
            labelLink?.invoke()
        }
        AppTextField(
            value, onChange, label, modifier.fillMaxWidth().semantics { contentType = type }, placeholder, enabled,
            keyboard = KeyboardOptions(
                keyboardType = keyboard,
                imeAction = if (onDone == null) ImeAction.Next else ImeAction.Done,
            ),
            actions = KeyboardActions(onDone = { onDone?.invoke() }),
            transformation = if (keyboard == KeyboardType.Password) PasswordVisualTransformation() else VisualTransformation.None,
        )
        hint?.let { Text(it, Modifier.padding(top = 0.375.rem), fontSize = 0.875.remSp, color = colors.gray500) }
    }
}

@Composable
private fun Notice(text: String, ok: Boolean = false) {
    val shape = RoundedCornerShape(8.dp)
    Text(
        text,
        Modifier.padding(bottom = 1.rem).fillMaxWidth().background(if (ok) colors.successWash else colors.errorWash, shape)
            .border(1.dp, if (ok) colors.successTint else colors.errorTint, shape).padding(0.875.rem)
            .semantics { liveRegion = LiveRegionMode.Assertive },
        color = if (ok) colors.successInk else colors.errorInk, fontSize = if (ok) 1.remSp else 0.875.remSp,
    )
}

@Composable
private fun Submit(text: String, enabled: Boolean, onClick: () -> Unit) = AppButton(
    text, ButtonKind.Primary, Modifier.fillMaxWidth().padding(top = 0.5.rem), enabled = enabled,
    fontSize = 1.remSp, padding = PaddingValues(0.875.rem), onClick = onClick,
)

@Composable
private fun Lead(text: String) = Text(text, Modifier.padding(bottom = 1.5.rem), color = colors.gray600)

/** Lo que en la web comprueba el navegador antes de enviar. */
private fun emailProblem(email: String) =
    if (Regex("""\S+@\S+""").matches(email.trim())) null else "Escribe un correo válido, como tu@email.com."

private fun passwordProblem(password: String) =
    if (password.length >= 6) null else "La contraseña necesita al menos 6 caracteres."

/** Un envío: mientras dura no se puede repetir, y si falla se dice por qué. */
class Sending(private val scope: CoroutineScope) {
    var busy by mutableStateOf(false)
    var error by mutableStateOf<String?>(null)

    fun send(problem: String?, fallback: String, block: suspend () -> Unit) {
        if (busy) return
        error = problem
        if (problem != null) return
        busy = true
        scope.launch {
            try {
                block()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                logError("Acceso", e)
                error = authErrorMessage(e, fallback)
            } finally {
                busy = false
            }
        }
    }
}

@Composable
fun rememberSending() = rememberCoroutineScope().let { remember { Sending(it) } }

@Composable
private fun Login(go: (AuthScreen) -> Unit) {
    var email by rememberSaveable { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    val sending = rememberSending()
    val passwordFocus = remember { FocusRequester() }
    val submit = {
        sending.send(emailProblem(email) ?: if (password.isEmpty()) "Escribe tu contraseña." else null, "No se pudo iniciar sesión.") {
            AuthStore.signIn(email.trim(), password)
            if (!AuthStore.mfaPending) Toasts.success("¡Bienvenido!")
        }
    }
    AuthLayout("Entra en Apunta", "Sigue donde lo dejaste.", {
        Text("¿Aún no tienes cuenta? ", color = colors.gray500)
        LinkText("Crea una") { go(AuthScreen.Signup) }
    }) {
        // Del correo a la contraseña, sin parar en el enlace de en medio
        Field("Correo electrónico", email, { email = it }, ContentType.EmailAddress, !sending.busy, "tu@email.com", KeyboardType.Email, modifier = Modifier.focusProperties { next = passwordFocus })
        Field(
            "Contraseña", password, { password = it }, ContentType.Password, !sending.busy, keyboard = KeyboardType.Password,
            labelLink = { LinkText("¿Olvidaste tu contraseña?", weight = FontWeight.Medium, fontSize = 0.875.remSp) { go(AuthScreen.Forgot) } },
            modifier = Modifier.focusRequester(passwordFocus),
            onDone = submit,
        )
        sending.error?.let { Notice(it) }
        Submit(if (sending.busy) "Entrando…" else "Iniciar sesión", !sending.busy, submit)
    }
}

@Composable
private fun SecondFactor() {
    val sending = rememberSending()
    AuthLayout("Verificación en dos pasos", footer = {
        LinkText("Entrar con otra cuenta") { sending.send(null, "No se pudo cerrar la sesión.") { AuthStore.signOut() } }
    }) {
        MfaForm { Toasts.success("¡Bienvenido!") }
    }
}

@Composable
private fun MfaForm(onVerified: () -> Unit) {
    var code by remember { mutableStateOf("") }
    val sending = rememberSending()
    val focus = remember { FocusRequester() }
    LaunchedEffect(Unit) { focus.requestFocus() }
    val submit = {
        sending.send(if (code.length == 6) null else "El código tiene 6 cifras.", "El código no es válido. Comprueba que es el actual e inténtalo de nuevo.") {
            val typed = code
            code = ""
            AuthStore.verifyMfa(typed)
            onVerified()
        }
    }
    Lead("Abre tu app autenticadora y escribe el código de 6 cifras de Apunta.")
    Field("Código de verificación", code, { code = cleanTotpCode(it) }, ContentType.SmsOtpCode, !sending.busy, "123456", KeyboardType.Number, modifier = Modifier.focusRequester(focus), onDone = submit)
    sending.error?.let { Notice(it) }
    Submit(if (sending.busy) "Comprobando…" else "Verificar", !sending.busy && code.length == 6, submit)
}

@Composable
private fun Signup(go: (AuthScreen) -> Unit) {
    var name by rememberSaveable { mutableStateOf("") }
    var email by rememberSaveable { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var repeat by remember { mutableStateOf("") }
    val sending = rememberSending()
    val submit = {
        sending.send(
            emailProblem(email) ?: passwordProblem(password) ?: if (password != repeat) "Las contraseñas no coinciden" else null,
            "No se pudo crear la cuenta.",
        ) {
            AuthStore.signUp(email.trim(), password, name)
            Toasts.success("¡Cuenta creada exitosamente! Por favor verifica tu correo.")
            go(AuthScreen.Login)
        }
    }
    AuthLayout("Crea tu cuenta", "Tus entregas, sus avisos y tu estudio en un solo sitio.", {
        Text("¿Ya tienes cuenta? ", color = colors.gray500)
        LinkText("Entra") { go(AuthScreen.Login) }
    }) {
        Field("Nombre", name, { name = it }, ContentType.PersonFullName, !sending.busy, "Cómo quieres que te saludemos")
        Field("Correo electrónico", email, { email = it }, ContentType.EmailAddress, !sending.busy, "tu@email.com", KeyboardType.Email)
        Field("Contraseña", password, { password = it }, ContentType.NewPassword, !sending.busy, keyboard = KeyboardType.Password, hint = "Al menos 6 caracteres.")
        Field("Repite la contraseña", repeat, { repeat = it }, ContentType.NewPassword, !sending.busy, keyboard = KeyboardType.Password, onDone = submit)
        sending.error?.let { Notice(it) }
        Submit(if (sending.busy) "Creando cuenta…" else "Crear cuenta", !sending.busy, submit)
    }
}

@Composable
private fun ForgotPassword(go: (AuthScreen) -> Unit) {
    var email by rememberSaveable { mutableStateOf("") }
    var sentTo by rememberSaveable { mutableStateOf<String?>(null) }
    val sending = rememberSending()
    val submit = {
        sending.send(emailProblem(email), "No se pudo enviar el correo. Inténtalo de nuevo.") {
            AuthStore.requestPasswordReset(email.trim())
            sentTo = email.trim()
        }
    }
    AuthLayout("Recupera tu cuenta", footer = { LinkText("Volver a iniciar sesión") { go(AuthScreen.Login) } }) {
        // El mismo aviso exista o no la cuenta: no se revela quién está registrado
        sentTo?.let {
            Notice("Si hay una cuenta con $it, te llegará un correo con un enlace para crear una contraseña nueva. Revisa también la carpeta de spam.", ok = true)
            return@AuthLayout
        }
        Lead("Escribe el correo con el que te registraste y te mandamos un enlace para crear una contraseña nueva.")
        Field("Correo electrónico", email, { email = it }, ContentType.EmailAddress, !sending.busy, "tu@email.com", KeyboardType.Email, onDone = submit)
        sending.error?.let { Notice(it) }
        Submit(if (sending.busy) "Enviando…" else "Enviar enlace", !sending.busy, submit)
    }
}

@Composable
private fun ResetPassword(go: (AuthScreen) -> Unit) {
    val leave = { to: AuthScreen -> AuthStore.recovery = null; go(to) }
    val state = AuthStore.recovery
    BackHandler { leave(AuthScreen.Login) }
    AuthLayout("Contraseña nueva", footer = if (state == Recovery.Done) null else ({ LinkText("Volver a iniciar sesión") { leave(AuthScreen.Login) } })) {
        when {
            state is Recovery.Invalid -> {
                Notice(state.message)
                Submit("Pedir un enlace nuevo", true) { leave(AuthScreen.Forgot) }
            }
            state == Recovery.Done -> {
                Notice("Listo: ya puedes entrar con tu contraseña nueva.", ok = true)
                Submit("Ir a Apunta", true) { leave(AuthScreen.Login) }
            }
            state == Recovery.Checking -> Lead("Comprobando el enlace…")
            // Con verificación en dos pasos, el código antes de cambiar la contraseña
            AuthStore.mfaPending -> MfaForm {}
            else -> NewPasswordForm()
        }
    }
}

@Composable
private fun NewPasswordForm() {
    var password by remember { mutableStateOf("") }
    var repeat by remember { mutableStateOf("") }
    val sending = rememberSending()
    val submit = {
        sending.send(
            passwordProblem(password) ?: if (password != repeat) "Las dos contraseñas no coinciden." else null,
            "No se pudo guardar la contraseña. Inténtalo de nuevo.",
        ) { AuthStore.updatePassword(password) }
    }
    Lead("Elige una contraseña nueva para ${AuthStore.session?.user?.email ?: "tu cuenta"}.")
    Field("Contraseña nueva", password, { password = it }, ContentType.NewPassword, !sending.busy, keyboard = KeyboardType.Password, hint = "Al menos 6 caracteres.")
    Field("Repítela", repeat, { repeat = it }, ContentType.NewPassword, !sending.busy, keyboard = KeyboardType.Password, onDone = submit)
    sending.error?.let { Notice(it) }
    Submit(if (sending.busy) "Guardando…" else "Guardar contraseña", !sending.busy, submit)
}
