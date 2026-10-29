#!/usr/bin/env node
// Sentinelle de sécurité du serveur : surveille les connexions SSH, les journaux web, les processus, les ports, l'intégrité des fichiers
// sensibles et le durcissement du système, puis dépose ses constats pour l'application (qui les affiche et prévient l'administrateur).
//
// Ce programme tourne en root (lecture des journaux et de /proc) mais :
//   • son code est dans deploy/, propriété de root : l'utilisateur de l'application ne peut pas le modifier ;
//   • il ne lit rien que l'application contrôle comme instruction et n'exécute que des commandes en lecture seule (ss, sshd -T, find, git status, systemctl, apt-get -s) ;
//   • il n'écrit que dans son dossier (SENTINEL_DIR, root:deplay 750) : l'application y lit, n'y écrit jamais ;
//   • il ne bloque personne (aucune règle de pare-feu) : il détecte et alerte, l'administrateur décide.
//
// Usage :  node sentinel.mjs            service (systemd : deploy/systemd/deplay-sentinel.service)
//          node sentinel.mjs --once     un tour complet de tous les contrôles, résultat affiché, rien n'est écrit (essai)
import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, readlinkSync, renameSync, statSync, lstatSync, writeFileSync, fstatSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { hostname } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import {
  AuthMonitor, WebMonitor, CpuWatch, scanProcess, parseListeners, parseConnections, newListeners, scanConnections, diffFiles,
  describeAccounts, describeKeys, ufwOpenPorts, postureChecks, finding, scanHoneypot,
} from './lib.mjs'

const run = promisify(execFile)
const ONCE = process.argv.includes('--once')
const DIR = process.env.SENTINEL_DIR || '/var/lib/deplay-sentinel'
const APP = process.env.DEPLAY_APP_DIR || '/opt/deplay'
const AUTH_LOG = process.env.SENTINEL_AUTH_LOG || '/var/log/auth.log'
const WEB_DIRS = (process.env.SENTINEL_WEB_LOG_DIRS || '/www/wwwlogs,/var/log/deplay-sites').split(',').filter(Boolean)
const TRUSTED = (process.env.SENTINEL_TRUSTED_IPS || '').split(',').map((ip) => ip.trim()).filter(Boolean)
const VERSION = 1
const START = Date.now()
const sha = (data) => createHash('sha256').update(data).digest('hex')

// ───────────── état et sortie ─────────────

const files = { events: join(DIR, 'events.jsonl'), state: join(DIR, 'state.json'), heartbeat: join(DIR, 'heartbeat.json'), posture: join(DIR, 'posture.json') }
const ownHash = (() => { try { return sha(readFileSync(new URL(import.meta.url)) + readFileSync(new URL('./lib.mjs', import.meta.url))).slice(0, 16) } catch { return '' } })()

let state = { seq: 0, initialized: {}, knownIps: [], knownKeys: [], listeners: [], files: {}, texts: {}, suid: [], logs: {}, reported: {} }
if (!ONCE) {
  try { state = { ...state, ...JSON.parse(readFileSync(files.state, 'utf8')) } } catch { /* premier démarrage */ }
}
const collected = []
const counters = { events: 0, dropped: 0, lines: 0, webLines: 0 }
const status = {}
let minuteStart = 0
let minuteCount = 0

function atomicWrite(path, text) {
  const temp = `${path}.tmp`
  writeFileSync(temp, text, { mode: 0o640 })
  renameSync(temp, path)
}

function saveState() {
  if (ONCE) return
  state.reported = Object.fromEntries(Object.entries(state.reported).filter(([, time]) => Date.now() - time < 24 * 3_600_000))
  atomicWrite(files.state, JSON.stringify(state))
}

// Un constat identique n'est renvoyé qu'une fois par heure (l'application additionne les répétitions)
function emit(list, { every = 3_600_000 } = {}) {
  for (const f of list) {
    const last = state.reported[f.fingerprint]
    if (f.count === 1 && last && Date.now() - last < every && f.kind.startsWith('process.')) continue
    if (f.kind.startsWith('process.') || f.kind.startsWith('net.')) state.reported[f.fingerprint] = Date.now()
    const now = Date.now()
    if (now - minuteStart > 60_000) { minuteStart = now; minuteCount = 0 }
    if (++minuteCount > 300) { counters.dropped++; continue }
    state.seq++
    counters.events++
    const record = { seq: state.seq, at: new Date(now).toISOString(), host: hostname(), ...f }
    if (ONCE) collected.push(record)
    else {
      appendFileSync(files.events, JSON.stringify(record) + '\n', { mode: 0o640 })
    }
  }
}

