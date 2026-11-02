package site.fabrich.ondeplay.ui.screens.manage

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items as lazyItems
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Cloud
import androidx.compose.material.icons.rounded.CreateNewFolder
import androidx.compose.material.icons.rounded.Dns
import androidx.compose.material.icons.rounded.FolderZip
import androidx.compose.material.icons.rounded.Language
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.RocketLaunch
import androidx.compose.material.icons.rounded.UnfoldMore
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.collectAsState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.unit.sp
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import okhttp3.MediaType.Companion.toMediaType
import site.fabrich.ondeplay.BuildConfig
import site.fabrich.ondeplay.data.bool
import site.fabrich.ondeplay.data.child
import site.fabrich.ondeplay.data.int
import site.fabrich.ondeplay.data.items as rows
import site.fabrich.ondeplay.data.obj
import site.fabrich.ondeplay.data.str
import site.fabrich.ondeplay.data.strOrNull
import site.fabrich.ondeplay.state.Loader
import site.fabrich.ondeplay.ToastKind
import site.fabrich.ondeplay.ui.bytes
import site.fabrich.ondeplay.ui.components.ActionSheet
import site.fabrich.ondeplay.ui.components.Banner
import site.fabrich.ondeplay.ui.components.BannerKind
import site.fabrich.ondeplay.ui.components.Chips
import site.fabrich.ondeplay.ui.components.Field
import site.fabrich.ondeplay.ui.components.Hairline
import site.fabrich.ondeplay.ui.components.IconTile
import site.fabrich.ondeplay.ui.components.ListRow
import site.fabrich.ondeplay.ui.components.Panel
import site.fabrich.ondeplay.ui.components.Picked
import site.fabrich.ondeplay.ui.components.PrimaryButton
import site.fabrich.ondeplay.ui.components.SecondaryButton
import site.fabrich.ondeplay.ui.components.Segmented
import site.fabrich.ondeplay.ui.components.SectionHeader
import site.fabrich.ondeplay.ui.components.Sheet
import site.fabrich.ondeplay.ui.components.Skeleton
import site.fabrich.ondeplay.ui.components.SubPage
import site.fabrich.ondeplay.ui.components.Tag
import site.fabrich.ondeplay.ui.components.UriBody
import site.fabrich.ondeplay.ui.components.describe
import site.fabrich.ondeplay.ui.components.rememberApi
import site.fabrich.ondeplay.ui.components.rememberDoer
import site.fabrich.ondeplay.ui.components.rememberLoader
import site.fabrich.ondeplay.ui.components.toast
import site.fabrich.ondeplay.ui.screens.SearchField
import site.fabrich.ondeplay.ui.theme.C
import site.fabrich.ondeplay.ui.theme.Shapes
import site.fabrich.ondeplay.ui.theme.T

private data class Preset(val key: String, val label: String, val install: String, val build: String, val output: String)

private val PRESETS = listOf(
    Preset("nuxt", "Nuxt", "npm install", "npx nuxt generate", ".output/public"),
    Preset("next", "Next.js", "npm install", "npm run build", "out"),
    Preset("vite", "Vite", "npm install", "npm run build", "dist"),
    Preset("static", "Static HTML", "", "", "."),
)

private val NAME = Regex("^[a-z0-9-]{3,40}$")

/** Création d'un projet : site, service web ou bucket, depuis GitHub ou un fichier ZIP du téléphone */
@Composable
fun CreateProjectScreen(onBack: () -> Unit, onCreated: (String) -> Unit) {
    var kind by rememberSaveable { mutableStateOf<String?>(null) }
    SubPage(
        title = when (kind) { "website" -> "New website"; "webservice" -> "New web service"; "bucket" -> "New bucket"; else -> "New project" },
        onBack = { if (kind != null) kind = null else onBack() },
        footer = null,
    ) {
        when (kind) {
            null -> item("kinds") { KindPicker { kind = it } }
            "bucket" -> item("bucket") { BucketForm(onCreated) }
            else -> item("web") { WebForm(kind == "webservice", onCreated) }
        }
    }
}

@Composable
private fun KindPicker(onPick: (String) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("What do you want to deploy?", style = T.body, color = C.muted, modifier = Modifier.padding(bottom = 4.dp))
        KindCard(Icons.Rounded.Language, C.primary, "Website", "A static site or a front-end app (Nuxt, Next.js, Vite, plain HTML). Built once, served fast.") { onPick("website") }
        KindCard(Icons.Rounded.Dns, C.cyan, "Web service", "A Node or Python server that stays running, with scheduled tasks and logs.") { onPick("webservice") }
        KindCard(Icons.Rounded.Cloud, C.ok, "Bucket", "File storage you can browse from the phone, with expiring public links.") { onPick("bucket") }
    }
}

