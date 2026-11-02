# Deplay for Android

Native app (Kotlin, Jetpack Compose) for the Deplay platform: overview with health and traffic, projects, deployments,
build logs, redeploy. It talks to the same API as the web console and the CLI, with an **API token** (`dpl_…`) created in
Settings → CLI tokens. No server change is needed.

- Package `site.fabrich.ondeplay`, minSdk 26, targetSdk 35. Dark only, same tokens as `assets/css/main.css`.
- The token is stored with `EncryptedSharedPreferences` (Android Keystore) and only ever sent to `ondeplay.fabrich.site`.
- A token revoked in Settings signs the app out on the next request.
- Read and redeploy only: tokens cannot manage tokens, and the app does not show environment variable values.

## Build

Needs JDK 17 and the Android SDK (`ANDROID_HOME`, platform 35, build-tools).

```sh
cd android
./gradlew assembleRelease        # app/build/outputs/apk/release/app-release.apk (signed)
./gradlew assembleDebug          # debug build, talks to the mock server below
```

Install on a phone: `adb install -r app/build/outputs/apk/release/app-release.apk`, or send the APK and allow
"install unknown apps".

## Signing key (do not lose it)

`app/build.gradle` reads `android/keystore.properties` (`storeFile`, `storePassword`, `keyAlias`, `keyPassword`).
Both it and the `.jks` are git-ignored. **Back them up**: an update can only be installed over an earlier version if it is
signed with the same key. Without `keystore.properties` the release APK is built unsigned.

To create a key: `keytool -genkeypair -keystore deplay-release.jks -alias deplay -keyalg RSA -keysize 2048 -validity 10000`.

## Develop without an account

`node dev/mock-api.mjs` serves fake data on `:8787`; the debug build reaches it at `http://10.0.2.2:8787` from the emulator
(token `dpl_demo…`). The release build has no cleartext traffic and no mock address.

## Layout

`data/` API client and models · `state/` loaders and view models (30 s refresh while the app is visible) ·
`ui/components/` shared pieces (cards, charts, pills) · `ui/screens/` one file per screen · `ui/Navigation.kt` tabs and routes.

## Gestion complète depuis le téléphone (1.0.7)

- **Créer** : site, service web (GitHub ou ZIP du téléphone, contrôle du dépôt comme sur le web) et bucket.
- **Gérer un projet** : variables d'environnement, domaines (enregistrements DNS à copier), tâches planifiées, branche et déploiement à chaque push, nouvelle version par ZIP, restauration d'une version, disponibilité 24 h, suppression (nom à retaper), fichiers d'un bucket (envoi, téléchargement, liens publics, dossiers).
- **Compte** : usage et notifications.
- **Administration** (jeton d'administration seulement : cocher « Administration » en créant le jeton sur le web, valable 30 jours) : vue d'ensemble, comptes, projets, déploiements, conteneurs, sécurité, journal d'audit, pauses et annonce, versions de l'app.
- L'écran de connexion contient un GIF explicatif (`res/raw/login_steps.gif`, dessiné, pas une capture d'écran).