function rotateEvents() {
  try {
    if (statSync(files.events).size > 5 * 1024 * 1024) renameSync(files.events, join(DIR, 'events.1.jsonl'))
  } catch { /* pas encore de fichier */ }
}

// ───────────── lecture incrémentale des journaux ─────────────

function readNew(path, { fromStart = false, max = 4 * 1024 * 1024 } = {}) {
  let fd
  try {
    fd = openSync(path, 'r')
    const info = fstatSync(fd)
    const known = state.logs[path]
    let pos
    if (!known) pos = fromStart ? Math.max(0, info.size - max) : info.size
    else if (known.ino !== info.ino || info.size < known.pos) pos = 0
    else pos = known.pos
    const length = Math.min(info.size - pos, max)
    const buffer = Buffer.alloc(Math.max(0, length))
    if (length > 0) readSync(fd, buffer, 0, length, pos)
    const text = (known?.carry ?? '') + buffer.toString('utf8')
    const lines = text.split('\n')
    const carry = lines.pop() ?? ''
    state.logs[path] = { ino: info.ino, pos: pos + length, carry: carry.slice(0, 8192) }
    return lines
  } catch {
    return []
  } finally {
    if (fd !== undefined) try { closeSync(fd) } catch { /* déjà fermé */ }
  }
}

// ───────────── SSH ─────────────

let auth
function setupAuth() {
  auth = new AuthMonitor({ knownIps: state.knownIps, knownKeys: state.knownKeys, learning: !state.initialized.auth })
  if (state.initialized.auth) return
  // Premier démarrage : l'historique des connexions réussies dit qui est « connu »
  const history = []
  for (const name of readdirSync('/var/log').filter((file) => /^auth\.log(\.\d+(\.gz)?)?$/.test(file)).sort().reverse()) {
    try {
      const raw = readFileSync(join('/var/log', name))
      history.push(...(name.endsWith('.gz') ? gunzipSync(raw) : raw).toString('utf8').split('\n'))
    } catch { /* illisible : ignoré */ }
  }
  for (const line of history) auth.feed(line)
  auth.byIp.clear()
  auth.learning = false
  state.initialized.auth = true
  try { state.logs[AUTH_LOG] = { ino: statSync(AUTH_LOG).ino, pos: statSync(AUTH_LOG).size, carry: '' } } catch { /* pas de journal */ }
}

async function collectAuth() {
  const lines = readNew(AUTH_LOG)
  counters.lines += lines.length
  for (const line of lines) emit(auth.feed(line))
  state.knownIps = auth.state().knownIps
  state.knownKeys = auth.state().knownKeys
}

// ───────────── journaux web ─────────────

const web = new WebMonitor({ trusted: TRUSTED })
let webFiles = []
let webListedAt = 0

function listWebLogs() {
  if (Date.now() - webListedAt < 60_000) return webFiles
  webListedAt = Date.now()
  const found = []
  for (const dir of WEB_DIRS) {
    try {
      for (const name of readdirSync(dir)) {
        // Journaux d'accès seulement : « site.log » et « access.log », pas « site.error.log » ni les journaux d'erreurs
        if (!/\.log$|access_log$/.test(name) || /error/i.test(name)) continue
        found.push({ path: join(dir, name), site: name.replace(/\.log$|_?access_log$/, '') })
      }
    } catch { /* dossier absent */ }
  }
  webFiles = found
  return found
}

async function collectWeb() {
  for (const { path, site } of listWebLogs()) {
    const lines = readNew(path, { max: 2 * 1024 * 1024, fromStart: ONCE })
    counters.webLines += lines.length
    for (const line of lines.slice(-20000)) emit(web.feed(line, site))
  }
}

// ───────────── processus ─────────────

const TICKS = 100
const prevTicks = new Map()
let prevAt = 0
const cpuWatch = new CpuWatch()
const procInfo = { outdated: 0 }

