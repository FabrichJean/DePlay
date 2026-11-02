package site.fabrich.ondeplay.state

import android.app.Application
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Environment
import androidx.core.content.FileProvider
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import site.fabrich.ondeplay.App
import site.fabrich.ondeplay.BuildConfig
import site.fabrich.ondeplay.Toast
import site.fabrich.ondeplay.ToastKind
import java.io.File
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

data class UpdateDownloadProgress(
    val percent: Int = 0,
    val downloadedBytes: Long = 0L,
    val totalBytes: Long = 0L,
    val message: String = "Downloading update...",
)

data class AppUpdateState(
    val currentVersion: String,
    val latestVersion: String,
    val currentVersionCode: Int,
    val latestVersionCode: Int,
    val notes: String,
    val appUrl: String,
) {
    val newer: Boolean get() = latestVersionCode > currentVersionCode || (latestVersionCode == 0 && compareVersions(latestVersion, currentVersion) > 0)

    companion object {
        private fun versionParts(raw: String): List<Int> = Regex("\\d+").findAll(raw).map { it.value.toInt() }.toList()
        private fun compareVersions(left: String, right: String): Int {
            val a = versionParts(left)
            val b = versionParts(right)
            val max = maxOf(a.size, b.size)
            for (i in 0 until max) {
                val av = a.getOrElse(i) { 0 }
                val bv = b.getOrElse(i) { 0 }
                if (av != bv) return av.compareTo(bv)
            }
            return 0
        }
    }
}

class AppViewModel(private val app: Application) : AndroidViewModel(app) {
    private val graph get() = app as App
    val api: Api get() = graph.api

    private val _session = MutableStateFlow(if (graph.token == null) Session.SignedOut else Session.SignedIn)
    val session: StateFlow<Session> = _session

    private val _update = MutableStateFlow<AppUpdateState?>(null)
    val update: StateFlow<AppUpdateState?> = _update

    private val _updateProgress = MutableStateFlow<UpdateDownloadProgress?>(null)
    val updateProgress: StateFlow<UpdateDownloadProgress?> = _updateProgress

    val account = Loader(viewModelScope, ::signOutQuietly) { api.whoami() }
    val platform = Loader(viewModelScope, ::signOutQuietly) { api.platform() }
    val pendingAnnouncement = Loader(viewModelScope, ::signOutQuietly) { api.pendingAnnouncement() }
    val overview = Loader(viewModelScope, ::signOutQuietly) { api.overview() }
    val projects = Loader(viewModelScope, ::signOutQuietly) { api.projects() }
    val deployments = Loader(viewModelScope, ::signOutQuietly) { api.deployments() }

    fun refreshAll(silent: Boolean) {
        account.refresh(silent)
        platform.refresh(silent)
        pendingAnnouncement.refresh(silent)
        overview.refresh(silent)
        projects.refresh(silent)
        deployments.refresh(silent)
    }

    fun checkForUpdate() {
        if (_update.value != null) return
        viewModelScope.launch {
            try {
                val info = api.appInfo()
                val release = info.release ?: return@launch
                val currentCode = BuildConfig.VERSION_CODE
                val currentName = BuildConfig.VERSION_NAME
                val candidate = AppUpdateState(
                    currentVersion = currentName,
                    latestVersion = release.version.ifBlank { currentName },
                    currentVersionCode = currentCode,
                    latestVersionCode = release.versionCode.takeIf { it > 0 } ?: 0,
                    notes = release.notes.ifBlank { "A new version of Deplay is available." },
                    appUrl = api.absolute("/"),
                )
                if (candidate.newer) _update.value = candidate else _update.value = null
            } catch (_: ApiException) {
                _update.value = null
            }
        }
    }

    fun installUpdate(context: Context) {
        if (_updateProgress.value != null) return
        viewModelScope.launch {
            val update = _update.value ?: return@launch
            val file = File(context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), "deplay-${update.latestVersion}.apk")
            try {
                val request = okhttp3.Request.Builder().url(api.absolute("/api/app/latest")).get().build()
                val response = api.client.newCall(request).execute()
                val body = response.body ?: throw ApiException(response.code, "Update is unavailable.")
                if (!response.isSuccessful) {
                    val errorText = body.string()
                    throw ApiException(response.code, errorText.ifBlank { "Update could not be downloaded." })
                }

                file.parentFile?.mkdirs()
                val total = body.contentLength()
                var downloaded = 0L
                val input = body.byteStream()
                val output = file.outputStream()
                val buffer = ByteArray(8 * 1024)
                try {
                    input.use { inStream ->
                        output.use { outStream ->
                            while (true) {
                                val read = inStream.read(buffer)
                                if (read == -1) break
                                outStream.write(buffer, 0, read)
                                downloaded += read.toLong()
                                val percent = if (total > 0L) ((downloaded * 100f) / total).toInt().coerceIn(0, 100) else 0
                                _updateProgress.value = UpdateDownloadProgress(percent, downloaded, total, "Downloading update...")
                            }
                        }
                    }
                } finally {
                    body.close()
                }

                _updateProgress.value = UpdateDownloadProgress(100, downloaded, total, "Installing update...")
                val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
                val intent = Intent(Intent.ACTION_INSTALL_PACKAGE).apply {
                    data = uri
                    type = "application/vnd.android.package-archive"
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                context.startActivity(intent)
            } catch (e: ApiException) {
                _updateProgress.value = null
                graph.toasts.tryEmit(Toast(e.message ?: "Update download failed.", ToastKind.Error))
            } catch (e: Exception) {
                _updateProgress.value = null
                graph.toasts.tryEmit(Toast("Update download failed.", ToastKind.Error))
            }
        }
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

    private var verifying = false

    /**
     * Une requête a reçu un 401. Certaines routes du serveur n'acceptent que les sessions du navigateur (ex. les annonces) et répondent 401
     * à un jeton parfaitement valide : on ne déconnecte donc que si /api/cli/whoami refuse aussi ce jeton.
     */
    fun unauthorized() {
        if (_session.value != Session.SignedIn || verifying) return
        verifying = true
        viewModelScope.launch {
            try {
                api.whoami()
            } catch (e: ApiException) {
                if (e.code == 401 && _session.value == Session.SignedIn) {
                    signOut()
                    graph.toasts.tryEmit(Toast("This token was revoked or has expired. Sign in again with a new one.", ToastKind.Error))
                }
            } catch (e: Exception) {
                // réseau coupé : on garde la session
            } finally {
                verifying = false
            }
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
typealias PendingAnnouncementRes = Res<site.fabrich.ondeplay.data.PendingAnnouncementsResponse>
typealias AccountRes = Res<Whoami>
typealias ProjectRes = Res<Project>