@Composable
private fun KindCard(icon: androidx.compose.ui.graphics.vector.ImageVector, tint: androidx.compose.ui.graphics.Color, title: String, text: String, onClick: () -> Unit) {
    Panel(Modifier.fillMaxWidth(), onClick = onClick) {
        Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
            IconTile(icon, tint, size = 48.dp)
            Spacer(Modifier.width(14.dp))
            Column(Modifier.weight(1f)) {
                Text(title, style = T.heading, color = C.text)
                Text(text, style = T.small, color = C.muted, modifier = Modifier.padding(top = 2.dp))
            }
        }
    }
}

// ---------- Bucket ----------

@Composable
private fun BucketForm(onCreated: (String) -> Unit) {
    val api = rememberApi()
    val doer = rememberDoer()
    var name by rememberSaveable { mutableStateOf("") }
    val error = if (name.isNotEmpty() && !NAME.matches(name)) "Use 3–40 lowercase letters, digits or dashes." else null
    Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Field(name, { name = it.lowercase().filter { c -> c.isLetterOrDigit() || c == '-' } }, label = "Bucket name", placeholder = "my-files", mono = true, error = error, hint = "Lowercase letters, digits and dashes.")
        PrimaryButton("Create bucket", {
            doer.run(success = "Bucket created") { onCreated(api.call("POST", "/api/buckets", obj("name" to name)).obj.str("id")) }
        }, Modifier.fillMaxWidth(), icon = Icons.Rounded.CreateNewFolder, loading = doer.busy, enabled = NAME.matches(name))
    }
}

// ---------- Site et service web ----------

