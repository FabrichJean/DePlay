package site.fabrich.ondeplay.state

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import site.fabrich.ondeplay.data.ApiException

/** Ce qu'un écran affiche d'une ressource : la dernière valeur connue reste à l'écran pendant un rafraîchissement ou une erreur */
data class Res<T>(
    val data: T? = null,
    /** Premier chargement : rien à montrer encore (squelettes) */
    val loading: Boolean = true,
    /** Tirer pour rafraîchir : l'indicateur du geste */
    val refreshing: Boolean = false,
    val error: String? = null,
    val updatedAt: Long = 0,
)

class Loader<T>(
    private val scope: CoroutineScope,
    private val onUnauthorized: () -> Unit = {},
    private val fetch: suspend () -> T,
) {
    private val _state = MutableStateFlow(Res<T>())
    val state: StateFlow<Res<T>> = _state
    private var job: Job? = null

    /** silent : rafraîchissement de fond, sans indicateur ni erreur affichée si une valeur existe déjà */
    fun refresh(silent: Boolean = false) {
        if (job?.isActive == true) return
        job = scope.launch {
            _state.update { it.copy(loading = it.data == null, refreshing = !silent && it.data != null, error = if (silent && it.data != null) it.error else null) }
            try {
                val value = fetch()
                _state.value = Res(value, loading = false, refreshing = false, error = null, updatedAt = System.currentTimeMillis())
            } catch (e: CancellationException) {
                throw e
            } catch (e: ApiException) {
                if (e.code == 401) onUnauthorized()
                _state.update { it.copy(loading = false, refreshing = false, error = if (silent && it.data != null) null else e.message) }
            } catch (e: Exception) {
                _state.update { it.copy(loading = false, refreshing = false, error = if (silent && it.data != null) null else "Unexpected response from Deplay.") }
            }
        }
    }

    /** Valeur déjà connue (ex. le projet vient de la liste) : affichée tout de suite, le chargement la rafraîchit */
    fun seed(value: T) { _state.value = Res(value, loading = false) }

    /** Change de compte : on oublie tout */
    fun reset() { job?.cancel(); _state.value = Res() }

    fun update(transform: (T) -> T) = _state.update { s -> s.data?.let { s.copy(data = transform(it)) } ?: s }
}