function readProc(pid) {
  const base = `/proc/${pid}`
  try {
    const comm = readFileSync(`${base}/comm`, 'utf8').trim()
    const cmdline = readFileSync(`${base}/cmdline`, 'utf8').split('\0').join(' ').trim()
    let exe = ''
    try { exe = readlinkSync(`${base}/exe`) } catch { /* thread noyau ou accès refusé */ }
    const status = readFileSync(`${base}/status`, 'utf8')
    const ppid = Number(/^PPid:\s*(\d+)/m.exec(status)?.[1] ?? 0)
    const uid = Number(/^Uid:\s*(\d+)/m.exec(status)?.[1] ?? 0)
    const cgroup = readFileSync(`${base}/cgroup`, 'utf8')
    const containerMatch = /libpod-(?!conmon)([0-9a-f]{12,})|docker-([0-9a-f]{12,})\.scope|\/docker\/([0-9a-f]{12,})/.exec(cgroup)
    const container = Boolean(containerMatch)
    const containerId = containerMatch ? (containerMatch[1] ?? containerMatch[2] ?? containerMatch[3]).slice(0, 12) : ''
    const stat = readFileSync(`${base}/stat`, 'utf8')
    const fields = stat.slice(stat.lastIndexOf(')') + 2).split(' ')
    const ticks = Number(fields[11]) + Number(fields[12])
    return { pid, ppid, uid, comm, cmdline: cmdline || `[${comm}]`, exe, container, containerId, ticks }
  } catch {
    return null
  }
}

async function collectProcesses() {
  const procs = []
  for (const name of readdirSync('/proc')) {
    if (!/^\d+$/.test(name) || Number(name) === process.pid) continue
    const p = readProc(Number(name))
    if (p) procs.push(p)
  }
  const byPid = new Map(procs.map((p) => [p.pid, p]))
  let outdated = 0
  for (const p of procs) {
    p.parentComm = byPid.get(p.ppid)?.comm ?? ''
    if (/ \(deleted\)$/.test(p.exe) && /^\/(?:usr|lib|bin|sbin|opt)\//.test(p.exe)) outdated++
    emit(scanProcess(p))
  }
  procInfo.outdated = outdated
  // CPU soutenue : une mesure par minute
  const now = Date.now()
  if (now - prevAt >= 55_000) {
    const seconds = prevAt ? (now - prevAt) / 1000 : 0
    if (seconds) {
      const samples = []
      for (const p of procs) {
        const before = prevTicks.get(p.pid)
        if (before !== undefined) samples.push({ pid: p.pid, comm: p.comm, cmdline: p.cmdline, container: p.container, cpu: ((p.ticks - before) / TICKS / seconds) * 100 })
      }
      emit(cpuWatch.minute(samples))
    }
    prevTicks.clear()
    for (const p of procs) prevTicks.set(p.pid, p.ticks)
    prevAt = now
  }
}

// ───────────── réseau ─────────────

let lastListeners = []

async function ss(args) {
  try {
    return (await run('ss', args, { timeout: 15_000, maxBuffer: 8 * 1024 * 1024 })).stdout
  } catch {
    return ''
  }
}

async function collectNetwork() {
  const listeners = parseListeners(await ss(['-H', '-tlnp']))
  lastListeners = listeners
  const learning = !state.initialized.listeners
  const known = new Set(state.listeners)
  emit(newListeners(listeners, known, learning))
  state.listeners = [...known].slice(-500)
  state.initialized.listeners = true
  const established = parseConnections(await ss(['-H', '-tnp', 'state', 'established']))
  const synSent = parseConnections(await ss(['-H', '-tnp', 'state', 'syn-sent']))
  emit(scanConnections(established, { synSent, listening: new Set(listeners.map((l) => l.port)) }))
}

// ───────────── honeypot SSH ─────────────

const HONEYPOT_LOG = process.env.SENTINEL_HONEYPOT_LOG || '/var/lib/deplay-honeypot/sessions.jsonl'
const honeypotSessions = new Map()

async function collectHoneypot() {
  const lines = readNew(HONEYPOT_LOG, { fromStart: ONCE })
  emit(scanHoneypot(lines, honeypotSessions))
}

// ───────────── intégrité ─────────────

const WATCH_FILES = ['/etc/passwd', '/etc/shadow', '/etc/group', '/etc/gshadow', '/etc/sudoers', '/etc/hosts', '/etc/environment', '/etc/profile', '/etc/bash.bashrc', '/etc/ld.so.preload', '/etc/crontab', '/etc/rc.local', '/etc/nsswitch.conf', '/root/.ssh/authorized_keys', '/root/.bashrc', '/root/.profile', '/root/.bash_profile']
const WATCH_DIRS = [['/etc/sudoers.d', 1], ['/etc/ssh', 2], ['/etc/pam.d', 1], ['/etc/security', 1], ['/etc/cron.d', 1], ['/etc/cron.daily', 1], ['/etc/cron.hourly', 1], ['/etc/cron.weekly', 1], ['/etc/cron.monthly', 1], ['/etc/profile.d', 1], ['/etc/systemd/system', 2], ['/var/spool/cron/crontabs', 1], ['/etc/ufw', 1], ['/etc/docker', 1]]
const TEXT_WATCH = new Set(['/etc/passwd', '/etc/group'])

function walk(dir, depth, out) {
  let entries
  try { entries = readdirSync(dir, { withFileTypes: true }) } catch { return }
  for (const entry of entries) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) { if (depth > 1) walk(path, depth - 1, out) } else out.push(path)
  }
}

