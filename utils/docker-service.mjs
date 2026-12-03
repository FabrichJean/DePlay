// Lecture d'un Dockerfile et règles des web services Docker, partagées par l'application (API, analyse) et le worker.
// Module pur : aucun accès disque ni réseau.

/** Port vers lequel Deplay envoie le trafic quand ni le projet ni l'image n'en indiquent un */
export const DEFAULT_CONTAINER_PORT = 8080

/** Dossier persistant monté dans chaque conteneur Docker (compté dans le stockage du compte) */
export const DATA_MOUNT = '/data'

/** Registres publics : une image d'un autre registre demande en général une connexion, que Deplay ne fait pas */
export const PUBLIC_REGISTRIES = ['docker.io', 'index.docker.io', 'registry-1.docker.io', 'ghcr.io', 'quay.io', 'mcr.microsoft.com', 'public.ecr.aws', 'gcr.io', 'registry.gitlab.com', 'registry.k8s.io', 'cgr.dev']

/**
 * Chemin du Dockerfile, relatif au dossier racine du projet. Renvoie le chemin nettoyé, ou null s'il n'est pas acceptable
 * (absolu, remonte avec .., caractères inattendus).
 * @param {unknown} value
 */
export function normalizeDockerfilePath(value) {
  const raw = String(value ?? '').trim().replace(/\\/g, '/')
  if (!raw) return 'Dockerfile'
  if (raw.length > 200 || raw.startsWith('/') || /[^A-Za-z0-9._/-]/.test(raw)) return null
  const clean = raw.replace(/^(\.\/)+/, '').replace(/\/+/g, '/').replace(/\/$/, '')
  if (!clean || clean.split('/').some((part) => part === '..' || part === '.' || part === '')) return null
  return clean
}

/**
 * Port du conteneur saisi par l'utilisateur : vide = automatique (null), sinon un entier de 1 à 65535.
 * Renvoie undefined si la valeur n'est pas valide.
 * @param {unknown} value
 */
export function normalizeContainerPort(value) {
  if (value === null || value === undefined || String(value).trim() === '') return null
  const text = String(value).trim()
  if (!/^\d{1,5}$/.test(text)) return undefined
  const port = Number(text)
  return port >= 1 && port <= 65535 ? port : undefined
}

/**
 * Instructions d'un Dockerfile : lignes de continuation jointes, commentaires et directives retirés.
 * @param {string} text
 * @returns {{ instruction: string, args: string, line: number }[]}
 */
export function parseDockerfile(text) {
  const source = String(text ?? '').replace(/\r\n?/g, '\n')
  // Caractère d'échappement : « \ » par défaut, « ` » si la directive escape le demande (Dockerfiles Windows)
  const escape = /^\s*#\s*escape\s*=\s*`/im.test(source.split('\n').slice(0, 5).join('\n')) ? '`' : '\\'
  const out = []
  let buffer = ''
  let start = 0
  const lines = source.split('\n')
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]
    const trimmed = line.trim()
    if (!buffer && (!trimmed || trimmed.startsWith('#'))) continue
    if (buffer && trimmed.startsWith('#')) continue
    if (!buffer) start = index + 1
    if (trimmed.endsWith(escape) && !/<<-?\s*\w+\s*$/.test(trimmed)) {
      buffer += `${trimmed.slice(0, -1)} `
      continue
    }
    buffer += trimmed
    // Heredoc (RUN <<EOF … EOF) : son contenu n'est pas fait d'instructions
    const heredoc = /<<-?\s*["']?([A-Za-z_][A-Za-z0-9_]*)["']?/.exec(trimmed)
    if (heredoc) {
      while (index + 1 < lines.length && lines[index + 1].trim() !== heredoc[1]) index++
      index++
    }
    const match = /^([A-Za-z]+)\s*(.*)$/s.exec(buffer)
    if (match) out.push({ instruction: match[1].toUpperCase(), args: match[2].trim(), line: start })
    buffer = ''
  }
  if (buffer) {
    const match = /^([A-Za-z]+)\s*(.*)$/s.exec(buffer)
    if (match) out.push({ instruction: match[1].toUpperCase(), args: match[2].trim(), line: start })
  }
  return out
}

/**
 * Informations utiles d'un Dockerfile pour Deplay.
 * @param {string} text
 */
