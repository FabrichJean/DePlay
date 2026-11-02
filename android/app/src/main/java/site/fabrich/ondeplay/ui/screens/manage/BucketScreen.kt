package site.fabrich.ondeplay.ui.screens.manage

import android.app.DownloadManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Environment
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.CreateNewFolder
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.Folder
import androidx.compose.material.icons.rounded.InsertDriveFile
import androidx.compose.material.icons.rounded.Link
import androidx.compose.material.icons.rounded.Upload
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import okhttp3.MediaType.Companion.toMediaTypeOrNull
import site.fabrich.ondeplay.App
import site.fabrich.ondeplay.ToastKind
import site.fabrich.ondeplay.data.bool
import site.fabrich.ondeplay.data.child
import site.fabrich.ondeplay.data.items as rows
import site.fabrich.ondeplay.data.long
import site.fabrich.ondeplay.data.obj
import site.fabrich.ondeplay.data.str
import site.fabrich.ondeplay.ui.bytes
import site.fabrich.ondeplay.ui.components.ActionSheet
import site.fabrich.ondeplay.ui.components.Ask
import site.fabrich.ondeplay.ui.components.Banner
import site.fabrich.ondeplay.ui.components.BannerKind
import site.fabrich.ondeplay.ui.components.Chips
import site.fabrich.ondeplay.ui.components.ErrorBanner
import site.fabrich.ondeplay.ui.components.Hairline
import site.fabrich.ondeplay.ui.components.ListRow
import site.fabrich.ondeplay.ui.components.Panel
import site.fabrich.ondeplay.ui.components.PrimaryButton
import site.fabrich.ondeplay.ui.components.SecondaryButton
import site.fabrich.ondeplay.ui.components.Sheet
import site.fabrich.ondeplay.ui.components.SubPage
import site.fabrich.ondeplay.ui.components.UriBody
import site.fabrich.ondeplay.ui.components.describe
import site.fabrich.ondeplay.ui.components.pressable
import site.fabrich.ondeplay.ui.components.rememberApi
import site.fabrich.ondeplay.ui.components.rememberDoer
import site.fabrich.ondeplay.ui.components.rememberLoader
import site.fabrich.ondeplay.ui.components.toast
import site.fabrich.ondeplay.ui.relative
import site.fabrich.ondeplay.ui.theme.C
import site.fabrich.ondeplay.ui.theme.T
import java.net.URLEncoder

private fun enc(value: String) = URLEncoder.encode(value, "UTF-8")
private fun join(folder: String, name: String) = if (folder.isEmpty()) name else "$folder/$name"

/** Explorateur de fichiers d'un bucket : dossiers, envoi depuis le téléphone, téléchargement, liens publics, suppression */
@Composable
fun BucketScreen(id: String, name: String, onBack: () -> Unit) {
    val api = rememberApi()
    val context = LocalContext.current
    val doer = rememberDoer()
    var path by rememberSaveable { mutableStateOf("") }
    val info = rememberLoader(id) { api.getJson("/api/buckets/$id/info") }
    val list = rememberLoader(id, path) { api.getJson("/api/buckets/$id/list?path=${enc(path)}") }
    val res by list.state.collectAsState()
    val infoRes by info.state.collectAsState()
    
    var selected by remember { mutableStateOf<kotlinx.serialization.json.JsonObject?>(null) }
    var newFolder by remember { mutableStateOf(false) }
    var progress by remember { mutableStateOf<String?>(null) }

    BackHandler(enabled = path.isNotEmpty()) { path = path.substringBeforeLast('/', "") }

    val upload = rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { uris ->
        if (uris.isEmpty()) return@rememberLauncherForActivityResult
        doer.run(success = if (uris.size == 1) "File uploaded" else "${uris.size} files uploaded") {
            try {
                uris.forEachIndexed { i, uri ->
                    val file = context.describe(uri)
                    progress = "Uploading ${i + 1} of ${uris.size} · ${file.name}"
                    val type = context.contentResolver.getType(uri)?.toMediaTypeOrNull()
                    api.upload(api.putFileRequest("/api/buckets/$id/file?path=${enc(join(path, file.name))}", UriBody(context.contentResolver, uri, type, file.size)))
                }
            } finally {
                progress = null
                list.refresh(silent = true); info.refresh(silent = true)
            }
        }
    }

    val data = res.data
    SubPage(
        title = if (path.isEmpty()) name else path.substringAfterLast('/'),
        onBack = { if (path.isNotEmpty()) path = path.substringBeforeLast('/', "") else onBack() },
        refreshing = res.refreshing, onRefresh = { list.refresh(); info.refresh() },
        actions = {
            Box(Modifier.size(44.dp).clip(CircleShape).pressable { newFolder = true }, contentAlignment = Alignment.Center) { Icon(Icons.Rounded.CreateNewFolder, "New folder", tint = C.text) }
            Box(Modifier.size(44.dp).clip(CircleShape).pressable { upload.launch(arrayOf("*/*")) }, contentAlignment = Alignment.Center) { Icon(Icons.Rounded.Upload, "Upload", tint = C.text) }
        },
    ) {
        infoRes.data?.let { i ->
            item("info") {
                Text("${bytes(i.long("bytes"))} · ${i.long("files")} files · max ${bytes(i.long("maxFileBytes"))} per file", style = T.small, color = C.muted)
            }
        }
        progress?.let { item("progress") { Banner(it, BannerKind.Info) } }
        if (path.isNotEmpty()) item("path") { Text("/$path", style = T.monoSmall, color = C.subtle) }
        when {
            data == null && res.error != null -> item { ErrorBanner(res.error ?: "", { list.refresh() }) }
            data == null -> item { Loading() }
            else -> {
                val entries = data.rows("entries").sortedWith(compareBy({ it.str("type") != "folder" }, { it.str("name").lowercase() }))
                if (entries.isEmpty()) item { Text("This folder is empty. Tap the upload button to add files from your phone.", style = T.small, color = C.muted) }
                else item("entries") {
                    Panel(Modifier.fillMaxWidth()) {
                        Column {
                            entries.forEachIndexed { i, e ->
                                val folder = e.str("type") == "folder"
                                ListRow(
                                    title = e.str("name"), icon = if (folder) Icons.Rounded.Folder else Icons.Rounded.InsertDriveFile, tint = if (folder) C.primary else C.muted,
                                    subtitle = if (folder) "Folder" else "${bytes(e.long("size"))} · ${relative(java.time.Instant.ofEpochMilli(e.long("mtime")).toString())}",
                                    onClick = { if (folder) path = join(path, e.str("name")) else selected = e },
                                )
                                if (i < entries.lastIndex) Hairline(Modifier.padding(start = 66.dp))
                            }
                        }
                    }
                }
                if (data.bool("truncated")) item { Text("Only the first entries are shown.", style = T.small, color = C.subtle) }
            }
        }
    }

    if (newFolder) ActionSheet("New folder", null, "Create", { newFolder = false }, { folder ->
        newFolder = false
        doer.run(success = "Folder created") { api.call("POST", "/api/buckets/$id/ops", obj("op" to "mkdir", "path" to join(path, folder))); list.refresh(silent = true) }
    }, ask = Ask("Folder name", "photos", required = true))

    selected?.let { file ->
        val full = join(path, file.str("name"))
        FileSheet(id, full, file.str("name"), bytes(file.long("size")), { selected = null }) { list.refresh(silent = true); info.refresh(silent = true) }
    }
}