@Composable
private fun WebForm(service: Boolean, onCreated: (String) -> Unit) {
    val api = rememberApi()
    val context = LocalContext.current
    val doer = rememberDoer()
    val repos = rememberLoader("repos") { api.getJson("/api/github/repositories") }
    val reposRes by repos.state.collectAsState()

    var source by rememberSaveable { mutableStateOf("git") }
    var repository by rememberSaveable { mutableStateOf("") }
    var branch by rememberSaveable { mutableStateOf("main") }
    var name by rememberSaveable { mutableStateOf("") }
    var preset by rememberSaveable { mutableStateOf(if (service) "nuxt" else "static") }
    var runtime by rememberSaveable { mutableStateOf("node") }
    var start by rememberSaveable { mutableStateOf("") }
    var root by rememberSaveable { mutableStateOf("./") }
    var install by rememberSaveable { mutableStateOf(if (service) "npm install" else "") }
    var build by rememberSaveable { mutableStateOf("") }
    var output by rememberSaveable { mutableStateOf(if (service) ".output/public" else ".") }
    var env by remember { mutableStateOf(emptyList<EnvVar>()) }
    var picked by remember { mutableStateOf<Picked?>(null) }
    var picker by remember { mutableStateOf(false) }
    var report by remember { mutableStateOf<JsonObject?>(null) }
    var advanced by rememberSaveable { mutableStateOf(false) }

    val zip = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) picked = context.describe(uri).also { if (name.isBlank()) name = suggest(it.name.substringBeforeLast('.')) }
    }

    fun choosePreset(key: String) {
        preset = key
        PRESETS.firstOrNull { it.key == key }?.let { install = it.install; build = it.build; output = it.output }
    }

    val nameError = if (name.isNotEmpty() && !NAME.matches(name)) "Use 3–40 lowercase letters, digits or dashes." else null
    val envProblem = envError(env)
    val sourceReady = if (source == "git") repository.isNotBlank() && branch.isNotBlank() else picked != null
    val ready = NAME.matches(name) && sourceReady && envProblem == null && (!service || start.isNotBlank())

    fun config(): JsonObject = buildJsonObject {
        put("name", name); put("type", if (service) "webservice" else "website"); put("source", source)
        put("repository", repository); put("branch", branch.trim()); put("preset", preset); put("runtime", runtime)
        put("startCommand", start); put("rootDirectory", root); put("installCommand", install); put("buildCommand", build); put("outputDirectory", output)
        put("env", buildJsonArray { env.forEach { add(obj("key" to it.key, "value" to it.value)) } })
        put("envKeys", buildJsonArray { env.forEach { add(JsonPrimitive(it.key)) } })
    }

    suspend fun create(): String {
        val config = config()
        if (source == "git") return api.call("POST", "/api/projects/website", config).obj.str("id")
        val file = picked!!
        val body = UriBody(context.contentResolver, file.uri, "application/zip".toMediaType(), file.size)
        return api.parse(api.upload(api.multipartRequest("/api/projects/website", config, body, file.name))).obj.str("id")
    }

    fun submit() {
        doer.run(success = "Project created — the first build has started") {
            if (source == "git") {
                // Même contrôle que sur le web : un problème certain bloque la création
                val result = api.call("POST", "/api/projects/analyze", obj("config" to config())).obj.child("analysis")
                if (!result.bool("ok", true)) { report = result; return@run }
            }
            onCreated(create())
        }
    }

    Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
        SectionHeader("Source")
        Segmented(listOf("GitHub", "ZIP file"), if (source == "git") 0 else 1, { source = if (it == 0) "git" else "upload" }, Modifier.fillMaxWidth())
        if (source == "git") {
            Panel(Modifier.fillMaxWidth(), onClick = { picker = true }) {
                ListRow(
                    title = repository.ifBlank { "Choose a repository" }, icon = Icons.Rounded.Language, mono = repository.isNotBlank(),
                    subtitle = if (repository.isBlank()) "From your GitHub account" else "Tap to change",
                    trailing = { Icon(Icons.Rounded.UnfoldMore, null, Modifier.size(20.dp), tint = C.subtle) },
                )
            }
            Field(branch, { branch = it.trim() }, label = "Branch", placeholder = "main", mono = true)
        } else {
            Panel(Modifier.fillMaxWidth(), onClick = { zip.launch(arrayOf("application/zip", "application/x-zip-compressed", "application/octet-stream")) }) {
                ListRow(
                    title = picked?.name ?: "Choose a ZIP file", icon = Icons.Rounded.FolderZip,
                    subtitle = picked?.let { if (it.size >= 0) bytes(it.size) else "Selected" } ?: "The project's files, zipped, up to 200 MB",
                    trailing = { Icon(Icons.Rounded.UnfoldMore, null, Modifier.size(20.dp), tint = C.subtle) },
                )
            }
        }

        SectionHeader("Project")
        Field(name, { name = it.lowercase().filter { c -> c.isLetterOrDigit() || c == '-' } }, label = "Name", placeholder = "my-site", mono = true, error = nameError, hint = "It becomes the address: ${name.ifBlank { "my-site" }}.fabrich.site")
        Column {
            Text("Framework", style = T.smallMedium, color = C.muted, modifier = Modifier.padding(bottom = 6.dp, start = 2.dp))
            Chips(PRESETS.map { it.key to it.label }, preset, ::choosePreset)
        }
        if (service) {
            Column {
                Text("Runtime", style = T.smallMedium, color = C.muted, modifier = Modifier.padding(bottom = 6.dp, start = 2.dp))
                Chips(listOf("node" to "Node.js", "python" to "Python"), runtime, { runtime = it })
            }
            Field(start, { start = it }, label = "Start command", placeholder = if (runtime == "python") "python main.py" else "node .output/server/index.mjs", mono = true, hint = "The command that starts the server. It must listen on the PORT variable.")
        }

        Panel(Modifier.fillMaxWidth(), onClick = { advanced = !advanced }) {
            ListRow(title = "Build settings", subtitle = if (advanced) "Tap to hide" else "Root folder, install, build and output", trailing = { Text(if (advanced) "Hide" else "Edit", style = T.label, color = C.primary) })
        }
        if (advanced) {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Field(root, { root = it }, label = "Root directory", mono = true)
                Field(install, { install = it }, label = "Install command", placeholder = "npm install", mono = true)
                Field(build, { build = it }, label = "Build command", placeholder = "npm run build", mono = true)
                if (!service) Field(output, { output = it }, label = "Output directory", placeholder = "dist", mono = true)
            }
        }

        SectionHeader("Environment variables")
        EnvEditor(env, { env = it })
        if (envProblem != null) Text(envProblem, style = T.small, color = C.danger)

        Spacer(Modifier.height(4.dp))
        PrimaryButton("Create & deploy", ::submit, Modifier.fillMaxWidth(), icon = Icons.Rounded.RocketLaunch, loading = doer.busy, enabled = ready)
        Text(
            if (source == "git") "Deplay checks the repository first, then builds it. The live site appears when the build succeeds." else "Deplay unpacks the archive and builds it. The live site appears when the build succeeds.",
            style = T.small, color = C.subtle,
        )
    }

    if (picker) RepoSheet(reposRes.data, reposRes.error, reposRes.loading, { repos.refresh() }, { picker = false }) { repo ->
        picker = false
        repository = repo.str("fullName"); branch = repo.str("defaultBranch").ifBlank { "main" }
        if (name.isBlank()) name = suggest(repository.substringAfter('/'))
        val detected = repo.str("detectedPreset")
        if (detected.isNotBlank()) choosePreset(detected)
    }

    report?.let { analysis ->
        AnalysisSheet(analysis, onDismiss = { report = null }, onFix = { patch ->
            patch.forEach { (key, value) ->
                val text = (value as? JsonPrimitive)?.content ?: return@forEach
                when (key) {
                    "name" -> name = text; "branch" -> branch = text; "rootDirectory" -> root = text
                    "installCommand" -> install = text; "buildCommand" -> build = text; "outputDirectory" -> output = text
                    "startCommand" -> start = text; "preset" -> preset = text; "runtime" -> runtime = text
                }
            }
            (patch["envAdd"] as? JsonArray)?.forEach { item ->
                val key = (item as? JsonPrimitive)?.content ?: return@forEach
                if (env.none { it.key == key }) env = env + EnvVar(key, "")
            }
            context.toast("Fix applied. Tap Create & deploy to check again.", ToastKind.Success)
            report = null
        })
    }
}

