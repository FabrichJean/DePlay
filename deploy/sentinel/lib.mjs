// Règles de détection de la sentinelle de sécurité : fonctions pures (aucun accès disque ni réseau), testées sur des journaux réels.
// Ce fichier est exécuté en root par sentinel.mjs : il vit dans deploy/ (propriété de root, jamais modifiable par l'utilisateur deplay)
// et n'importe rien d'extérieur à Node.
//
// Un « constat » : { kind, severity, title, detail, subject, fingerprint, count, source, data }
//   severity : critical > high > medium > low > info
//   fingerprint : identifie le fait ; l'application regroupe les constats de même empreinte et additionne `count`.

export const SEVERITIES = ['info', 'low', 'medium', 'high', 'critical']

export function finding(source, kind, severity, title, detail, subject, fingerprint, extra = {}) {
  return { source, kind, severity, title, detail, subject: String(subject ?? ''), fingerprint, count: extra.count ?? 1, data: extra.data ?? {} }
}

const day = (ms) => new Date(ms).toISOString().slice(0, 10)
const hour = (ms) => new Date(ms).toISOString().slice(0, 13)

// ───────────── journal d'authentification (sshd, sudo, comptes) ─────────────

const IP = '(\\d{1,3}(?:\\.\\d{1,3}){3}|[0-9a-fA-F:]{3,45})'
const RE = {
  invalid: new RegExp(`Invalid user (\\S*) from ${IP}`),
  authClosed: new RegExp(`Connection closed by authenticating user (\\S+) ${IP} port \\d+`),
  failed: new RegExp(`Failed (\\S+) for (invalid user )?(\\S+) from ${IP} port`),
  accepted: new RegExp(`Accepted (\\S+) for (\\S+) from ${IP} port \\d+ ssh2(?:: (\\S+) (SHA256:\\S+))?`),
  maxAuth: new RegExp(`maximum authentication attempts exceeded for (?:invalid user )?(\\S+) from ${IP}`),
  newUser: /new user: name=([^,\s]+)/,
  addGroup: /add '([^']+)' to (?:shadow )?group '([^']+)'/,
  sudoFail: /sudo:\s+(\S+) : (?:\d+ incorrect password attempts|command not allowed|user NOT in sudoers)/,
  sudoAuthFail: /sudo: pam_unix\(sudo:auth\): authentication failure.*? user=(\S+)/,
  suFail: /su: (?:pam_unix\(su(?:-l)?:auth\): authentication failure|FAILED SU).*?(?:user=(\S+)|\(to (\S+)\))?/,
  sudoRun: /sudo:\s+(\S+) : .*?USER=(\S+) ; COMMAND=(.*)$/,
}
const SENSITIVE_USERS = new Set(['root', 'ubuntu', 'deplay', 'admin', 'administrator'])

/** Une ligne de journal → fait normalisé, ou null si elle ne nous concerne pas */
export function parseAuthLine(line) {
  let m
  const at = Date.parse(line.slice(0, 32)) || null
  if ((m = RE.accepted.exec(line))) return { type: 'accepted', method: m[1], user: m[2], ip: m[3], keyType: m[4] ?? '', fp: m[5] ?? '', at }
  if ((m = RE.invalid.exec(line))) return { type: 'failure', how: 'invalid-user', user: m[1], ip: m[2], at }
  if ((m = RE.authClosed.exec(line))) return { type: 'failure', how: 'auth-closed', user: m[1], ip: m[2], at }
  if ((m = RE.failed.exec(line)) && !m[2]) return { type: 'failure', how: `failed-${m[1]}`, user: m[3], ip: m[4], at }
  if ((m = RE.maxAuth.exec(line))) return { type: 'maxauth', user: m[1], ip: m[2], at }
  if ((m = RE.newUser.exec(line)) && /useradd/.test(line)) return { type: 'new-user', user: m[1], at }
  if ((m = RE.addGroup.exec(line)) && /(usermod|useradd|gpasswd|adduser)/.test(line)) return { type: 'group-add', user: m[1], group: m[2], at }
  if ((m = RE.sudoFail.exec(line))) return { type: 'sudo-fail', user: m[1], at }
  if ((m = RE.sudoAuthFail.exec(line))) return { type: 'sudo-fail', user: m[1], at }
  if (/\bsu: .*(FAILED SU|authentication failure)/.test(line)) return { type: 'su-fail', at }
  if ((m = RE.sudoRun.exec(line))) return { type: 'sudo-run', user: m[1], target: m[2], command: m[3].slice(0, 200), at }
  return null
}

/**
 * Suit les connexions SSH et l'usage des droits. `known` : adresses et clés déjà vues (apprises sur l'historique au premier démarrage).
 * `feed` renvoie les constats immédiats ; `flush` renvoie les constats agrégés (force brute) avec le nombre de nouvelles tentatives.
 */
export class AuthMonitor {
  constructor({ knownIps = [], knownKeys = [], now = () => Date.now(), learning = false } = {}) {
    this.knownIps = new Set(knownIps)
    this.knownKeys = new Set(knownKeys)
    this.now = now
    this.learning = learning
    this.byIp = new Map() // ip → { total, pending, users: Set, day, recent: [timestamps] }
  }

  state() { return { knownIps: [...this.knownIps].slice(-500), knownKeys: [...this.knownKeys].slice(-200) } }

  feed(line) {
    const fact = parseAuthLine(line)
    if (!fact) return []
    const out = []
    const at = fact.at ?? this.now()
    if (fact.type === 'failure' || fact.type === 'maxauth') {
      if (fact.type === 'maxauth') return out
      const entry = this.byIp.get(fact.ip) ?? { total: 0, pending: 0, users: new Set(), day: day(at), recent: [] }
      if (entry.day !== day(at)) { entry.total = 0; entry.day = day(at); entry.users.clear() }
      entry.total++
      entry.pending++
      if (entry.users.size < 30 || SENSITIVE_USERS.has(String(fact.user).toLowerCase())) entry.users.add(fact.user)
      entry.recent.push(at)
      if (entry.recent.length > 200) entry.recent.splice(0, entry.recent.length - 200)
      this.byIp.set(fact.ip, entry)
      return out
    }
    if (fact.type === 'accepted') {
      const ipNew = !this.knownIps.has(fact.ip)
      const keyNew = Boolean(fact.fp) && !this.knownKeys.has(fact.fp)
      const prior = this.byIp.get(fact.ip)
      const failuresBefore = prior ? prior.recent.filter((time) => at - time < 3_600_000).length : 0
      if (!this.learning) {
        if (fact.method !== 'publickey') {
          out.push(finding('host', 'ssh.login.password', 'high', `SSH login with ${fact.method} for ${fact.user}`, `${fact.user} logged in from ${fact.ip} without a key. Password logins are meant to be disabled on this server.`, fact.ip, `ssh.login.password:${fact.user}:${fact.ip}:${day(at)}`, { data: { user: fact.user, ip: fact.ip, method: fact.method } }))
        }
        if (failuresBefore >= 10) {
          out.push(finding('host', 'ssh.login.after-bruteforce', 'critical', `SSH login from ${fact.ip} after ${failuresBefore} failed attempts`, `${fact.user} logged in from ${fact.ip}, which failed ${failuresBefore} times in the previous hour. Treat the account as compromised until proven otherwise.`, fact.ip, `ssh.login.after-bruteforce:${fact.ip}:${day(at)}`, { data: { user: fact.user, ip: fact.ip, failures: failuresBefore } }))
        }
        if (keyNew) {
          out.push(finding('host', 'ssh.login.new-key', 'high', `SSH login with a key never seen before (${fact.user})`, `${fact.keyType} ${fact.fp} from ${fact.ip}. Either a key was added to authorized_keys, or a different key was stolen.`, fact.fp, `ssh.login.new-key:${fact.fp}`, { data: { user: fact.user, ip: fact.ip, fp: fact.fp } }))
        } else if (ipNew) {
          out.push(finding('host', 'ssh.login.new-ip', SENSITIVE_USERS.has(fact.user) ? 'medium' : 'high', `SSH login from a new address (${fact.user})`, `${fact.user} logged in from ${fact.ip}, an address never seen on this server. If this is you on a new network, ignore it.`, fact.ip, `ssh.login.new-ip:${fact.ip}`, { data: { user: fact.user, ip: fact.ip, fp: fact.fp } }))
        }
      }
      this.knownIps.add(fact.ip)
      if (fact.fp) this.knownKeys.add(fact.fp)
      return out
    }
    if (this.learning) return out
    if (fact.type === 'new-user') out.push(finding('host', 'user.created', 'high', `A system account was created: ${fact.user}`, 'A new user appeared on the server. If you did not create it, the server may be compromised.', fact.user, `user.created:${fact.user}:${day(at)}`, { data: { user: fact.user } }))
    else if (fact.type === 'group-add' && /^(sudo|admin|wheel|docker|root|adm|shadow|disk)$/.test(fact.group)) {
      out.push(finding('host', 'user.privilege', 'high', `${fact.user} was added to the group “${fact.group}”`, `Membership of ${fact.group} gives administrative rights (${fact.group === 'docker' ? 'docker is equivalent to root' : 'sudo or log access'}).`, fact.user, `user.privilege:${fact.user}:${fact.group}:${day(at)}`, { data: { user: fact.user, group: fact.group } }))
    } else if (fact.type === 'sudo-fail') {
      out.push(finding('host', 'sudo.failure', 'medium', `Refused sudo for ${fact.user}`, 'An account tried to gain root with a wrong password or without permission.', fact.user, `sudo.failure:${fact.user}:${hour(at)}`, { data: { user: fact.user } }))
    } else if (fact.type === 'su-fail') {
      out.push(finding('host', 'su.failure', 'medium', 'Failed attempt to switch user (su)', 'Someone tried to become another user and failed.', '', `su.failure:${hour(at)}`))
    } else if (fact.type === 'sudo-run' && !['deplay', 'root', 'ubuntu'].includes(fact.user)) {
      out.push(finding('host', 'sudo.unexpected-user', 'high', `${fact.user} used sudo`, `Command: ${fact.command}`, fact.user, `sudo.unexpected-user:${fact.user}:${day(at)}`, { data: { user: fact.user, command: fact.command } }))
    }
    return out
  }

  /** Constats agrégés des tentatives depuis le dernier appel (le nombre est le delta : l'application additionne) */
  flush(minAttempts = 20) {
    const out = []
    const now = this.now()
    for (const [ip, entry] of this.byIp) {
      if (entry.pending > 0 && entry.total >= minAttempts) {
        const users = [...entry.users]
        const targeted = users.filter((user) => SENSITIVE_USERS.has(user.toLowerCase()))
        const severity = entry.total >= 500 ? 'medium' : 'low'
        out.push(finding('host', 'ssh.bruteforce', severity, `SSH password guessing from ${ip}`, `${entry.total} failed attempts today as: ${users.slice(0, 8).join(', ')}${users.length > 8 ? '…' : ''}${targeted.length ? ` (includes real accounts: ${targeted.join(', ')})` : ''}. Password login is disabled, so these cannot succeed, but the address is hostile.`, ip, `ssh.bruteforce:${ip}:${entry.day}`, { count: entry.pending, data: { ip, total: entry.total, users: users.slice(0, 20) } }))
        entry.pending = 0
      }
      if (entry.recent.length && now - entry.recent[entry.recent.length - 1] > 3 * 3_600_000 && entry.pending === 0) this.byIp.delete(ip)
    }
    return out
  }
}

// ───────────── journaux d'accès nginx ─────────────

export const FLOOD_PER_MINUTE = 900
const ACCESS = /^(\S+) \S+ \S+ \[([^\]]+)\] "([^"]*)" (\d{3}) (\d+|-) "([^"]*)" "([^"]*)"/
const MONTHS = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 }