@Composable
private fun FileSheet(bucketId: String, path: String, name: String, size: String, onDismiss: () -> Unit, onChanged: () -> Unit) {
    val api = rememberApi()
    val context = LocalContext.current
    val doer = rememberDoer()
    var sharing by remember { mutableStateOf(false) }
    var confirmDelete by remember { mutableStateOf(false) }
    var minutes by remember { mutableStateOf("1440") }
    var link by remember { mutableStateOf<String?>(null) }

    Sheet(onDismiss) {
        Text(name, style = T.title.copy(fontSize = 20.sp), color = C.text, maxLines = 2)
        Text(size, style = T.small, color = C.muted, modifier = Modifier.padding(top = 4.dp, bottom = 16.dp))
        when {
            link != null -> Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("Public link", style = T.bodySemi, color = C.text)
                CopyLine("Anyone with this link can download the file", link!!)
                PrimaryButton("Share…", {
                    context.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, link), "Share link"))
                }, Modifier.fillMaxWidth())
            }
            sharing -> Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
                Text("Link valid for", style = T.bodySemi, color = C.text)
                Chips(listOf("60" to "1 hour", "1440" to "1 day", "10080" to "7 days", "43200" to "30 days", "0" to "No expiry"), minutes, { minutes = it })
                PrimaryButton("Create link", {
                    doer.run {
                        val body = obj("path" to path, "expiresInMinutes" to minutes.toLong().takeIf { it > 0 })
                        link = api.call("POST", "/api/buckets/$bucketId/shares", body).obj.str("url")
                    }
                }, Modifier.fillMaxWidth(), loading = doer.busy, icon = Icons.Rounded.Link)
            }
            else -> Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                SecondaryButton("Download", { download(context, api.absolute("/api/buckets/$bucketId/file?path=${enc(path)}&download=1"), name); onDismiss() }, Modifier.fillMaxWidth(), icon = Icons.Rounded.Download)
                SecondaryButton("Create a public link", { sharing = true }, Modifier.fillMaxWidth(), icon = Icons.Rounded.Link)
                SecondaryButton("Delete", { confirmDelete = true }, Modifier.fillMaxWidth(), icon = Icons.Rounded.Delete, tint = C.danger)
            }
        }
    }
    if (confirmDelete) ActionSheet("Delete $name?", "The file and its public links are removed for good.", "Delete", { confirmDelete = false }, {
        confirmDelete = false
        doer.run(success = "File deleted", onDone = { ok -> if (ok) { onChanged(); onDismiss() } }) {
            api.call("POST", "/api/buckets/$bucketId/ops", obj("op" to "delete", "paths" to kotlinx.serialization.json.buildJsonArray { add(kotlinx.serialization.json.JsonPrimitive(path)) }))
        }
    }, danger = true, icon = Icons.Rounded.Delete)
}

/** Le téléchargement passe par le gestionnaire du système (notification, reprise) ; le jeton ne part que vers Deplay */
private fun download(context: Context, url: String, name: String) {
    val token = (context.applicationContext as App).token
    val request = DownloadManager.Request(Uri.parse(url))
        .setTitle(name)
        .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
        .setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name)
    if (token != null) request.addRequestHeader("Authorization", "Bearer $token")
    (context.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager).enqueue(request)
    context.toast("Download started", ToastKind.Success)
}