private fun suggest(raw: String): String = raw.lowercase().replace(Regex("[^a-z0-9-]+"), "-").trim('-').take(40).let { if (it.length < 3) it.padEnd(3, 'x') else it }

@Composable
private fun RepoSheet(data: JsonObject?, error: String?, loading: Boolean, onRetry: () -> Unit, onDismiss: () -> Unit, onPick: (JsonObject) -> Unit) {
    var query by remember { mutableStateOf("") }
    val uri = LocalUriHandler.current
    Sheet(onDismiss) {
        Text("Choose a repository", style = T.title.copy(fontSize = 22.sp), color = C.text)
        Spacer(Modifier.height(14.dp))
        when {
            data == null && error != null -> Banner(error, BannerKind.Danger)
            data == null || loading && data.rows("repositories").isEmpty() -> Column(verticalArrangement = Arrangement.spacedBy(10.dp)) { repeat(4) { Skeleton(Modifier.fillMaxWidth().height(56.dp), Shapes.tile) } }
            !data.bool("connected") -> Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Banner("Sign in to Deplay with GitHub from the dashboard (Settings → your account), then come back and pick a repository.", BannerKind.Warning, title = "GitHub isn't connected")
                SecondaryButton("Open the dashboard", { uri.openUri("${BuildConfig.BASE_URL}/settings") }, Modifier.fillMaxWidth())
                SecondaryButton("I connected it — reload", onRetry, Modifier.fillMaxWidth())
            }
            else -> {
                val all = data.rows("repositories")
                SearchField(query, { query = it }, "Search ${all.size} repositories")
                Spacer(Modifier.height(10.dp))
                val shown = all.filter { query.isBlank() || it.str("fullName").contains(query, ignoreCase = true) }
                LazyColumn(Modifier.height(380.dp)) {
                    lazyItems(shown, key = { it.str("fullName") }) { repo ->
                        Column(Modifier.fillMaxWidth().padding(vertical = 2.dp)) {
                            ListRow(
                                title = repo.str("fullName"), mono = true, onClick = { onPick(repo) },
                                subtitle = listOf(repo.str("detectedPreset"), repo.str("updatedLabel")).filter { it.isNotBlank() }.joinToString(" · "),
                                trailing = { if (repo.bool("private")) Tag("Private", C.warn) },
                            )
                            if (shown.indexOf(repo) < shown.lastIndex) Hairline()
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun AnalysisSheet(analysis: JsonObject, onDismiss: () -> Unit, onFix: (JsonObject) -> Unit) {
    val findings = analysis.rows("findings").filter { it.str("level") != "ok" }
    val errors = analysis.child("summary").int("errors")
    Sheet(onDismiss) {
        Text("Fix this before deploying", style = T.title.copy(fontSize = 22.sp), color = C.text)
        Text(
            "$errors problem${if (errors == 1) "" else "s"} would make the build fail. Tap a suggestion to apply it, then create the project again.",
            style = T.body, color = C.muted, modifier = Modifier.padding(top = 8.dp, bottom = 14.dp),
        )
        LazyColumn(Modifier.height(380.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            lazyItems(findings, key = { it.str("title") }) { f ->
                val level = f.str("level")
                val color = when (level) { "error" -> C.danger; "warn" -> C.warn; else -> C.primary }
                Panel(Modifier.fillMaxWidth(), borderColor = color.copy(alpha = 0.3f), color = color.copy(alpha = 0.06f)) {
                    Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Tag(level.uppercase(), color)
                            Text(f.str("title"), style = T.bodySemi, color = C.text, modifier = Modifier.weight(1f))
                        }
                        if (f.str("detail").isNotBlank()) Text(f.str("detail"), style = T.small, color = C.muted)
                        f.rows("fixes").forEach { fix ->
                            SecondaryButton(fix.str("label", "Apply"), { onFix(fix.child("patch")) }, Modifier.fillMaxWidth())
                        }
                    }
                }
            }
        }
        Spacer(Modifier.height(14.dp))
        SecondaryButton("Close", onDismiss, Modifier.fillMaxWidth())
    }
}