function snapshotFiles() {
  const list = [...WATCH_FILES]
  for (const [dir, depth] of WATCH_DIRS) walk(dir, depth, list)
  try {
    for (const home of readdirSync('/home')) for (const name of ['.ssh/authorized_keys', '.bashrc', '.profile', '.bash_profile']) list.push(join('/home', home, name))
  } catch { /* pas de /home */ }
  const hashes = {}
  const texts = {}
  for (const path of list) {
    try {
      const info = lstatSync(path)
      if (info.isSymbolicLink()) { hashes[path] = sha(`link:${readlinkSync(path)}`); continue }
      if (!info.isFile() || info.size > 2 * 1024 * 1024) continue
      const data = readFileSync(path)
      hashes[path] = sha(data)
      if (TEXT_WATCH.has(path) || /authorized_keys$/.test(path)) texts[path] = data.toString('utf8')
      // Les empreintes de mots de passe ne sont jamais gardées : seulement une empreinte de chaque ligne
      if (path === '/etc/shadow') texts[path] = data.toString('utf8').split('\n').map((line) => `${line.split(':')[0]}:${sha(line).slice(0, 12)}`).join('\n')
    } catch { /* fichier absent ou illisible */ }
  }
  return { hashes, texts }
}

async function collectIntegrity() {
  const { hashes, texts } = snapshotFiles()
  if (state.initialized.files) {
    const describe = (path, kind) => {
      if (kind === 'changed' || kind === 'added') {
        if (path === '/etc/passwd' || path === '/etc/group') return describeAccounts(state.texts[path] ?? '', texts[path] ?? '')
        if (path === '/etc/shadow') return describeAccounts(state.texts[path] ?? '', texts[path] ?? '', true)
        if (/authorized_keys$/.test(path)) return describeKeys(state.texts[path] ?? '', texts[path] ?? '', sha)
      }
      return ''
    }
    emit(diffFiles(state.files, hashes, { describe }))
  }
  state.files = hashes
  state.texts = texts
  state.initialized.files = true

  // Le code de l'application : une modification d'un fichier suivi par Git (hors déploiement) est une altération
  try {
    const out = (await run('git', ['-c', `safe.directory=${APP}`, '-C', APP, '--no-optional-locks', 'status', '--porcelain', '--untracked-files=no'], { timeout: 20_000 })).stdout.trim()
    if (out) {
      const names = out.split('\n').map((line) => line.slice(3)).slice(0, 12)
      emit([finding('host', 'integrity.app-modified', 'high', `${out.split('\n').length} file(s) of the Deplay code were modified on the server`, `${names.join(', ')}. Updates go through git: a change made by hand, or by an attacker, shows up here.`, 'git', `integrity.app-modified:${sha(out).slice(0, 12)}`, { data: { files: names } })])
    }
  } catch { /* dépôt absent ou git indisponible */ }

  // Les scripts lancés en root par sudo ne doivent pas pouvoir être modifiés par l'utilisateur de l'application
  const bad = deployPermissions()
  if (bad.length) emit([finding('host', 'integrity.deploy-perms', 'high', 'Root-run scripts can be modified by other users', `${bad.slice(0, 6).join(', ')}. The application user runs these scripts as root through sudo: if it can rewrite them, compromising the application gives root.`, 'deploy', `integrity.deploy-perms:${sha(bad.join()).slice(0, 12)}`, { data: { files: bad.slice(0, 20) } })])
}

