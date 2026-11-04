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
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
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

    /**
     * Télécharge la mise à jour (hors du fil principal), puis ouvre l'installateur d'Android.
     * Le téléchargement reprend là où il s'est arrêté (en-tête Range) après une coupure du réseau ; un fichier incomplet n'est jamais installé.
     */
    fun installUpdate(context: Context) {
        if (_updateProgress.value != null) return
        // Affiché tout de suite : un second appui pendant la connexion ne lance pas un deuxième téléchargement
        _updateProgress.value = UpdateDownloadProgress(0, 0L, 0L, "Downloading update...")
        viewModelScope.launch {
            val update = _update.value
            if (update == null) { _updateProgress.value = null; return@launch }
            val file = File(context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), "deplay-${update.latestVersion}.apk")
            try {
                withContext(Dispatchers.IO) { downloadWithResume(file) }
                _updateProgress.value = UpdateDownloadProgress(100, file.length(), file.length(), "Installing update...")
                val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
                // setDataAndType : définir `type` après `data` efface l'adresse du fichier (Intent.setType), et Android ne trouvait plus d'installateur
                val intent = Intent(Intent.ACTION_VIEW).apply {
                    setDataAndType(uri, "application/vnd.android.package-archive")
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                context.startActivity(intent)
                _updateProgress.value = null
            } catch (e: ApiException) {
                _updateProgress.value = null
                graph.toasts.tryEmit(Toast(e.message ?: "Update download failed.", ToastKind.Error))
            } catch (e: java.io.IOException) {
                _updateProgress.value = null
                graph.toasts.tryEmit(Toast("Update download interrupted. Try again, or tap “Download manually”.", ToastKind.Error))
            } catch (e: android.content.ActivityNotFoundException) {
                _updateProgress.value = null
                graph.toasts.tryEmit(Toast("Android could not open the installer. Tap “Download manually” to install the update from your browser.", ToastKind.Error))
            } catch (e: IllegalArgumentException) {
                _updateProgress.value = null
                graph.toasts.tryEmit(Toast("The update could not be handed to the installer. Tap “Download manually” instead.", ToastKind.Error))
            } catch (e: Exception) {
                _updateProgress.value = null
                graph.toasts.tryEmit(Toast("Update download failed.", ToastKind.Error))
            }
        }
    }

    private fun downloadWithResume(file: File) {
        file.parentFile?.mkdirs()
        file.delete()
        val client = api.client.newBuilder().readTimeout(60, java.util.concurrent.TimeUnit.SECONDS).build()
        var total = 0L
        var lastError: java.io.IOException? = null
        repeat(4) { attempt ->
            if (attempt > 0) Thread.sleep(1500L * attempt)
            try {
                val have = file.length()
                val builder = okhttp3.Request.Builder().url(api.absolute("/api/app/latest")).get()
                if (have > 0) builder.header("Range", "bytes=$have-")
                client.newCall(builder.build()).execute().use { response ->
                    val body = response.body ?: throw ApiException(response.code, "Update is unavailable.")
                    if (!response.isSuccessful) {
                        val text = body.string()
                        throw ApiException(response.code, text.ifBlank { "Update could not be downloaded." })
                    }
                    // 206 : le serveur reprend à l'octet demandé ; 200 : il renvoie tout depuis le début
                    val resumed = response.code == 206 && have > 0
                    if (!resumed && have > 0) file.delete()
                    total = (if (resumed) have else 0L) + body.contentLength().coerceAtLeast(0L)
                    var downloaded = if (resumed) have else 0L
                    java.io.FileOutputStream(file, resumed).use { out ->
                        val buffer = ByteArray(32 * 1024)
                        body.byteStream().use { input ->
                            while (true) {
                                val read = input.read(buffer)
                                if (read == -1) break
                                out.write(buffer, 0, read)
                                downloaded += read
                                val percent = if (total > 0L) ((downloaded * 100f) / total).toInt().coerceIn(0, 99) else 0
                                _updateProgress.value = UpdateDownloadProgress(percent, downloaded, total, "Downloading update...")
                            }
                        }
                    }
                }
                if (total > 0L && file.length() != total) throw java.io.IOException("incomplete download")
                return
            } catch (e: java.io.IOException) {
                lastError = e
            }
        }
        file.delete()
        throw lastError ?: java.io.IOException("download failed")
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
