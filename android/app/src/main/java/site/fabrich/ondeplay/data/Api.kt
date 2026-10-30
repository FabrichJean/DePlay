package site.fabrich.ondeplay.data

import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.serialization.KSerializer
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.Call
import okhttp3.Callback
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.OkHttpClient
import okhttp3.MultipartBody
import okhttp3.Request
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import site.fabrich.ondeplay.BuildConfig
import java.io.IOException
import java.util.concurrent.TimeUnit
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

/** code 0 = pas de réseau ; 401 = jeton refusé ou révoqué */
class ApiException(val code: Int, message: String) : Exception(message)

/**
 * Client de l'API. Le jeton « dpl_… » (Settings → CLI tokens) part en Bearer, et seulement vers le serveur de Deplay :
 * les miniatures chargées par Coil passent par le même client sans jamais envoyer le jeton ailleurs.
 */
class Api(private val baseUrl: String, private val token: () -> String?) {
    private val host = baseUrl.toHttpUrl().host

    val client: OkHttpClient = OkHttpClient.Builder()
        .addInterceptor { chain ->
            val builder = chain.request().newBuilder()
                .header("User-Agent", "Deplay-Android/${BuildConfig.VERSION_NAME}")
                .header("Accept", "application/json")
            val secret = token()
            if (secret != null && chain.request().url.host == host) builder.header("Authorization", "Bearer $secret")
            chain.proceed(builder.build())
        }
        .connectTimeout(10, TimeUnit.SECONDS)
        .readTimeout(30, TimeUnit.SECONDS)
        .build()

    private val json = Json { ignoreUnknownKeys = true; coerceInputValues = true; isLenient = true }

    fun absolute(path: String) = if (path.startsWith("http")) path else baseUrl + path

    suspend fun appInfo(): AppInfo = get("/api/app/info", AppInfo.serializer())
    suspend fun downloadLatestApk(): ByteArray = executeBinary(Request.Builder().url(baseUrl + "/api/app/latest").get().build())
    suspend fun whoami(): Whoami = get("/api/cli/whoami", Whoami.serializer())
    suspend fun platform(): Platform = get("/api/platform", Platform.serializer())
    suspend fun pendingAnnouncement(): PendingAnnouncementsResponse = get("/api/announcements/pending", PendingAnnouncementsResponse.serializer())
    suspend fun overview(): Overview = get("/api/overview", Overview.serializer())
    suspend fun projects(): ProjectsResponse = get("/api/projects", ProjectsResponse.serializer())
    suspend fun project(id: String): Project = get("/api/projects/$id", Project.serializer())
    suspend fun projectEnv(id: String): List<site.fabrich.ondeplay.ui.screens.manage.EnvVar> {
        val raw = getJson("/api/projects/$id/env")
        val vars = raw["variables"]?.jsonArray.orEmpty()
        return vars.map { v ->
            val obj = v.jsonObject
            site.fabrich.ondeplay.ui.screens.manage.EnvVar(
                key = obj["key"]?.jsonPrimitive?.content.orEmpty(),
                value = obj["value"]?.jsonPrimitive?.content.orEmpty(),
            )
        }
    }
    suspend fun updateProjectEnv(id: String, vars: List<site.fabrich.ondeplay.ui.screens.manage.EnvVar>): List<site.fabrich.ondeplay.ui.screens.manage.EnvVar> {
        val payload = buildJsonObject {
            put("variables", buildJsonArray {
                vars.forEach { env ->
                    add(buildJsonObject {
                        put("key", JsonPrimitive(env.key))
                        put("value", JsonPrimitive(env.value))
                    })
                }
            })
        }
        val raw = call("PUT", "/api/projects/$id/env", payload).jsonObject
        val items = raw["variables"]?.jsonArray.orEmpty()
        return items.map { v ->
            val obj = v.jsonObject
            site.fabrich.ondeplay.ui.screens.manage.EnvVar(
                key = obj["key"]?.jsonPrimitive?.content.orEmpty(),
                value = obj["value"]?.jsonPrimitive?.content.orEmpty(),
            )
        }
    }
    suspend fun deployments(): DeploymentsResponse = get("/api/deployments", DeploymentsResponse.serializer())
    suspend fun history(id: String): HistoryResponse = get("/api/projects/$id/history", HistoryResponse.serializer())
    suspend fun logs(id: String): LogsResponse = get("/api/projects/$id/logs", LogsResponse.serializer())
    suspend fun redeploy(id: String): RedeployResponse = send("POST", "/api/projects/$id/redeploy", RedeployResponse.serializer())

    // ---------- Appels génériques (gestion des projets, administration) ----------

    /** Lecture d'une ressource JSON ; query est ajouté à l'adresse (déjà encodé par l'appelant via q()) */
    suspend fun getJson(path: String): JsonObject = call("GET", path).obj

    /** Écriture JSON (POST, PUT, PATCH, DELETE) : la réponse peut être vide (204) */
    suspend fun call(method: String, path: String, body: JsonElement? = null): JsonElement {
        val payload = if (method == "GET") null else (body?.toString() ?: "{}").toRequestBody("application/json".toMediaType())
        val text = execute(Request.Builder().url(baseUrl + path).method(method, payload).build())
        if (text.isBlank()) return JsonNull
        return runCatching { json.parseToJsonElement(text) }.getOrDefault(JsonNull)
    }