export function parseAccessLine(line) {
  const m = ACCESS.exec(line)
  if (!m) return null
  const time = /^(\d+)\/(\w+)\/(\d+):(\d+):(\d+):(\d+) ([+-])(\d\d)(\d\d)$/.exec(m[2])
  let at = null
  if (time) {
    const offset = (time[7] === '-' ? -1 : 1) * (Number(time[8]) * 60 + Number(time[9]))
    at = Date.UTC(Number(time[3]), MONTHS[time[2]] ?? 0, Number(time[1]), Number(time[4]), Number(time[5]), Number(time[6])) - offset * 60_000
  }
  const request = /^([A-Z]+) (\S+)/.exec(m[3])
  return { ip: m[1], at, method: request?.[1] ?? '', path: request?.[2] ?? '', raw: m[3], status: Number(m[4]), bytes: m[5] === '-' ? 0 : Number(m[5]), referer: m[6], ua: m[7] }
}

function decode(value) {
  let text = value
  for (let i = 0; i < 2; i++) { try { text = decodeURIComponent(text) } catch { break } }
  return text.toLowerCase()
}

// Chemins que seul un scanneur demande : fichiers de configuration, panneaux d'administration, CMS absents
const PROBE = [
  /\/\.env(?:[.\w-]*)?(?:$|[?#])/, /\/\.git(?:\/|$)/, /\/\.svn\//, /\/\.hg\//, /\/\.aws\//, /\/\.ssh\//, /\/\.ds_store/, /\/\.htpasswd/, /\/\.well-known\/(?!acme-challenge|security\.txt|apple|assetlinks|change-password|webfinger|openid)/,
  /\/wp-(?:login|admin|content|includes|json)/, /\/xmlrpc\.php/, /\/wordpress\//, /\/phpmyadmin/, /\/pma\//, /\/myadmin/, /\/adminer/, /\/mysql\//,
  /\/vendor\/phpunit/, /\/cgi-bin\//, /\/actuator(?:\/|$)/, /\/server-status/, /\/manager\/html/, /\/jmx-console/, /\/solr\//, /\/jenkins/, /\/_ignition/, /\/telescope\//, /\/\.vscode\//,
  /\/id_rsa/, /\/(?:backup|dump|database|db|site|www)\.(?:sql|zip|tar|tar\.gz|gz|bak|7z|rar)$/, /\/(?:config|configuration|settings|credentials)\.(?:php|json|ya?ml|inc|bak|old|txt)(?:$|\?)/, /\/phpinfo\.php/, /\/info\.php/,
  /\/boaform\//, /\/hnap1/, /\/owa\/auth/, /\/ecp\//, /\/remote\/login/, /\/api\/v\d+\/pods/, /\/\+cscoe\+/, /\/vpn\//, /\/ssi\.cgi/, /\/shell\?/, /\/\.\.;\//,
]
const SENSITIVE_FILE = /\/(?:\.env(?:[.\w-]*)?|\.git\/(?:config|head)|\.aws\/credentials|\.ssh\/id_rsa|id_rsa|\.htpasswd|wp-config\.php(?:\.\w+)?|database\.sql|dump\.sql|backup\.(?:sql|zip|tar\.gz))(?:$|\?)/
const EXPLOIT = [
  ['path traversal', /(?:\.\.\/|\.\.\\|%2e%2e)[\s\S]*?(?:etc\/passwd|win\.ini|boot\.ini|\.\.\/\.\.)|\/etc\/(?:passwd|shadow)/],
  ['SQL injection', /(?:union(?:\s|\+|\/\*.*?\*\/)+(?:all\s+)?select|select\s.+\sfrom\s|\bor\s+1\s*=\s*1|'\s*or\s*'1'\s*=\s*'1|sleep\(\d|benchmark\(|information_schema|waitfor\s+delay|--\s*$)/],
  ['script injection', /(?:<script|%3cscript|javascript:|onerror\s*=|onload\s*=|<svg\s|<iframe)/],
  ['Log4Shell', /\$\{(?:jndi|env|sys|lower|upper):/],
  ['Shellshock', /\(\)\s*\{\s*:?;?\s*\}\s*;/],
  ['command injection', /(?:\/bin\/(?:ba)?sh|cmd\.exe|powershell|;\s*(?:id|uname|cat|wget|curl|nc)\b|\|\s*(?:id|sh|bash)\b|`[^`]+`|\$\([^)]+\)|%0a(?:id|cat|wget))/],
  ['remote file inclusion', /(?:php:\/\/(?:input|filter)|allow_url_include|auto_prepend_file|base64_decode|eval\(|system\(|passthru\(|assert\()/],
  ['download and run', /(?:wget|curl)(?:\s|\+|%20)+https?:\/\//],
]
const SCANNER_UA = /(?:sqlmap|nikto|nmap|masscan|zgrab|nuclei|gobuster|dirbuster|dirb\b|wpscan|acunetix|netsparker|burpsuite|ffuf|hydra|medusa|havij|w3af|openvas|nessus|arachni|skipfish|jaeles|httpx|fuzz faster|zmap|libwww-perl|python-urllib)/i

/** Ce qu'une requête a de suspect : { probe, sensitive, exploit, scanner } */
export function classifyRequest(rec) {
  const target = decode(rec.path)
  const result = { probe: null, sensitive: false, exploit: null, scanner: false }
  if (!rec.path) return result
  const hit = PROBE.find((re) => re.test(target))
  if (hit) {
    result.probe = hit.source.slice(0, 40)
    result.sensitive = SENSITIVE_FILE.test(target.split('?')[0])
  }
  for (const [name, re] of EXPLOIT) {
    if (re.test(target)) { result.exploit = name; break }
  }
  if (SCANNER_UA.test(rec.ua)) result.scanner = true
  return result
}

/**
 * Suit les requêtes web par adresse. `site` : le journal d'origine (nom de fichier), pour dire quel site est visé.
 * Les adresses locales et celles de confiance (`trusted`) ne sont jamais signalées.
 */
export class WebMonitor {
  constructor({ now = () => Date.now(), trusted = [] } = {}) {
    this.now = now
    this.trusted = new Set(['127.0.0.1', '::1', ...trusted])
    this.ips = new Map()
    this.home = new Map() // site → Map(taille de page d'accueil → nombre)
    this.catchAll = new Map() // site → Map(taille → chemins distincts ayant répondu 200 avec cette taille)
    this.pending = []
  }

  // Une application monopage répond 200 à n'importe quel chemin, avec la même page : même taille que l'accueil, ou même taille pour
  // au moins trois chemins différents, ce n'est pas un fichier
  isFallback(site, bytes) {
    return (this.home.get(site)?.get(bytes) ?? 0) >= 2 || (this.catchAll.get(site)?.get(bytes)?.size ?? 0) >= 3
  }

  feed(line, site = '') {
    const rec = parseAccessLine(line)
    if (!rec || this.trusted.has(rec.ip)) return []
    const at = rec.at ?? this.now()
    const entry = this.ips.get(rec.ip) ?? { day: day(at), probes: 0, probePending: 0, exploits: new Map(), exploitPending: 0, scanner: 0, scannerPending: 0, exposed: new Map(), minute: 0, minuteCount: 0, floodHour: '', authFails: [], paths: new Set(), sites: new Set() }
    if (entry.day !== day(at)) Object.assign(entry, { day: day(at), probes: 0, probePending: 0, exploits: new Map(), exploitPending: 0, scanner: 0, scannerPending: 0, exposed: new Map(), paths: new Set(), sites: new Set() })
    this.ips.set(rec.ip, entry)
    const out = []
    if (site && entry.sites.size < 10) entry.sites.add(site)
    if (rec.status === 200 && rec.bytes > 0 && (rec.path === '/' || rec.path === '/index.html' || rec.path.startsWith('/?'))) {
      const sizes = this.home.get(site) ?? new Map()
      sizes.set(rec.bytes, (sizes.get(rec.bytes) ?? 0) + 1)
      if (sizes.size > 20) sizes.delete(sizes.keys().next().value)
      this.home.set(site, sizes)
    }
    const kind = classifyRequest(rec)
    if (kind.probe) {
      entry.probes++; entry.probePending++
      if (entry.paths.size < 15) entry.paths.add(rec.path.slice(0, 80))
      if (rec.status === 200 && rec.bytes > 0) {
        const sizes = this.catchAll.get(site) ?? new Map()
        const paths = sizes.get(rec.bytes) ?? new Set()
        if (paths.size < 10) paths.add(rec.path.split('?')[0])
        sizes.set(rec.bytes, paths)
        if (sizes.size > 30) sizes.delete(sizes.keys().next().value)
        this.catchAll.set(site, sizes)
        if (kind.sensitive && this.pending.length < 500) this.pending.push({ site, ip: rec.ip, path: rec.path, bytes: rec.bytes, status: rec.status })
      }
    }
    if (kind.exploit) {
      entry.exploitPending++
      entry.exploits.set(kind.exploit, (entry.exploits.get(kind.exploit) ?? 0) + 1)
      if (entry.paths.size < 15) entry.paths.add(rec.path.slice(0, 80))
    }
    if (kind.scanner) { entry.scanner++; entry.scannerPending++ }
    // Rafale : plus de 600 requêtes en une minute depuis une même adresse
    const minute = Math.floor(at / 60_000)
    if (entry.minute !== minute) { entry.minute = minute; entry.minuteCount = 0 }
    entry.minuteCount++
    if (entry.minuteCount === FLOOD_PER_MINUTE && entry.floodHour !== hour(at)) {
      entry.floodHour = hour(at)
      out.push(finding('web', 'web.flood', 'medium', `${rec.ip} sent more than ${FLOOD_PER_MINUTE} requests in a minute`, `Site: ${site || 'unknown'}. This looks like a denial-of-service attempt or an aggressive crawler.`, rec.ip, `web.flood:${rec.ip}:${hour(at)}`, { data: { ip: rec.ip, site } }))
    }
    // Essais de connexion : beaucoup de refus (401/403) sur des requêtes POST
    if (rec.method === 'POST' && (rec.status === 401 || rec.status === 403)) {
      entry.authFails.push(at)
      entry.authFails = entry.authFails.filter((time) => at - time < 5 * 60_000)
      if (entry.authFails.length === 30) out.push(finding('web', 'web.auth-flood', 'medium', `${rec.ip} was refused 30 times in 5 minutes`, `POST requests answered ${rec.status} on ${site || 'a site'}: password guessing or credential stuffing.`, rec.ip, `web.auth-flood:${rec.ip}:${hour(at)}`, { data: { ip: rec.ip, site, path: rec.path } }))
    }
    return out
  }

  flush() {
    const out = []
    const now = this.now()
    const reported = new Set()
    for (const c of this.pending.splice(0)) {
      const key = `${c.site}:${c.path.split('?')[0]}`
      if (reported.has(key) || this.isFallback(c.site, c.bytes)) continue
      reported.add(key)
      const file = c.path.split('?')[0]
      out.push(finding('web', 'web.exposed-file', 'high', `A sensitive file answered 200: ${file}`, `${c.ip} requested ${c.path} on ${c.site || 'a site'} and got ${c.bytes} bytes, a size that is not the site's catch-all page. The file is probably served: remove it from the web root and rotate every secret it contains.`, file, `web.exposed-file:${c.site}:${file}`, { data: { ip: c.ip, site: c.site, path: c.path, status: c.status, bytes: c.bytes } }))
    }
    for (const [ip, entry] of this.ips) {
      const sites = [...entry.sites].join(', ')
      if (entry.probePending > 0 && entry.probes >= 3) {
        out.push(finding('web', 'web.probe', 'low', `Scanner looking for hidden files from ${ip}`, `${entry.probes} request${entry.probes > 1 ? 's' : ''} today for paths such as ${[...entry.paths].slice(0, 5).join(', ')}${sites ? ` on ${sites}` : ''}. Nothing answered 200 unless an “exposed file” alert says so.`, ip, `web.probe:${ip}:${entry.day}`, { count: entry.probePending, data: { ip, total: entry.probes, paths: [...entry.paths].slice(0, 15), sites: [...entry.sites] } }))
        entry.probePending = 0
      }
      if (entry.exploitPending > 0) {
        const kinds = [...entry.exploits.keys()]
        out.push(finding('web', 'web.exploit', 'medium', `Attack attempt from ${ip}: ${kinds.slice(0, 3).join(', ')}`, `${[...entry.exploits.values()].reduce((a, b) => a + b, 0)} requests today carrying ${kinds.join(', ')} payloads${sites ? ` against ${sites}` : ''}. Check that nothing answered 200 from this address.`, ip, `web.exploit:${ip}:${entry.day}`, { count: entry.exploitPending, data: { ip, kinds, paths: [...entry.paths].slice(0, 15), sites: [...entry.sites] } }))
        entry.exploitPending = 0
      }
      if (entry.scannerPending > 0) {
        out.push(finding('web', 'web.scanner', 'low', `Security scanner identified from ${ip}`, `The user agent announces an attack or scanning tool (${entry.scanner} request${entry.scanner > 1 ? 's' : ''} today).`, ip, `web.scanner:${ip}:${entry.day}`, { count: entry.scannerPending, data: { ip } }))
        entry.scannerPending = 0
      }
      if (now - (entry.minute * 60_000) > 30 * 60_000) this.ips.delete(ip)
    }
    return out
  }
}

// ───────────── processus ─────────────

// Indices forts : une adresse de pool ou une option de mineur n'apparaît dans une ligne de commande que si on lance un mineur
const MINER_STRONG = /(?:stratum\+(?:tcp|ssl|tls)|--donate-level|cryptonight|randomx|minexmr|nicehash|supportxmr|moneroocean|nanopool|2miners|hashvault|c3pool|unmineable)/i
// Simples noms : sans valeur quand c'est un administrateur qui cherche le mot (grep xmrig) ou un shell qui le porte en argument
const MINER_WORD = /(?:xmrig|minerd|cpuminer|ethminer|nanominer|t-rex|lolminer|nbminer|phoenixminer|kinsing|kdevtmpfsi)/i
const NOT_THE_PROGRAM = new Set(['bash', 'sh', 'dash', 'zsh', 'fish', 'sudo', 'su', 'ssh', 'sshd', 'grep', 'egrep', 'fgrep', 'rg', 'less', 'more', 'vim', 'vi', 'nano', 'cat', 'tail', 'head', 'find', 'ps', 'pgrep', 'pkill', 'killall', 'kill', 'tmux', 'screen', 'journalctl', 'awk', 'sed', 'ls', 'rm', 'cp', 'mv', 'scp', 'rsync', 'git', 'man', 'watch', 'xargs'])
// Noms qu'aucun programme légitime ne porte (« watchdogd » ou « kworker » existent comme threads du noyau : ils ne sont pas ici)
const MINER_NAMES = new Set(['xmrig', 'minerd', 'cpuminer', 'ethminer', 'kdevtmpfsi', 'kinsing', 'kworkerds', 'ksoftirqds', 'xmr-stak', 'nbminer'])
const REVERSE = [
  /\b(?:ba)?sh\s+-i\b[\s\S]*(?:\/dev\/tcp\/|>&)/, /\/dev\/tcp\/\d/, /\bnc(?:at)?\b[\s\S]*\s-[a-z]*[ec]\s/, /\bnetcat\b[\s\S]*\s-[a-z]*e\s/, /\bsocat\b[\s\S]*exec:/i,
  /\b(?:python3?|perl|ruby|php|lua)\b\s+-[a-z]*[ec]\s[\s\S]*(?:socket|fsockopen)[\s\S]*(?:\/bin\/(?:ba)?sh|exec|pty\.spawn|subprocess|dup2)/,
  /mkfifo[\s\S]*\bnc\b/, /openssl\s+s_client[\s\S]*\|\s*(?:\/bin\/)?(?:ba)?sh/, /\bbash\b\s+-c\s+['"]?(?:ba)?sh\s+-i/,
]
const TMP_DIRS = ['/tmp/', '/var/tmp/', '/dev/shm/']
const WEB_PARENTS = new Set(['nginx', 'php-fpm', 'php-fpm8.3', 'php-fpm83', 'lshttpd', 'litespeed', 'lsphp', 'apache2', 'httpd', 'mysqld'])
const SHELLISH = new Set(['sh', 'bash', 'dash', 'nc', 'ncat', 'netcat', 'curl', 'wget', 'python', 'python3', 'perl', 'socat'])

/**
 * Règles sur un processus : { pid, ppid, uid, comm, exe, cmdline, container, parentComm }.
 * `container` : le processus tourne dans un conteneur (shell, build ou service d'un utilisateur).
 */
export function scanProcess(p) {
  const out = []
  const cmd = p.cmdline ?? ''
  const label = `${p.comm} (pid ${p.pid}${p.container ? ', in a user container' : ''})`
  const base = { pid: p.pid, comm: p.comm, exe: p.exe, cmdline: cmd.slice(0, 300), uid: p.uid, container: Boolean(p.container), containerId: p.containerId ?? '' }
  // Un thread du noyau n'a ni exécutable ni ligne de commande : seuls les programmes réels sont jugés
  const userland = Boolean(p.exe) || Boolean(p.container)
  const word = MINER_WORD.test(`${cmd} ${p.exe ?? ''}`) && !NOT_THE_PROGRAM.has(String(p.comm).toLowerCase())
  if (userland && (MINER_NAMES.has(String(p.comm).toLowerCase()) || MINER_STRONG.test(cmd) || MINER_STRONG.test(p.exe ?? '') || word)) {
    out.push(finding('host', 'process.miner', 'critical', `Crypto-miner running: ${label}`, `Command: ${cmd.slice(0, 200)}${p.container ? '. It runs inside a user container: find the project and suspend it.' : ''}`, p.comm, `process.miner:${p.comm}:${p.container ? 'c' : 'h'}`, { data: base }))
  }
  if (REVERSE.some((re) => re.test(cmd))) {
    out.push(finding('host', 'process.reverse-shell', 'critical', `Reverse shell pattern: ${label}`, `Command: ${cmd.slice(0, 200)}`, p.comm, `process.reverse-shell:${p.comm}:${(cmd.match(/\d+\.\d+\.\d+\.\d+/) ?? [''])[0]}`, { data: base }))
  }
  if (!p.container) {
    const exe = String(p.exe ?? '').replace(/ \(deleted\)$/, '')
    if (TMP_DIRS.some((dir) => exe.startsWith(dir)) || /\/\.[^/]+\/[^/]*$/.test(exe) && /^\/(?:home|root|var|opt|usr)\//.test(exe) && !/\/\.(?:local|cargo|nvm|npm|cache|config|vscode-server|pm2|code-server)\//.test(exe)) {
      out.push(finding('host', 'process.tmp-exec', 'high', `Program running from a temporary or hidden folder: ${exe}`, `${label}. Malware usually runs from /tmp, /dev/shm or a hidden folder. Command: ${cmd.slice(0, 160)}`, exe, `process.tmp-exec:${exe}`, { data: base }))
    } else if (/ \(deleted\)$/.test(p.exe ?? '') && /^\/(?:tmp|var\/tmp|dev\/shm|home|root)\//.test(exe)) {
      out.push(finding('host', 'process.deleted-exe', 'high', `Program running after its file was deleted: ${exe}`, `${label}. Deleting the binary of a running process is a common way to hide malware.`, exe, `process.deleted-exe:${exe}`, { data: base }))
    }
    if (WEB_PARENTS.has(String(p.parentComm)) && SHELLISH.has(String(p.comm))) {
      out.push(finding('host', 'process.webshell', 'high', `${p.parentComm} started ${p.comm}`, `A web server or database launching a shell or a download tool is how web shells work. Command: ${cmd.slice(0, 200)}`, p.comm, `process.webshell:${p.parentComm}:${p.comm}:${cmd.slice(0, 60)}`, { data: base }))
    }
  }
  return out
}

/** Charge CPU soutenue d'un processus : renvoie un constat quand le seuil de durée est franchi */
export class CpuWatch {
  constructor({ threshold = 85, minutes = 10, containerMinutes = 30, allow = ['mysqld', 'dockerd', 'containerd', 'rspamd', 'tar', 'gzip', 'zstd', 'rsync', 'apt', 'apt-get', 'dpkg', 'unattended-upgr', 'systemd-journal', 'rsyslogd', 'code-server', 'pm2', 'nginx', 'lshttpd', 'litespeed'] } = {}) {
    this.threshold = threshold
    this.minutes = minutes
    this.containerMinutes = containerMinutes
    this.allow = new Set(allow)
    this.streaks = new Map()
  }

  /** `samples` : [{ pid, comm, cmdline, container, cpu }] où cpu est en % d'un cœur sur la dernière minute */
  minute(samples) {
    const out = []
    const seen = new Set()
    for (const s of samples) {
      if (s.cpu < this.threshold || this.allow.has(s.comm)) continue
      const key = `${s.pid}:${s.comm}`
      seen.add(key)
      const streak = (this.streaks.get(key) ?? 0) + 1
      this.streaks.set(key, streak)
      const limit = s.container ? this.containerMinutes : this.minutes
      if (streak === limit) {
        out.push(finding('host', 'process.cpu-hog', 'medium', `${s.comm} has used a full CPU core for ${limit} minutes`, `${s.container ? 'Inside a user container. ' : ''}Command: ${String(s.cmdline).slice(0, 200)}. Sustained full CPU is typical of crypto-mining or a runaway loop.`, s.comm, `process.cpu-hog:${s.comm}:${s.container ? 'c' : 'h'}:${hour(Date.now())}`, { data: { pid: s.pid, comm: s.comm, cpu: Math.round(s.cpu), container: Boolean(s.container) } }))
      }
    }
    for (const key of [...this.streaks.keys()]) if (!seen.has(key)) this.streaks.delete(key)
    return out
  }
}

// ───────────── réseau ─────────────

export const MINING_PORTS = new Set([3333, 4444, 5555, 7777, 14433, 14444, 45560, 45700])
export const SENSITIVE_PORTS = { 3306: 'MySQL', 5432: 'PostgreSQL', 6379: 'Redis', 27017: 'MongoDB', 9200: 'Elasticsearch', 11211: 'Memcached', 2375: 'Docker API (no TLS)', 2376: 'Docker API', 5984: 'CouchDB', 1433: 'SQL Server', 5900: 'VNC', 5901: 'VNC', 3389: 'RDP', 23: 'Telnet', 111: 'rpcbind', 445: 'SMB' }

const isPrivate = (ip) => /^(?:10\.|127\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.|::1|fe80:|f[cd][0-9a-f]{2}:)/i.test(ip)
const isPublicBind = (addr) => addr === '0.0.0.0' || addr === '*' || addr === '::' || addr === '[::]' || !(isPrivate(addr) || addr.startsWith('[::1]'))

/** Sortie de `ss -H -tlnp` → [{ addr, port, proc, pid }] */
export function parseListeners(text) {
  const out = []
  for (const line of String(text).split('\n')) {
    const cols = line.trim().split(/\s+/)
    if (cols.length < 5) continue
    const local = cols[3]
    const idx = local.lastIndexOf(':')
    if (idx < 0) continue
    const proc = /users:\(\("([^"]+)",pid=(\d+)/.exec(line)
    out.push({ addr: local.slice(0, idx).replace(/^\[|\]$/g, '') || '*', port: Number(local.slice(idx + 1)), proc: proc?.[1] ?? '', pid: proc ? Number(proc[2]) : 0 })
  }
  return out
}

/** Sortie de `ss -H -tnp state established|syn-sent` → [{ local, remote, rport, proc, pid }] */
export function parseConnections(text) {
  const out = []
  for (const line of String(text).split('\n')) {
    const cols = line.trim().split(/\s+/)
    if (cols.length < 4) continue
    // Avec un filtre d'état, ss n'affiche pas la colonne d'état : Recv-Q Send-Q Local Peer ; sinon State en tête
    const offset = /^[A-Za-z-]+$/.test(cols[0]) ? 1 : 0
    const local = cols[2 + offset]
    const remote = cols[3 + offset]
    const idx = String(remote).lastIndexOf(':')
    if (idx < 0 || !local) continue
    const proc = /users:\(\("([^"]+)",pid=(\d+)/.exec(line)
    out.push({ local, remote: remote.slice(0, idx).replace(/^\[|\]$/g, ''), rport: Number(remote.slice(idx + 1)), proc: proc?.[1] ?? '', pid: proc ? Number(proc[2]) : 0 })
  }
  return out
}

const MAIL_PROCS = new Set(['master', 'smtp', 'smtpd', 'postfix', 'rspamd', 'dovecot', 'opendkim', 'amavisd', 'pickup', 'qmgr', 'cleanup', 'bounce', 'trivial-rewrite', 'proxymap', 'tlsmgr', 'anvil', 'lmtp', 'local', 'virtual', 'pipe', 'spawn'])
const INTERPRETERS = new Set(['nc', 'ncat', 'netcat', 'socat', 'python', 'python3', 'perl', 'ruby', 'php', 'bash', 'sh', 'dash', 'lua'])

/** Écouteurs publics nouveaux (par rapport à `known`, un ensemble de « processus:port ») ; `known` est mis à jour */
export function newListeners(listeners, known, learning = false) {
  const out = []
  for (const l of listeners) {
    if (!isPublicBind(l.addr)) continue
    const key = `${l.proc}:${l.port}`
    if (known.has(key)) continue
    known.add(key)
    if (learning) continue
    const severity = INTERPRETERS.has(l.proc) ? 'high' : SENSITIVE_PORTS[l.port] ? 'high' : 'medium'
    out.push(finding('host', 'net.new-listener', severity, `A new service listens publicly on port ${l.port}${l.proc ? ` (${l.proc})` : ''}`, `${l.proc || 'An unknown process'} (pid ${l.pid}) accepts connections on ${l.addr}:${l.port}${SENSITIVE_PORTS[l.port] ? ` — ${SENSITIVE_PORTS[l.port]} should never be public` : ''}. If you did not install it, investigate.`, `${l.port}`, `net.new-listener:${l.proc}:${l.port}`, { data: l }))
  }
  return out
}

const localPort = (local) => Number(String(local).slice(String(local).lastIndexOf(':') + 1))

/**
 * Connexions sortantes douteuses : pools de minage, courrier non sollicité, balayage de ports.
 * `listening` : ports locaux en écoute ; une connexion qui arrive sur l'un d'eux est entrante (le port distant est alors un port
 * éphémère choisi par le client, qui peut tomber sur 45560 sans rien signifier).
 */
export function scanConnections(connections, { synSent = [], listening = new Set() } = {}) {
  const out = []
  const spam = new Map()
  for (const c of connections) {
    if (isPrivate(c.remote) || listening.has(localPort(c.local))) continue
    if (MINING_PORTS.has(c.rport)) {
      out.push(finding('host', 'net.miner-connection', 'critical', `Connection to a mining-pool port (${c.remote}:${c.rport})`, `${c.proc || 'A process'} (pid ${c.pid}) is connected to ${c.remote}:${c.rport}, a port used by crypto-mining pools.`, c.proc || c.remote, `net.miner-connection:${c.proc}:${c.remote}:${c.rport}`, { data: c }))
    }
    if (c.rport === 25 && !MAIL_PROCS.has(c.proc)) spam.set(c.proc || '?', (spam.get(c.proc || '?') ?? 0) + 1)
  }
  for (const [proc, count] of spam) {
    if (count >= 5) out.push(finding('host', 'net.spam', 'high', `${proc} opened ${count} connections to mail servers`, 'A process other than the mail server is sending to port 25: spam or a compromised application.', proc, `net.spam:${proc}:${hour(Date.now())}`, { data: { proc, count } }))
  }
  const targets = new Map()
  for (const c of synSent) {
    if (isPrivate(c.remote)) continue
    const set = targets.get(c.proc || '?') ?? new Set()
    set.add(`${c.remote}:${c.rport}`)
    targets.set(c.proc || '?', set)
  }
  for (const [proc, set] of targets) {
    if (set.size >= 50) out.push(finding('host', 'net.scan', 'high', `${proc} is probing many remote addresses (${set.size})`, 'Dozens of simultaneous connection attempts to different hosts: a port scan or a botnet worm.', proc, `net.scan:${proc}:${hour(Date.now())}`, { data: { proc, targets: set.size } }))
  }
  return out
}

// ───────────── intégrité des fichiers ─────────────

const CRITICAL = [/^\/etc\/(?:passwd|shadow|group|gshadow|sudoers(?:\.d\/.*)?)$/, /^\/etc\/ssh\//, /authorized_keys\d?$/, /^\/etc\/ld\.so\.preload$/, /^\/etc\/pam\.d\//, /^\/etc\/security\//, /^\/etc\/nsswitch\.conf$/]
const IMPORTANT = [/^\/etc\/(?:crontab|cron\.[^/]+\/.*|hosts|environment|profile|bash\.bashrc|rc\.local)$/, /^\/etc\/systemd\/system\//, /^\/etc\/profile\.d\//, /^\/var\/spool\/cron\//, /\/\.(?:bashrc|bash_profile|profile|bash_login|zshrc)$/, /^\/etc\/ufw\//, /^\/etc\/docker\//]

export const classifyPath = (path) => (CRITICAL.some((re) => re.test(path)) ? 'high' : IMPORTANT.some((re) => re.test(path)) ? 'medium' : 'low')

/** Comparaison d'empreintes de fichiers : { chemin: empreinte } avant / après → constats */
export function diffFiles(before, after, { describe = () => '' } = {}) {
  const out = []
  const paths = new Set([...Object.keys(before), ...Object.keys(after)])
  for (const path of paths) {
    const a = before[path]
    const b = after[path]
    if (a === b) continue
    const severity = classifyPath(path)
    const kind = a === undefined ? 'added' : b === undefined ? 'removed' : 'changed'
    let level = severity
    if (path === '/etc/ld.so.preload' && kind !== 'removed') level = 'critical'
    if (kind === 'removed' && severity === 'medium') level = 'low'
    const detail = describe(path, kind) || `${kind === 'added' ? 'A new file appeared' : kind === 'removed' ? 'The file was removed' : 'The content changed'}.`
    out.push(finding('host', `integrity.${kind}`, level, `${path} was ${kind}`, detail, path, `integrity.${kind}:${path}:${(b ?? a ?? '').slice(0, 12)}`, { data: { path, kind, before: a?.slice(0, 16), after: b?.slice(0, 16) } }))
  }
  return out
}

/** Comptes d'un /etc/passwd, /etc/group : { nom: ligne } pour décrire ce qui a changé */
export function accountMap(text) {
  const map = {}
  for (const line of String(text).split('\n')) {
    const name = line.split(':')[0]
    if (name && !line.startsWith('#')) map[name] = line
  }
  return map
}

export function describeAccounts(beforeText, afterText, shadow = false) {
  const a = accountMap(beforeText)
  const b = accountMap(afterText)
  const added = Object.keys(b).filter((name) => !(name in a))
  const removed = Object.keys(a).filter((name) => !(name in b))
  const changed = Object.keys(b).filter((name) => name in a && a[name] !== b[name])
  const parts = []
  if (added.length) parts.push(`added: ${added.join(', ')}`)
  if (removed.length) parts.push(`removed: ${removed.join(', ')}`)
  if (changed.length) parts.push(`${shadow ? 'password or expiry changed' : 'modified'}: ${changed.join(', ')}`)
  return parts.join('; ')
}

/** Clés d'un authorized_keys : { empreinte courte: « type commentaire » } */
export function keyList(text, hash) {
  const map = {}
  for (const raw of String(text).split('\n')) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const parts = line.split(/\s+/)
    const idx = parts.findIndex((part) => /^(ssh-|ecdsa-|sk-)/.test(part))
    if (idx < 0 || !parts[idx + 1]) continue
    map[hash(parts[idx + 1]).slice(0, 12)] = `${parts[idx]} ${parts.slice(idx + 2).join(' ')}`.trim()
  }
  return map
}

export function describeKeys(beforeText, afterText, hash) {
  const a = keyList(beforeText, hash)
  const b = keyList(afterText, hash)
  const added = Object.keys(b).filter((id) => !(id in a)).map((id) => `${b[id]} [${id}]`)
  const removed = Object.keys(a).filter((id) => !(id in b)).map((id) => `${a[id]} [${id}]`)
  return [added.length ? `keys added: ${added.join('; ')}` : '', removed.length ? `keys removed: ${removed.join('; ')}` : ''].filter(Boolean).join(' · ')
}

// ───────────── configuration du serveur (état, pas événements) ─────────────

/** Règles ufw (/etc/ufw/user.rules) → ports ouverts à tous : Set de « tcp:22 » et plages */
export function ufwOpenPorts(rules) {
  const open = []
  for (const line of String(rules).split('\n')) {
    const m = /^-A ufw-user-input\b(.*)-j ACCEPT/.exec(line.trim())
    if (!m || /-s \d/.test(m[1])) continue
    const proto = /-p (tcp|udp)/.exec(m[1])?.[1] ?? 'tcp'
    const range = /--dport (\d+(?::\d+)?)/.exec(m[1]) ?? /--dports ([\d,:]+)/.exec(m[1])
    if (!range) continue
    for (const part of range[1].split(',')) {
      const [lo, hi] = part.split(':').map(Number)
      open.push({ proto, lo, hi: hi ?? lo })
    }
  }
  return open
}

export const portIsOpen = (open, port) => open.some((rule) => port >= rule.lo && port <= rule.hi)

/**
 * Bilan de durcissement à partir de faits collectés par la sentinelle.
 * `facts` : { sshd: {clé: valeur}, ufwActive, ufwOpen, listeners, upgradable, securityUpgrades, rebootRequired, empty passwords… }
 */
export function postureChecks(facts) {
  const checks = []
  const add = (id, status, title, detail, fix = '') => checks.push({ id, status, title, detail, fix })
  const ssh = facts.sshd ?? {}
  if (ssh.passwordauthentication !== undefined) add('ssh-password', ssh.passwordauthentication === 'no' ? 'ok' : 'fail', 'SSH password login', ssh.passwordauthentication === 'no' ? 'Disabled: only keys are accepted.' : 'Enabled: anyone can guess passwords. Set PasswordAuthentication no.', 'PasswordAuthentication no in /etc/ssh/sshd_config.d/')
  if (ssh.permitrootlogin !== undefined) add('ssh-root', ['no', 'prohibit-password', 'without-password'].includes(ssh.permitrootlogin) ? (ssh.permitrootlogin === 'no' ? 'ok' : 'info') : 'fail', 'SSH root login', ssh.permitrootlogin === 'no' ? 'Root cannot log in.' : ['prohibit-password', 'without-password'].includes(ssh.permitrootlogin) ? 'Root can log in with a key only. Safer: a normal account with sudo, and PermitRootLogin no.' : 'Root can log in with a password. Set PermitRootLogin no.', 'PermitRootLogin no')
  if (ssh.permitemptypasswords === 'yes') add('ssh-empty', 'fail', 'SSH accepts empty passwords', 'Set PermitEmptyPasswords no.')
  if (ssh.maxauthtries !== undefined) add('ssh-tries', Number(ssh.maxauthtries) <= 4 ? 'ok' : 'info', 'SSH attempts per connection', `MaxAuthTries is ${ssh.maxauthtries}${Number(ssh.maxauthtries) > 4 ? ' (3 to 4 is tighter)' : ''}.`)
  if (ssh.x11forwarding === 'yes') add('ssh-x11', 'info', 'SSH X11 forwarding', 'Enabled. Rarely needed on a server: X11Forwarding no reduces the attack surface.')
  add('firewall', facts.ufwActive ? 'ok' : 'fail', 'Firewall', facts.ufwActive ? 'ufw is active.' : 'No active firewall: every listening service is reachable.', 'ufw enable (after allowing SSH)')
  const exposed = []
  const seenPorts = new Set()
  for (const l of facts.listeners ?? []) {
    if (!isPublicBind(l.addr) || !SENSITIVE_PORTS[l.port] || seenPorts.has(`${l.port}:${l.proc}`)) continue
    seenPorts.add(`${l.port}:${l.proc}`)
    const reachable = !facts.ufwActive || portIsOpen(facts.ufwOpen ?? [], l.port) || /docker-proxy|rootlessport/.test(l.proc)
    exposed.push(`${SENSITIVE_PORTS[l.port]} (${l.port}, ${l.proc || '?'})${reachable ? '' : ' [blocked by the firewall]'}`)
  }
  const reachableExposed = exposed.filter((item) => !item.includes('[blocked'))
  add('exposed-services', reachableExposed.length ? 'fail' : exposed.length ? 'info' : 'ok', 'Databases and admin services on the Internet',
    reachableExposed.length ? `Reachable from the Internet: ${reachableExposed.join(', ')}. Bind them to 127.0.0.1.` : exposed.length ? `Listening on all interfaces but blocked by the firewall: ${exposed.join(', ')}. One firewall mistake would expose them: bind them to 127.0.0.1.` : 'No database or remote-desktop service listens publicly.')
  add('intrusion-prevention', facts.fail2ban ? 'ok' : 'info', 'Automatic blocking of attackers (fail2ban)', facts.fail2ban ? 'fail2ban is running.' : 'Not installed. With SSH keys only, guessing cannot succeed, but fail2ban would also cut the noise and the load. Detection here does not block anyone.', 'apt install fail2ban')
  add('auditd', facts.auditd ? 'ok' : 'info', 'Kernel audit trail (auditd)', facts.auditd ? 'auditd is running.' : 'Not installed: after an incident, you could not tell which commands were run. The sentinel watches files and processes but does not record every command.', 'apt install auditd')
  if (facts.securityUpgrades !== undefined) add('updates', facts.securityUpgrades === 0 ? 'ok' : facts.securityUpgrades > 30 ? 'fail' : 'warn', 'Security updates', facts.securityUpgrades === 0 ? 'Up to date.' : `${facts.securityUpgrades} security update${facts.securityUpgrades > 1 ? 's' : ''} waiting${facts.unattended ? ' (unattended-upgrades is active but they are still pending)' : ''}.`, 'apt update && apt upgrade')
  if (facts.rebootRequired !== undefined) add('reboot', facts.rebootRequired ? 'warn' : 'ok', 'Reboot', facts.rebootRequired ? 'A reboot is required to apply a kernel or library update.' : 'No reboot pending.')
  if (facts.emptyPasswords?.length) add('empty-passwords', 'fail', 'Accounts without a password', `${facts.emptyPasswords.join(', ')} can log in without a password in some configurations.`)
  if (facts.uid0?.length) add('uid0', 'fail', 'Several accounts have root rights', `Accounts with UID 0 besides root: ${facts.uid0.join(', ')}.`)
  if (facts.dockerGroup?.length) add('docker-group', 'warn', 'Members of the docker group', `${facts.dockerGroup.join(', ')} can become root through docker.`)
  if (facts.outdatedProcesses !== undefined) add('restart-needed', facts.outdatedProcesses > 25 ? 'warn' : 'info', 'Processes running outdated code', `${facts.outdatedProcesses} running programs use files that were replaced by an update: a restart or reboot loads the patched versions.`)
  if (facts.worldWritable?.length) add('world-writable', 'warn', 'World-writable files in system folders', `${facts.worldWritable.slice(0, 5).join(', ')}${facts.worldWritable.length > 5 ? '…' : ''}`)
  if (facts.deployPerms?.length) add('deploy-perms', 'fail', 'Root-run scripts writable by others', `${facts.deployPerms.join(', ')}: the application user runs these as root through sudo, so they must belong to root and not be writable by others.`)
  else if (facts.deployPerms) add('deploy-perms', 'ok', 'Root-run scripts are protected', 'deploy/ and config/ belong to root and nobody else can write to them.')
  return checks
}

// ───────────── honeypot SSH ─────────────

/**
 * Lignes JSONL du honeypot SSH (deploy/honeypot/honeypot.mjs, port 22 : le vrai sshd a déménagé) → constats. `sessions`
 * (persisté par l'appelant entre deux tours) garde, par session, ce qui a déjà été vu : chaque pas supplémentaire (connexion
 * réussie, puis chaque commande) renvoie un constat mis à jour sur la même empreinte, ce qui donne dans Threats la
 * transcription de ce que l'intrus a tapé. Aucune ambiguïté possible : ce port n'a aucun usage légitime.
 */
export function scanHoneypot(lines, sessions = new Map()) {
  const out = []
  for (const line of lines) {
    let event
    try { event = JSON.parse(line) } catch { continue }
    if (!event || typeof event !== 'object') continue
    const { sessionId, ip } = event
    if (!sessionId || !ip) continue
    const get = () => sessions.get(sessionId) ?? { ip, user: '', password: '', commands: [] }
    const report = (entry) => {
      const shown = entry.commands.slice(-10)
      const login = entry.user ? `Logged in as “${entry.user}”` : 'Logged in'
      const pass = entry.password ? ` with password “${entry.password}”` : ''
      const typed = entry.commands.length ? ` ${entry.commands.length} command${entry.commands.length > 1 ? 's' : ''} so far: ${shown.join(' ; ')}${entry.commands.length > shown.length ? ' …' : ''}.` : ' No command typed yet.'
      out.push(finding('host', 'honeypot.ssh', 'critical', `SSH honeypot: someone got in (${ip})`,
        `${login}${pass}. This port is not the real SSH server: nothing they see or type is real, and no command here ever runs.${typed}`,
        ip, `honeypot.ssh:${sessionId}`, { data: { ip, sessionId, user: entry.user, commands: entry.commands.slice(-30) } }))
    }
    // `accepted` est explicite depuis que le honeypot laisse entrer une adresse déjà venue dès son premier essai
    // (plus de fausse première tentative refusée pour elle) : se fier au seul nombre d'essais ne suffirait plus.
    if (event.event === 'auth' && event.accepted === true) {
      const entry = get()
      entry.user = event.user || entry.user
      if (event.password) entry.password = String(event.password).slice(0, 60)
      sessions.set(sessionId, entry)
      report(entry)
    } else if (event.event === 'command' || event.event === 'exec') {
      const entry = get()
      entry.user = event.user || entry.user
      entry.commands.push(String(event.command ?? '').slice(0, 200))
      sessions.set(sessionId, entry)
      report(entry)
    } else if (event.event === 'disconnect') {
      sessions.delete(sessionId)
    }
  }
  return out
}