function deployPermissions() {
  const bad = []
  const list = []
  for (const sub of ['deploy', 'config']) {
    list.push(join(APP, sub))
    walk(join(APP, sub), 4, list)
  }
  for (const path of list) {
    try {
      const info = lstatSync(path)
      if (info.isSymbolicLink()) continue
      const worldWritable = (info.mode & 0o002) !== 0
      const groupWritable = (info.mode & 0o020) !== 0 && info.gid !== 0
      if (info.uid !== 0 || worldWritable || groupWritable) bad.push(path.replace(`${APP}/`, ''))
    } catch { /* disparu */ }
  }
  return bad
}

// Les programmes setuid se trouvent dans les dossiers du système ; un pirate en dépose aussi dans les dossiers modifiables.
// Pas de balayage de tout le disque (les projets et les images de conteneurs le rendent très lent) : ces dossiers seulement.
const SUID_DIRS = ['/usr', '/bin', '/sbin', '/lib', '/lib64', '/etc', '/root', '/tmp', '/var/tmp', '/dev/shm', '/opt', '/var/www', '/srv']
const SUID_PRUNE = ['/opt/deplay/storage', '/opt/deplay/node_modules', '/opt/deplay/.output', '/usr/share', '/usr/lib/node_modules']

async function collectSuid() {
  let out = ''
  const prune = SUID_PRUNE.flatMap((path, i) => (i ? ['-o', '-path', path] : ['-path', path]))
  const args = [...SUID_DIRS.filter((dir) => existsSync(dir)), '-xdev', '(', ...prune, ')', '-prune', '-o', '-type', 'f', '-perm', '-4000', '-print']
  try {
    out = (await run('nice', ['-n', '19', 'find', ...args], { timeout: 120_000, maxBuffer: 4 * 1024 * 1024 })).stdout
  } catch (error) {
    out = error.stdout ?? ''
  }
  const current = out.split('\n').filter(Boolean)
  if (state.initialized.suid) {
    const known = new Set(state.suid)
    for (const path of current.filter((item) => !known.has(item))) {
      emit([finding('host', 'integrity.suid-new', 'high', `A new program can run as root: ${path}`, 'It has the setuid bit. Attackers plant setuid binaries to keep root access. If a package update installed it, ignore this.', path, `integrity.suid-new:${path}`, { data: { path } })])
    }
  }
  state.suid = current
  state.initialized.suid = true
}

// ───────────── durcissement ─────────────

async function collectPosture() {
  const facts = { listeners: lastListeners, outdatedProcesses: procInfo.outdated }
  try {
    const out = (await run('sshd', ['-T'], { timeout: 10_000 })).stdout
    facts.sshd = Object.fromEntries(out.split('\n').map((line) => { const i = line.indexOf(' '); return i > 0 ? [line.slice(0, i), line.slice(i + 1).trim()] : [line, ''] }))
  } catch { /* sshd -T indisponible */ }
  try {
    facts.ufwActive = /^ENABLED=yes/m.test(readFileSync('/etc/ufw/ufw.conf', 'utf8'))
    facts.ufwOpen = ufwOpenPorts(readFileSync('/etc/ufw/user.rules', 'utf8'))
  } catch { facts.ufwActive = false }
  const active = async (unit) => { try { return (await run('systemctl', ['is-active', unit], { timeout: 5000 })).stdout.trim() === 'active' } catch { return false } }
  facts.fail2ban = await active('fail2ban')
  facts.auditd = await active('auditd')
  facts.unattended = await active('unattended-upgrades')
  facts.rebootRequired = existsSync('/var/run/reboot-required')
  try {
    const out = (await run('apt-get', ['-s', '-o', 'Debug::NoLocking=1', 'dist-upgrade'], { timeout: 60_000, maxBuffer: 8 * 1024 * 1024 })).stdout
    facts.securityUpgrades = out.split('\n').filter((line) => line.startsWith('Inst ') && /-security/.test(line)).length
  } catch { /* apt indisponible */ }
  try {
    const shadow = readFileSync('/etc/shadow', 'utf8').split('\n').filter(Boolean)
    facts.emptyPasswords = shadow.filter((line) => line.split(':')[1] === '').map((line) => line.split(':')[0])
    facts.uid0 = readFileSync('/etc/passwd', 'utf8').split('\n').filter((line) => line.split(':')[2] === '0' && line.split(':')[0] !== 'root').map((line) => line.split(':')[0])
    facts.dockerGroup = (readFileSync('/etc/group', 'utf8').split('\n').find((line) => line.startsWith('docker:')) ?? '').split(':')[3]?.split(',').filter(Boolean) ?? []
  } catch { /* fichiers illisibles */ }
  facts.deployPerms = deployPermissions()
  const checks = postureChecks(facts)
  if (!ONCE) atomicWrite(files.posture, JSON.stringify({ at: new Date().toISOString(), host: hostname(), checks }))
  else status.postureReport = checks.map((check) => `${check.status.padEnd(4)} ${check.id}: ${check.detail}`).slice(0, 40)
}

