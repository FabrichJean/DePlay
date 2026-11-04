package site.fabrich.ondeplay

import android.graphics.Color
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.compose.animation.Crossfade
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.repeatOnLifecycle
import site.fabrich.ondeplay.state.AppViewModel
import site.fabrich.ondeplay.state.Session
import site.fabrich.ondeplay.ui.AppNav
import site.fabrich.ondeplay.ui.components.ToastHost
import site.fabrich.ondeplay.ui.screens.OnboardingScreen
import site.fabrich.ondeplay.ui.theme.C
import site.fabrich.ondeplay.ui.theme.DeplayTheme

class MainActivity : ComponentActivity() {
    private val vm: AppViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        super.onCreate(savedInstanceState)
        setContent {
            DeplayTheme {
                // Icônes des barres système : claires sur fond sombre, sombres sur fond clair
                val light = C.light
                androidx.compose.runtime.SideEffect {
                    val style = if (light) SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT) else SystemBarStyle.dark(Color.TRANSPARENT)
                    enableEdgeToEdge(statusBarStyle = style, navigationBarStyle = style)
                }
                Root(vm)
            }
        }
    }
}

@Composable
private fun Root(vm: AppViewModel) {
    val session by vm.session.collectAsStateWithLifecycle()
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    val app = androidx.compose.ui.platform.LocalContext.current.applicationContext as App

    // Données rafraîchies toutes les 30 s, seulement tant que l'application est visible
    LaunchedEffect(session) {
        if (session == Session.SignedIn) lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) { vm.poll() }
    }

    androidx.compose.runtime.CompositionLocalProvider(site.fabrich.ondeplay.ui.components.LocalAppVm provides vm) {
    Box(Modifier.fillMaxSize().background(C.bg)) {
        Crossfade(session, animationSpec = tween(350), label = "session") { current ->
            if (current == Session.SignedIn) AppNav(vm) else OnboardingScreen(vm)
        }
        ToastHost(app.toasts, Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(bottom = 76.dp))
    }
    }
}
