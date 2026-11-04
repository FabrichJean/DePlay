package site.fabrich.ondeplay

import android.app.Application
import coil.ImageLoader
import kotlinx.coroutines.flow.MutableSharedFlow
import site.fabrich.ondeplay.data.Api
import site.fabrich.ondeplay.data.TokenStore

enum class ToastKind { Info, Success, Error }
data class Toast(val message: String, val kind: ToastKind = ToastKind.Info)

class App : Application() {
    lateinit var store: TokenStore
        private set
    lateinit var api: Api
        private set

    /** Jeton en mémoire : lu une fois au démarrage, puis tenu à jour par la connexion et la déconnexion */
    @Volatile var token: String? = null

    /** Miniatures des projets : même client HTTP que l'API (le jeton ne part que vers Deplay) */
    val images: ImageLoader by lazy { ImageLoader.Builder(this).okHttpClient { api.client }.crossfade(250).build() }

    val toasts = MutableSharedFlow<Toast>(extraBufferCapacity = 4)

    override fun onCreate() {
        super.onCreate()
        site.fabrich.ondeplay.ui.Prefs.load(this)
        store = TokenStore(this)
        token = store.read()
        api = Api(BuildConfig.BASE_URL) { token }
    }
}
