package site.fabrich.ondeplay.state

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import site.fabrich.ondeplay.App
import site.fabrich.ondeplay.Toast
import site.fabrich.ondeplay.ToastKind
import site.fabrich.ondeplay.data.Api
import site.fabrich.ondeplay.data.ApiException
import site.fabrich.ondeplay.data.DeploymentsResponse
import site.fabrich.ondeplay.data.HistoryResponse
import site.fabrich.ondeplay.data.LogsResponse
import site.fabrich.ondeplay.data.Overview
import site.fabrich.ondeplay.data.Platform
import site.fabrich.ondeplay.data.Project
import site.fabrich.ondeplay.data.ProjectsResponse
import site.fabrich.ondeplay.data.Whoami
import site.fabrich.ondeplay.ui.screens.manage.EnvVar

enum class Session { SignedOut, SignedIn }

class AppViewModel(private val app: Application) : AndroidViewModel(app) {
    private val graph get() = app as App
    val api: Api get() = graph.api

    private val _session = MutableStateFlow(if (graph.token == null) Session.SignedOut else Session.SignedIn)
    val session: StateFlow<Session> = _session

    val account = Loader(viewModelScope, ::signOutQuietly) { api.whoami() }
    val platform = Loader(viewModelScope, ::signOutQuietly) { api.platform() }
    val overview = Loader(viewModelScope, ::signOutQuietly) { api.overview() }
    val projects = Loader(viewModelScope, ::signOutQuietly) { api.projects() }
    val deployments = Loader(viewModelScope, ::signOutQuietly) { api.deployments() }

    fun refreshAll(silent: Boolean) {
        account.refresh(silent)
        platform.refresh(silent)
        overview.refresh(silent)
        projects.refresh(silent)
        deployments.refresh(silent)
    }

    /** Boucle de fond, lancée seulement quand l'application est à l'écran (repeatOnLifecycle) */
    suspend fun poll() {
        refreshAll(silent = true)
        while (true) {
            delay(30_000)
            refreshAll(silent = true)
        }
    }

    /** null = connecté ; sinon le message à afficher sous le champ */
    suspend fun signIn(raw: String): String? {
        val secret = raw.trim()
        if (!secret.startsWith("dpl_")) return "That doesn't look like a Deplay token. It starts with dpl_."
        return try {
            val me = api.whoamiWith(secret)
            graph.token = secret
            graph.store.write(secret)
            account.update { me }
            _session.value = Session.SignedIn
            null
        } catch (e: ApiException) {
            e.message
        }
    }

    fun signOut() {
        listOf(account, platform, overview, projects, deployments).forEach { it.reset() }
        graph.token = null
        graph.store.clear()
        _session.value = Session.SignedOut
    }

    // Jeton révoqué (ou expiré) : on retombe sur l'écran de connexion, avec une explication
    private fun signOutQuietly() = unauthorized()

    fun unauthorized() {
        if (_session.value == Session.SignedIn) {
            signOut()
            graph.toasts.tryEmit(Toast("This token was revoked or has expired. Sign in again with a new one.", ToastKind.Error))
        }
    }

    fun toast(message: String, kind: ToastKind = ToastKind.Info) {
        graph.toasts.tryEmit(Toast(message, kind))
    }
}

class ProjectViewModel(private val app: Application, val id: String, seed: Project?) : ViewModel() {
    private val api get() = (app as App).api
    val project = Loader(viewModelScope) { api.project(id) }
    val history = Loader(viewModelScope) { api.history(id) }
    val env = Loader(viewModelScope) { api.projectEnv(id) }

    init { if (seed != null) project.seed(seed) }

    private val _redeploying = MutableStateFlow(false)
    val redeploying: StateFlow<Boolean> = _redeploying

    fun refresh(silent: Boolean = false) {
        project.refresh(silent)
        history.refresh(silent)
        env.refresh(silent)
    }

    fun saveEnv(vars: List<EnvVar>, onDone: (Boolean, String?) -> Unit) {
        viewModelScope.launch {
            try {
                val saved = api.updateProjectEnv(id, vars)
                env.seed(saved)
                onDone(true, null)
            } catch (e: ApiException) {
                onDone(false, e.message ?: "Could not save the environment variables.")
            }
        }
    }

    /** Lance un nouveau build ; onDone reçoit true si le serveur l'a accepté */
    fun redeploy(onDone: (Boolean) -> Unit) {
        if (_redeploying.value) return
        _redeploying.value = true
        viewModelScope.launch {
            val app = app as App
            try {
                api.redeploy(id)
                app.toasts.tryEmit(Toast("Build queued", ToastKind.Success))
                refresh(silent = true)
                onDone(true)
            } catch (e: ApiException) {
                app.toasts.tryEmit(Toast(e.message ?: "Couldn't start the build.", ToastKind.Error))
                onDone(false)
            } finally {
                _redeploying.value = false
            }
        }
    }
}

class LogsViewModel(private val app: Application, val id: String) : ViewModel() {
    private val api get() = (app as App).api
    val logs = Loader(viewModelScope) { api.logs(id) }
}

// Types de retour pour les écrans
typealias OverviewRes = Res<Overview>
typealias ProjectsRes = Res<ProjectsResponse>
typealias DeploymentsRes = Res<DeploymentsResponse>
typealias HistoryRes = Res<HistoryResponse>
typealias LogsRes = Res<LogsResponse>
typealias PlatformRes = Res<Platform>
typealias AccountRes = Res<Whoami>
typealias ProjectRes = Res<Project>