    /** Envoi de fichiers (archive d'un projet, fichier d'un bucket) : délais longs, le corps est lu en flux */
    suspend fun upload(request: Request): String {
        val long = client.newBuilder().writeTimeout(5, TimeUnit.MINUTES).readTimeout(5, TimeUnit.MINUTES).build()
        return suspendCancellableCoroutine { cont ->
            val call = long.newCall(request)
            cont.invokeOnCancellation { call.cancel() }
            call.enqueue(object : Callback {
                override fun onFailure(call: Call, e: IOException) {
                    if (cont.isActive) cont.resumeWithException(ApiException(0, "The upload was interrupted. Check your connection."))
                }
                override fun onResponse(call: Call, response: Response) {
                    response.use {
                        val text = runCatching { it.body?.string().orEmpty() }.getOrDefault("")
                        if (!cont.isActive) return
                        if (it.isSuccessful) cont.resume(text) else cont.resumeWithException(ApiException(it.code, messageOf(text, it.code)))
                    }
                }
            })
        }
    }

    fun multipartRequest(path: String, config: JsonObject?, archive: RequestBody, archiveName: String): Request {
        val body = MultipartBody.Builder().setType(MultipartBody.FORM)
        if (config != null) body.addFormDataPart("config", config.toString())
        body.addFormDataPart("archive", archiveName, archive)
        return Request.Builder().url(baseUrl + path).post(body.build()).build()
    }

    fun putFileRequest(path: String, body: RequestBody): Request = Request.Builder().url(baseUrl + path).put(body).build()

    fun parse(text: String): JsonElement = runCatching { json.parseToJsonElement(text) }.getOrDefault(JsonNull)

    /** Vérifie un jeton saisi avant de le garder : renvoie le compte, ou lève ApiException */
    suspend fun whoamiWith(secret: String): Whoami {
        val request = Request.Builder().url(baseUrl + "/api/cli/whoami").header("Authorization", "Bearer $secret").build()
        return json.decodeFromString(Whoami.serializer(), execute(request))
    }

    private suspend fun executeBinary(request: Request): ByteArray = suspendCancellableCoroutine { cont ->
        val call = client.newCall(request)
        cont.invokeOnCancellation { call.cancel() }
        call.enqueue(object : Callback {
            override fun onFailure(call: Call, e: IOException) {
                if (cont.isActive) cont.resumeWithException(ApiException(0, "Can't reach Deplay. Check your connection."))
            }

            override fun onResponse(call: Call, response: Response) {
                response.use {
                    if (!it.isSuccessful) {
                        val text = runCatching { it.body?.string().orEmpty() }.getOrDefault("")
                        if (cont.isActive) cont.resumeWithException(ApiException(it.code, messageOf(text, it.code)))
                        return
                    }
                    val body = runCatching { it.body?.bytes() ?: ByteArray(0) }.getOrDefault(ByteArray(0))
                    if (cont.isActive) cont.resume(body)
                }
            }
        })
    }

    private suspend fun <T> get(path: String, serializer: KSerializer<T>): T =
        json.decodeFromString(serializer, execute(Request.Builder().url(baseUrl + path).build()))

    private suspend fun <T> send(method: String, path: String, serializer: KSerializer<T>): T {
        val body = "{}".toRequestBody("application/json".toMediaType())
        return json.decodeFromString(serializer, execute(Request.Builder().url(baseUrl + path).method(method, body).build()))
    }

    private suspend fun execute(request: Request): String = suspendCancellableCoroutine { cont ->
        val call = client.newCall(request)
        cont.invokeOnCancellation { call.cancel() }
        call.enqueue(object : Callback {
            override fun onFailure(call: Call, e: IOException) {
                if (cont.isActive) cont.resumeWithException(ApiException(0, "Can't reach Deplay. Check your connection."))
            }

            override fun onResponse(call: Call, response: Response) {
                response.use {
                    val text = try { it.body?.string().orEmpty() } catch (e: IOException) {
                        if (cont.isActive) cont.resumeWithException(ApiException(0, "Can't reach Deplay. Check your connection."))
                        return
                    }
                    if (!cont.isActive) return
                    if (it.isSuccessful) cont.resume(text) else cont.resumeWithException(ApiException(it.code, messageOf(text, it.code)))
                }
            }
        })
    }

    // Nitro répond { statusCode, statusMessage, message, data } ; on garde le texte du serveur quand il y en a un
    private fun messageOf(body: String, code: Int): String {
        val parsed = runCatching { json.parseToJsonElement(body) as? JsonObject }.getOrNull()
        val text = (parsed?.get("statusMessage") as? JsonPrimitive)?.contentOrNull
            ?: (parsed?.get("message") as? JsonPrimitive)?.contentOrNull
        if (!text.isNullOrBlank()) return text
        return when (code) {
            401 -> "This token is invalid or was revoked."
            403 -> "You don't have access to this."
            404 -> "Not found."
            429 -> "Too many requests. Try again in a moment."
            in 500..599 -> "Deplay had a problem. Try again shortly."
            else -> "Something went wrong ($code)."
        }
    }
}
