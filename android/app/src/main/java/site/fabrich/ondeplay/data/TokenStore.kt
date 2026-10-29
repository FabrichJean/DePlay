package site.fabrich.ondeplay.data

import android.content.Context
import android.content.SharedPreferences
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey

/** Garde le jeton chiffré (clé dans l'Android Keystore). Si le chiffrement est indisponible, le jeton n'est pas écrit du tout. */
class TokenStore(context: Context) {
    private val prefs: SharedPreferences? = runCatching {
        val key = MasterKey.Builder(context).setKeyScheme(MasterKey.KeyScheme.AES256_GCM).build()
        EncryptedSharedPreferences.create(
            context, "deplay_session", key,
            EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
            EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM,
        )
    }.getOrNull()

    fun read(): String? = runCatching { prefs?.getString("token", null) }.getOrNull()

    fun write(token: String) {
        runCatching { prefs?.edit()?.putString("token", token)?.apply() }
    }

    fun clear() {
        runCatching { prefs?.edit()?.clear()?.apply() }
    }
}
