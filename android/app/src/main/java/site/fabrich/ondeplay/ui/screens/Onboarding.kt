package site.fabrich.ondeplay.ui.screens

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.fadeIn
import androidx.compose.animation.expandVertically
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ContentPaste
import androidx.compose.material.icons.rounded.OpenInNew
import androidx.compose.material3.Icon
import site.fabrich.ondeplay.ui.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.zIndex
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import site.fabrich.ondeplay.BuildConfig
import site.fabrich.ondeplay.R
import site.fabrich.ondeplay.state.AppViewModel
import site.fabrich.ondeplay.ui.components.Panel
import site.fabrich.ondeplay.ui.components.PrimaryButton
import site.fabrich.ondeplay.ui.components.SecondaryButton
import site.fabrich.ondeplay.ui.components.pressable
import site.fabrich.ondeplay.ui.theme.C
import site.fabrich.ondeplay.ui.theme.Mono
import site.fabrich.ondeplay.ui.theme.Shapes
import site.fabrich.ondeplay.ui.theme.T
import androidx.compose.ui.unit.sp

@Composable
fun OnboardingScreen(vm: AppViewModel) {
    var token by remember { mutableStateOf("") }
    var error by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    var focused by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    val clipboard = LocalClipboardManager.current
    val uri = LocalUriHandler.current
    val keyboard = LocalSoftwareKeyboardController.current
    val focus = LocalFocusManager.current

    // Entrée du logo : ressort + fondu ; secousse horizontale du champ quand le jeton est refusé
    val logo = remember { Animatable(0f) }
    val shake = remember { Animatable(0f) }
    LaunchedEffect(Unit) { logo.animateTo(1f, spring(dampingRatio = 0.6f, stiffness = Spring.StiffnessLow)) }

    fun connect() {
        if (busy) return
        val clean = token.trim()
        if (clean.isBlank()) return
        keyboard?.hide()
        focus.clearFocus()
        busy = true
        error = null
        scope.launch {
            val failure = vm.signIn(clean)
            busy = false
            if (failure != null) {
                error = failure
                shake.snapTo(0f)
                for (target in listOf(-12f, 10f, -7f, 4f, 0f)) shake.animateTo(target, tween(55))
            }
        }
    }

    fun pasteAndConnect() {
        val pasted = clipboard.getText()?.text?.trim()?.filterNot(Char::isWhitespace) ?: return
        if (pasted.isEmpty()) return
        token = pasted
        error = null
        if (pasted.startsWith("dpl_")) connect()
    }

    val line by animateColorAsState(if (error != null) C.danger else if (focused) C.primary else C.borderStrong, tween(150), label = "line")

    Box(Modifier.fillMaxSize().background(C.bg)) {
        // Halo derrière le logo
        Box(
            Modifier.fillMaxWidth().height(420.dp).background(
                Brush.radialGradient(listOf(C.primary.copy(alpha = 0.22f), C.cyan.copy(alpha = 0.08f), Color.Transparent), center = Offset(540f, 330f), radius = 760f),
            ),
        )
        site.fabrich.ondeplay.ui.components.QuickPrefs(Modifier.align(Alignment.TopEnd).zIndex(1f).statusBarsPadding().padding(top = 8.dp, end = 16.dp))
        Column(
            Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().imePadding().verticalScroll(rememberScrollState()).padding(horizontal = 24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Spacer(Modifier.height(56.dp))
            Image(
                painterResource(R.drawable.ic_logo), null,
                Modifier.size(width = 76.dp, height = 80.dp).scale(0.6f + 0.4f * logo.value).alpha(logo.value.coerceIn(0f, 1f)),
            )
            Spacer(Modifier.height(22.dp))
            Text("Deplay", style = T.display.copy(fontSize = 38.sp), color = C.text)
            Spacer(Modifier.height(8.dp))
            Text("Your sites and services,\nright in your pocket.", style = T.body, color = C.muted, textAlign = TextAlign.Center)
            Spacer(Modifier.height(40.dp))

            Panel(Modifier.fillMaxWidth()) {
                Column(Modifier.padding(18.dp)) {
                    Text("Connect with an API token", style = T.heading, color = C.text)
                    Text("Paste a token created in Settings → CLI tokens.", style = T.small, color = C.muted, modifier = Modifier.padding(top = 2.dp))
                    Spacer(Modifier.height(16.dp))

                    BasicTextField(
                        value = token,
                        onValueChange = { token = it.filterNot(Char::isWhitespace); error = null },
                        singleLine = true,
                        textStyle = T.mono.copy(color = C.text, fontFamily = Mono),
                        cursorBrush = SolidColor(C.primary),
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password, autoCorrectEnabled = false, imeAction = ImeAction.Go),
                        keyboardActions = KeyboardActions(onGo = { connect() }),
                        modifier = Modifier.fillMaxWidth().graphicsLayer { translationX = shake.value.dp.toPx() }.onFocusChanged { focused = it.isFocused },
                        decorationBox = { inner ->
                            Row(
                                Modifier.fillMaxWidth().height(52.dp).clip(Shapes.tile).background(C.bg, Shapes.tile).border(1.dp, line, Shapes.tile).padding(start = 14.dp, end = 6.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Box(Modifier.weight(1f)) {
                                    if (token.isEmpty()) Text("dpl_xxxxxxxxxxxxxxxx", style = T.mono, color = C.subtle)
                                    inner()
                                }
                                Row(
                                    Modifier.clip(Shapes.pill).background(C.surfaceHi).pressable(haptic = true) { pasteAndConnect() }.padding(horizontal = 12.dp, vertical = 8.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Icon(Icons.Rounded.ContentPaste, null, Modifier.size(16.dp), tint = C.muted)
                                    Spacer(Modifier.width(6.dp))
                                    Text("Paste", style = T.label, color = C.muted)
                                }
                            }
                        },
                    )

                    AnimatedVisibility(error != null, enter = fadeIn() + expandVertically()) {
                        Text(error ?: "", style = T.small, color = C.danger, modifier = Modifier.padding(top = 10.dp, start = 2.dp))
                    }

                    Spacer(Modifier.height(16.dp))
                    PrimaryButton("Connect", ::connect, Modifier.fillMaxWidth(), loading = busy, enabled = token.length > 8)
                }
            }

            Spacer(Modifier.height(24.dp))
            Column(Modifier.fillMaxWidth().padding(horizontal = 4.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                Text("NO TOKEN YET? WATCH HOW", style = T.caption, color = C.subtle)
                LoginSteps()
                Step(1, "Open Deplay in your browser and sign in.")
                Step(2, "Go to Settings → CLI tokens and create one named after this phone.")
                Step(3, "Copy it (it is shown once), come back here and tap Paste.")
            }
            Spacer(Modifier.height(20.dp))
            SecondaryButton("Open Settings in browser", { uri.openUri("${BuildConfig.BASE_URL}/settings") }, Modifier.fillMaxWidth(), icon = Icons.Rounded.OpenInNew)
            Spacer(Modifier.height(20.dp))
            Text(
                "The token is stored encrypted on this device. Revoke it any time from Settings.",
                style = T.small, color = C.subtle, textAlign = TextAlign.Center, modifier = Modifier.padding(horizontal = 12.dp),
            )
            Spacer(Modifier.height(32.dp))
        }
    }
}

@Composable
private fun Step(number: Int, text: String) {
    Row(verticalAlignment = Alignment.Top) {
        Box(Modifier.size(24.dp).border(1.dp, C.borderStrong, CircleShape), contentAlignment = Alignment.Center) {
            Text(number.toString(), style = T.monoSmall, color = C.muted)
        }
        Spacer(Modifier.width(12.dp))
        Text(text, style = T.small.copy(lineHeight = 21.sp), color = C.muted, modifier = Modifier.padding(top = 1.dp))
    }
}

/** Démonstration animée des étapes pour obtenir un jeton (res/raw/login_steps.gif). Avant Android 9, seule la première image est montrée. */
@Composable
private fun LoginSteps() {
    Box(Modifier.fillMaxWidth().aspectRatio(640f / 480f).clip(Shapes.card).border(1.dp, C.border, Shapes.card).background(C.bg)) {
        androidx.compose.ui.viewinterop.AndroidView(
            modifier = Modifier.fillMaxSize(),
            factory = { ctx ->
                android.widget.ImageView(ctx).apply {
                    scaleType = android.widget.ImageView.ScaleType.FIT_CENTER
                    contentDescription = "Step by step: sign in on the web, open Settings then CLI tokens, create and copy a token, paste it here and tap Connect."
                    if (android.os.Build.VERSION.SDK_INT >= 28) {
                        val drawable = android.graphics.ImageDecoder.decodeDrawable(android.graphics.ImageDecoder.createSource(ctx.resources, R.raw.login_steps))
                        setImageDrawable(drawable)
                        if (drawable is android.graphics.drawable.AnimatedImageDrawable) {
                            drawable.repeatCount = android.graphics.drawable.AnimatedImageDrawable.REPEAT_INFINITE
                            drawable.start()
                        }
                    } else {
                        setImageBitmap(android.graphics.BitmapFactory.decodeResource(ctx.resources, R.raw.login_steps))
                    }
                }
            },
        )
    }
}