export function describeDockerfile(text) {
  const instructions = parseDockerfile(text)
  const stages = []
  const stageNames = new Set()
  const exposed = []
  const args = []
  const volumes = []
  let cmd = null
  let entrypoint = null
  let user = null
  const platforms = []

  for (const { instruction, args: rest } of instructions) {
    if (instruction === 'FROM') {
      const parts = rest.split(/\s+/)
      const flags = parts.filter((part) => part.startsWith('--'))
      const words = parts.filter((part) => !part.startsWith('--'))
      const image = words[0] ?? ''
      const alias = words[1]?.toLowerCase() === 'as' ? words[2] ?? '' : ''
      const platform = flags.find((flag) => flag.startsWith('--platform='))?.slice('--platform='.length) ?? ''
      if (platform) platforms.push(platform)
      stages.push({ image, alias, platform, fromStage: stageNames.has(image.toLowerCase()) })
      if (alias) stageNames.add(alias.toLowerCase())
      // CMD, ENTRYPOINT, EXPOSE et USER valent pour l'étape finale seulement
      exposed.length = 0
      cmd = null
      entrypoint = null
      user = null
      volumes.length = 0
    } else if (instruction === 'EXPOSE') {
      for (const item of rest.split(/\s+/).filter(Boolean)) {
        const [port, protocol = 'tcp'] = item.split('/')
        if (protocol.toLowerCase() !== 'tcp') continue
        if (/^\d{1,5}$/.test(port)) exposed.push(Number(port))
        else exposed.push(port)
      }
    } else if (instruction === 'ARG') {
      // « ARG A B=1 » déclare plusieurs arguments
      for (const item of rest.split(/\s+/).filter(Boolean)) {
        const [name, value] = item.split('=')
        if (name && /^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) args.push({ name, hasDefault: value !== undefined, stage: stages.length })
      }
    } else if (instruction === 'CMD') cmd = rest
    else if (instruction === 'ENTRYPOINT') entrypoint = rest
    else if (instruction === 'USER') user = rest
    else if (instruction === 'VOLUME') volumes.push(rest)
  }

  const final = stages[stages.length - 1] ?? null
  return {
    instructions,
    stages,
    baseImages: stages.filter((stage) => !stage.fromStage && stage.image && stage.image.toLowerCase() !== 'scratch' && !stage.image.startsWith('$')).map((stage) => stage.image),
    finalImage: final?.image ?? '',
    exposed: [...new Set(exposed)],
    args,
    cmd,
    entrypoint,
    user,
    volumes: [...volumes],
    platforms,
    copiesEverything: instructions.some(({ instruction, args: rest }) => (instruction === 'COPY' || instruction === 'ADD') && !/--from=/.test(rest) && /(^|\s)\.\/?\s+\S+$/.test(rest.replace(/--\S+\s*/g, ''))),
  }
}

/**
 * Registre d'une référence d'image (« node:22 » → docker.io, « ghcr.io/org/app » → ghcr.io).
 * @param {string} image
 */
export function registryOf(image) {
  const ref = String(image ?? '').trim()
  const first = ref.split('/')[0]
  if (ref.includes('/') && (first.includes('.') || first.includes(':') || first === 'localhost')) return first.toLowerCase()
  return 'docker.io'
}

/**
 * Port sur lequel le conteneur écoute : celui du projet, sinon le seul port TCP exposé par l'image, sinon le port par défaut.
 * @param {number|null|undefined} configured
 * @param {(number|string)[]} exposed  ports exposés (EXPOSE du Dockerfile, ou Config.ExposedPorts de l'image)
 */
export function resolveContainerPort(configured, exposed = []) {
  if (configured) return { port: configured, source: 'project' }
  const numeric = exposed.map((item) => Number(String(item).split('/')[0])).filter((port) => Number.isInteger(port) && port > 0 && port <= 65535)
  const unique = [...new Set(numeric)]
  if (unique.length === 1) return { port: unique[0], source: 'image' }
  if (unique.length > 1) return { port: unique[0], source: 'image-first', candidates: unique }
  return { port: DEFAULT_CONTAINER_PORT, source: 'default' }
}

/**
 * Taille affichée par docker/podman (« 14.4kB », « 1.2GB », « 512B ») en octets. Unités décimales, comme ces outils.
 * Renvoie null si la valeur est illisible.
 * @param {string} text
 */
export function parseHumanSize(text) {
  const match = /^\s*([\d.]+)\s*([kKmMgGtT]?i?)[bB]?\b/.exec(String(text ?? ''))
  if (!match) return null
  const value = Number(match[1])
  if (!Number.isFinite(value)) return null
  const unit = match[2].toLowerCase()
  const base = unit.endsWith('i') ? 1024 : 1000
  const power = { '': 0, k: 1, ki: 1, m: 2, mi: 2, g: 3, gi: 3, t: 4, ti: 4 }[unit]
  return power === undefined ? null : Math.round(value * base ** power)
}