// ───────────── boucle ─────────────

const collectors = [
  { name: 'auth', every: 5_000, fn: collectAuth },
  { name: 'web', every: 10_000, fn: collectWeb },
  { name: 'honeypot', every: 5_000, fn: collectHoneypot },
  { name: 'processes', every: 30_000, fn: collectProcesses },
  { name: 'network', every: 30_000, fn: collectNetwork },
  { name: 'integrity', every: 5 * 60_000, fn: collectIntegrity },
  { name: 'suid', every: 3_600_000, fn: collectSuid },
  { name: 'posture', every: 3_600_000, fn: collectPosture, after: 'network' },
]

async function tick(collector) {
  const started = Date.now()
  try {
    await collector.fn()
    status[collector.name] = { at: new Date().toISOString(), ms: Date.now() - started, error: '' }
  } catch (error) {
    status[collector.name] = { at: new Date().toISOString(), ms: Date.now() - started, error: String(error.message).slice(0, 200) }
    emit([finding('host', 'sentinel.error', 'low', `The sentinel check “${collector.name}” failed`, String(error.stack ?? error.message).slice(0, 400), collector.name, `sentinel.error:${collector.name}:${new Date().toISOString().slice(0, 13)}`)])
  }
}

function heartbeat() {
  if (ONCE) return
  atomicWrite(files.heartbeat, JSON.stringify({ at: new Date().toISOString(), version: VERSION, pid: process.pid, host: hostname(), startedAt: new Date(START).toISOString(), hash: ownHash, seq: state.seq, counters, collectors: status }))
}

async function main() {
  if (!ONCE) {
    // Le dossier est créé par update.sh (root:deplay, setgid : les fichiers qu'on y crée sont lisibles par l'application) ; on n'en change pas les droits
    mkdirSync(DIR, { recursive: true, mode: 0o750 })
  }
  setupAuth()
  if (ONCE) {
    const skipOnce = new Set((process.env.SENTINEL_SKIP || '').split(',').filter(Boolean))
    for (const collector of collectors) if (!skipOnce.has(collector.name)) await tick(collector)
    // Deuxième passage : la mesure de CPU et les constats « nouveaux » n'ont de sens qu'après un premier état
    const byKind = {}
    for (const record of collected) {
      const entry = (byKind[`${record.severity} ${record.kind}`] ??= { n: 0, sample: [] })
      entry.n++
      if (entry.sample.length < 3) entry.sample.push(record.title)
    }
    console.log(JSON.stringify({ counters, status, byKind, posture: status.postureReport }, null, 2))
    return
  }
  const skip = new Set((process.env.SENTINEL_SKIP || '').split(',').filter(Boolean))
  const lastRun = new Map()
  const running = new Set()
  // Chaque contrôle tourne à son rythme, sans attendre les autres : un balayage lent (mises à jour, SUID) ne retarde ni les journaux ni les processus
  const loop = () => {
    const now = Date.now()
    for (const collector of collectors) {
      if (skip.has(collector.name) || running.has(collector.name) || now - (lastRun.get(collector.name) ?? 0) < collector.every) continue
      lastRun.set(collector.name, now)
      running.add(collector.name)
      tick(collector).finally(() => { running.delete(collector.name); heartbeat() })
    }
    // Constats agrégés (force brute, balayages web) toutes les 30 secondes
    if (now - (lastRun.get('flush') ?? 0) >= 30_000) {
      lastRun.set('flush', now)
      emit(auth.flush())
      emit(web.flush())
      rotateEvents()
      saveState()
    }
    heartbeat()
  }
  heartbeat()
  loop()
  const timer = setInterval(() => { try { loop() } catch (error) { console.error('sentinel loop:', error) } }, 5_000)
  const stop = () => { clearInterval(timer); saveState(); heartbeat(); process.exit(0) }
  process.on('SIGTERM', stop)
  process.on('SIGINT', stop)
}

main().catch((error) => { console.error('sentinel failed:', error); process.exit(1) })
