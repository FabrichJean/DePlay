package site.fabrich.ondeplay.ui.components

import android.app.Application
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch
import site.fabrich.ondeplay.App
import site.fabrich.ondeplay.Toast
import site.fabrich.ondeplay.ToastKind
import site.fabrich.ondeplay.data.Api
import site.fabrich.ondeplay.data.ApiException
import site.fabrich.ondeplay.state.AppViewModel
import site.fabrich.ondeplay.state.Loader
import site.fabrich.ondeplay.ui.theme.C
import site.fabrich.ondeplay.ui.theme.T

val LocalAppVm = staticCompositionLocalOf<AppViewModel?> { null }

@Composable
fun rememberApi(): Api = (LocalContext.current.applicationContext as App).api

/** Ressource d'un écran secondaire : chargée à l'ouverture, rechargée si une des clés change */
@Composable
fun <T> rememberLoader(vararg keys: Any?, fetch: suspend () -> T): Loader<T> {
    val scope = rememberCoroutineScope()
    val vm = LocalAppVm.current
    val loader = remember(*keys) { Loader(scope, { vm?.unauthorized() }, fetch) }
    LaunchedEffect(loader) { loader.refresh() }
    return loader
}

/** Exécute une action serveur : un seul appel à la fois, erreur affichée en bandeau, succès éventuellement annoncé */
class Doer(private val scope: CoroutineScope, private val app: App, private val vm: AppViewModel?) {
    var busy by mutableStateOf(false)
        private set

    fun run(success: String? = null, onDone: (Boolean) -> Unit = {}, block: suspend () -> Unit) {
        if (busy) return
        busy = true
        scope.launch {
            var ok = false
            try {
                block()
                ok = true
                if (success != null) app.toasts.tryEmit(Toast(success, ToastKind.Success))
            } catch (e: CancellationException) {
                throw e
            } catch (e: ApiException) {
                if (e.code == 401) vm?.unauthorized() else app.toasts.tryEmit(Toast(e.message ?: "That didn't work.", ToastKind.Error))
            } catch (e: Exception) {
                app.toasts.tryEmit(Toast("Unexpected response from Deplay.", ToastKind.Error))
            } finally {
                busy = false
            }
            onDone(ok)
        }
    }
}

@Composable
fun rememberDoer(): Doer {
    val scope = rememberCoroutineScope()
    val app = LocalContext.current.applicationContext as Application
    val vm = LocalAppVm.current
    return remember { Doer(scope, app as App, vm) }
}

fun android.content.Context.toast(message: String, kind: ToastKind = ToastKind.Info) {
    (applicationContext as App).toasts.tryEmit(Toast(message, kind))
}

/**
 * Écran secondaire : barre de titre fixe avec retour, contenu défilant, tirer pour rafraîchir (facultatif).
 * Le clavier remonte le contenu (imePadding) pour que les formulaires restent saisissables.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SubPage(
    title: String,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
    refreshing: Boolean = false,
    onRefresh: (() -> Unit)? = null,
    state: LazyListState = rememberLazyListState(),
    actions: (@Composable RowScope.() -> Unit)? = null,
    footer: (@Composable () -> Unit)? = null,
    content: LazyListScope.() -> Unit,
) {
    Column(modifier.fillMaxSize().background(C.bg).imePadding()) {
        Column(Modifier.fillMaxWidth().background(C.bg).statusBarsPadding()) {
            Row(Modifier.fillMaxWidth().height(56.dp).padding(horizontal = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                RoundIconButton(Icons.AutoMirrored.Rounded.ArrowBack, "Back", onBack)
                Text(title, style = T.heading, color = C.text, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f).padding(horizontal = 12.dp))
                if (actions != null) actions()
            }
            Hairline()
        }
        val list: @Composable () -> Unit = {
            LazyColumn(
                state = state, modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 28.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
                content = content,
            )
        }
        Box(Modifier.weight(1f).fillMaxWidth()) {
            if (onRefresh != null) PullToRefreshBox(isRefreshing = refreshing, onRefresh = onRefresh) { list() } else list()
        }
        if (footer != null) Box(Modifier.fillMaxWidth().background(C.bg).navigationBarsPadding().padding(16.dp)) { footer() }
    }
}
