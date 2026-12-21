// Variables d'environnement d'un projet données à un conteneur, sans passer par l'environnement des processus de l'hôte.
//
// « docker run -e CLE » lit la valeur dans l'environnement de la commande docker/podman. Mettre là les variables d'un projet
// donnerait à l'utilisateur la main sur des processus de l'hôte : Podman lit CONTAINERS_CONF (un fichier qui peut monter un dossier
// de l'hôte dans le conteneur), BUILDAH_ISOLATION, REGISTRY_AUTH_FILE… ; la glibc lit GCONV_PATH, LD_* ; Python lit PYTHONPATH.
// Les valeurs passent donc par un fichier privé (--env-file), lu par Podman au démarrage puis supprimé.
// Ce format ne permet pas les valeurs sur plusieurs lignes (clés PEM…) : celles-là passent encore par l'environnement de la
// commande, mais seulement si leur nom n'est lu par aucun outil de l'hôte (liste ci-dessous).
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { chmod, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Noms lus par les processus de l'hôte (podman, conmon, crun, glibc, interpréteurs) : jamais dans leur environnement
export const HOST_ENV_DENYLIST = /^(LD_|GCONV_PATH$|LOCPATH$|NLSPATH$|HOSTALIASES$|RES_OPTIONS$|LOCALDOMAIN$|MALLOC_|GLIBC_|TZDIR$|PYTHON|PERL|RUBY|NODE_|BASH_ENV$|ENV$|SHELLOPTS$|BASHOPTS$|PS4$|IFS$|CDPATH$|GLOBIGNORE$|CONTAINERS?_|_CONTAINERS|BUILDAH|PODMAN|DOCKER|REGISTRY|STORAGE_|XDG_|TMPDIR$|GO[A-Z0-9_]*$|SSL_|OPENSSL|CURL_|NOTIFY_SOCKET$|LISTEN_|CRUN|RUNC|OCI_|CNI_|NETAVARK|AARDVARK|DBUS_|SYSTEMD_|.*_PROXY$|.*_proxy$)/

const KEY = /^[A-Za-z_][A-Za-z0-9_]*$/

// Pas /tmp : le serveur de shell a un /tmp privé (PrivateTmp) que Podman rootless, resté dans son propre espace de montage,
// ne voit pas (« parsing file …: no such file »). XDG_RUNTIME_DIR (/run/user/<uid>) est privé et vu par les deux.
const envFileRoot = () => process.env.XDG_RUNTIME_DIR || tmpdir()

/**
 * Sépare les variables : celles du fichier (une ligne chacune) et celles qui restent dans l'environnement de la commande.
 * @param {Record<string, string>} env
 */
export function splitContainerEnv(env) {
  const lines = []
  const passthrough = {}
  const dropped = []
  for (const [key, raw] of Object.entries(env ?? {})) {
    if (!KEY.test(key)) { dropped.push(key); continue }
    const value = String(raw ?? '')
    if (value.includes('\0')) { dropped.push(key); continue }
    if (/[\r\n]/.test(value)) {
      if (HOST_ENV_DENYLIST.test(key)) dropped.push(key)
      else passthrough[key] = value
    } else lines.push(`${key}=${value}`)
  }
  return { lines, passthrough, dropped }
}

/**
 * Prépare les arguments docker/podman (run, exec) pour ces variables.
 * Renvoie `args` à ajouter à la commande, `env` à fusionner dans l'environnement de la commande (valeurs multi-lignes autorisées),
 * `dropped` (noms ignorés) et `cleanup()` à appeler une fois le conteneur démarré.
 * @param {Record<string, string>} env
 */
export async function containerEnv(env) {
  const { lines, passthrough, dropped } = splitContainerEnv(env)
  let dir = ''
  const args = []
  if (lines.length) {
    dir = await mkdtemp(join(envFileRoot(), 'deplay-env-'))
    await chmod(dir, 0o700)
    const file = join(dir, 'env')
    await writeFile(file, `${lines.join('\n')}\n`, { mode: 0o600 })
    args.push('--env-file', file)
  }
  for (const key of Object.keys(passthrough)) args.push('-e', key)
  return {
    args,
    env: passthrough,
    dropped,
    cleanup: async () => { if (dir) await rm(dir, { recursive: true, force: true }).catch(() => {}) },
  }
}

/** Même chose, synchrone (création d'un onglet de shell). `cleanup()` est synchrone aussi. */
export function containerEnvSync(env) {
  const { lines, passthrough, dropped } = splitContainerEnv(env)
  let dir = ''
  const args = []
  if (lines.length) {
    dir = mkdtempSync(join(envFileRoot(), 'deplay-env-'))
    chmodSync(dir, 0o700)
    const file = join(dir, 'env')
    writeFileSync(file, `${lines.join('\n')}\n`, { mode: 0o600 })
    args.push('--env-file', file)
  }
  for (const key of Object.keys(passthrough)) args.push('-e', key)
  return {
    args,
    env: passthrough,
    dropped,
    cleanup: () => { if (dir) { try { rmSync(dir, { recursive: true, force: true }) } catch { /* déjà supprimé */ } dir = '' } },
  }
}
