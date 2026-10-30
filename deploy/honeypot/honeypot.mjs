#!/usr/bin/env node
// Faux serveur SSH sur le port 22 : le vrai sshd a déménagé sur un autre port (deploy/ssh/10-deplay-port.conf).
// Quiconque se connecte ici et devine un mot de passe « entre » dans un faux shell qui n'exécute jamais rien : chaque
// commande tapée reçoit un avertissement différent, avec humour, de plus en plus étrange (deploy/honeypot/jokes.mjs).
//
// Tourne sous un compte système dédié, sans domicile, sans droit (deploy/systemd/deplay-honeypot.service) : seule la
// capacité CAP_NET_BIND_SERVICE lui permet d'écouter le port 22. Il n'a accès ni à l'application, ni à ses secrets, ni à
// aucun fichier réel : son seul effet de bord est d'ajouter une ligne à son propre journal (SESSION_LOG), lu par la
// sentinelle (deploy/sentinel/sentinel.mjs → collectHoneypot) qui en fait des constats dans la page Threats.
//
// Usage : node honeypot.mjs   (service : deploy/systemd/deplay-honeypot.service)
import ssh2 from 'ssh2'
import { appendFileSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'

const { Server } = ssh2
import { dirname, join } from 'node:path'
import { reply, PROMPT, FAREWELL, MAX_COMMANDS_MESSAGE } from './jokes.mjs'

const START = Date.now()

const PORT = Number(process.env.HONEYPOT_PORT || 22)
const HOST_KEY = process.env.HONEYPOT_HOST_KEY || '/var/lib/deplay-honeypot/host.key'
const LOG = process.env.HONEYPOT_LOG || '/var/lib/deplay-honeypot/sessions.jsonl'
const HEARTBEAT = process.env.HONEYPOT_HEARTBEAT || join(dirname(LOG), 'heartbeat.json')
const MAX_CONCURRENT = Number(process.env.HONEYPOT_MAX_CONCURRENT || 40)
const MAX_COMMANDS = Number(process.env.HONEYPOT_MAX_COMMANDS || 25)
const MAX_SESSION_MS = Number(process.env.HONEYPOT_MAX_SESSION_MS || 10 * 60_000)
const MAX_CONN_PER_IP = Number(process.env.HONEYPOT_MAX_CONN_PER_IP || 20)
const WINDOW_MS = 5 * 60_000

const clip = (value, length) => String(value ?? '').slice(0, length)

try { mkdirSync(dirname(LOG), { recursive: true, mode: 0o750 }) } catch { /* déjà là */ }

// Limite la taille du journal : un honeypot très sollicité (ou volontairement inondé) ne doit jamais remplir le disque.
// Une seule sauvegarde gardée, comme la sentinelle le fait pour ses propres événements.
const LOG_MAX_BYTES = 20 * 1024 * 1024
function rotateLogIfNeeded() {
  try { if (statSync(LOG).size > LOG_MAX_BYTES) renameSync(LOG, join(dirname(LOG), 'sessions.1.jsonl')) } catch { /* pas encore de fichier */ }
}

function log(entry) {
  try {
    rotateLogIfNeeded()
    appendFileSync(LOG, JSON.stringify({ at: new Date().toISOString(), ...entry }) + '\n', { mode: 0o640 })
  } catch { /* le disque est plein ou le dossier a disparu : tant pis, on continue d'amuser */ }
}

// ───────────── limites (un honeypot ne doit jamais devenir, lui, un problème de disponibilité) ─────────────

let active = 0
const perIp = new Map() // ip → { count, windowStart }
const counters = { connects: 0, logins: 0, commands: 0 }

// Sessions dont le « disconnect » n'a pas encore été journalisé : sessionId → { ip, commands }. Sans ce suivi, un
// redémarrage du service (mise à jour, incident, ou simplement `systemctl restart`) laisse toute session en cours
// sans ligne de fin dans le journal — sentinel-admin, qui ne voit alors jamais de `disconnect` pour elles, les garde
// « actives » indéfiniment dans sa base, même après la mort du process qui les tenait.
const openSessions = new Map()
function endSession(sessionId, ip) {
  const entry = openSessions.get(sessionId)
  if (!entry) return
  openSessions.delete(sessionId)
  log({ event: 'disconnect', ip, sessionId, commands: entry.commands })
}

// Adresses déjà venues (une session précédente, terminée ou non) : pas besoin de refaire le coup du premier mot de
// passe refusé, elles ont déjà vu l'entrée « normale » une fois. Bornée en taille : un simple registre de passage,
// pas une donnée précieuse (tout est de toute façon dans le journal, lu par sentinel-admin).
const seenIps = new Set()
const SEEN_IPS_MAX = 20_000

// Signe de vie, lu par sentinel-admin (séparé de la sentinelle du serveur : le honeypot a son propre battement)
function heartbeat() {
  try {
    writeFileSync(HEARTBEAT, JSON.stringify({ at: new Date().toISOString(), startedAt: new Date(START).toISOString(), pid: process.pid, port: PORT, active, counters }), { mode: 0o640 })
  } catch { /* le dossier a disparu : tant pis, la prochaine commande l'aura peut-être recréé */ }
}
setInterval(heartbeat, 20_000).unref()
heartbeat()

function rateLimited(ip) {
  const now = Date.now()
  const entry = perIp.get(ip)
  if (!entry || now - entry.windowStart > WINDOW_MS) { perIp.set(ip, { count: 1, windowStart: now }); return false }
  entry.count++
  return entry.count > MAX_CONN_PER_IP
}
setInterval(() => { const now = Date.now(); for (const [ip, e] of perIp) if (now - e.windowStart > WINDOW_MS) perIp.delete(ip) }, 60_000).unref()

// ───────────── le faux shell d'une session ─────────────

function runShell(stream, ctx) {
  let buffer = ''
  let count = 0
  let closed = false
  const finish = (message) => {
    if (closed) return
    closed = true
    if (message) stream.write(message.replace(/\n/g, '\r\n'))
    endSession(ctx.sessionId, ctx.ip)
    stream.end()
  }
  const timer = setTimeout(() => finish(FAREWELL), MAX_SESSION_MS)
  stream.write(PROMPT)
  stream.on('data', (chunk) => {
    for (const byte of chunk) {
      if (closed) break
      if (byte === 13 || byte === 10) { // Entrée
        const command = buffer.trim()
        buffer = ''
        stream.write('\r\n')
        if (!command) { stream.write(PROMPT); continue }
        if (/^(exit|logout|quit)$/i.test(command)) { finish('logout\r\n' + FAREWELL); break }
        count++
        counters.commands++
        const openEntry = openSessions.get(ctx.sessionId)
        if (openEntry) openEntry.commands = count
        const response = reply(command, count)
        log({ event: 'command', ip: ctx.ip, sessionId: ctx.sessionId, user: ctx.user, index: count, command: clip(command, 500), response: clip(response, 500) })
        if (count > MAX_COMMANDS) { finish(MAX_COMMANDS_MESSAGE); break }
        stream.write(response.replace(/\n/g, '\r\n') + '\r\n' + PROMPT)
      } else if (byte === 127 || byte === 8) { // Retour arrière
        if (buffer.length) { buffer = buffer.slice(0, -1); stream.write('\b \b') }
      } else if (byte === 3) { // Ctrl-C
        buffer = ''
        stream.write('^C\r\n' + PROMPT)
      } else if (byte === 4 && !buffer) { // Ctrl-D sur une ligne vide
        finish('logout\r\n' + FAREWELL)
        break
      } else if (byte >= 32 && byte < 127 && buffer.length < 1000) { // texte imprimable seulement (les séquences de touches fléchées etc. sont ignorées)
        buffer += String.fromCharCode(byte)
        stream.write(String.fromCharCode(byte))
      }
    }
  })
  stream.on('close', () => { clearTimeout(timer); finish() })
  stream.on('error', () => {})
}

function runExec(stream, command, ctx) {
  counters.commands++
  const openEntry = openSessions.get(ctx.sessionId)
  if (openEntry) openEntry.commands = 1
  const response = reply(command, 1)
  log({ event: 'exec', ip: ctx.ip, sessionId: ctx.sessionId, user: ctx.user, command: clip(command, 500), response: clip(response, 500) })
  stream.write(response.replace(/\n/g, '\r\n') + '\r\n')
  stream.exit(1)
  stream.end()
}

// ───────────── serveur ─────────────

function start() {
  let hostKey
  try { hostKey = readFileSync(HOST_KEY) } catch (err) {
    console.error(`honeypot: host key missing at ${HOST_KEY} (generate it with: ssh-keygen -t ed25519 -f ${HOST_KEY} -N '')`)
    process.exit(1)
  }

  // Sans ceci, ssh2 s'annonce comme "ssh2js1.17.0srv" : un simple `nmap -sV` démasquerait tout de suite le piège.
  const server = new Server({ hostKeys: [hostKey], ident: 'OpenSSH_9.6p1 Ubuntu-3ubuntu13.5' }, (client, info) => {
    const ip = info.ip
    const sessionId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
    if (active >= MAX_CONCURRENT || rateLimited(ip)) { client.end(); return }
    active++
    counters.connects++
    const returning = seenIps.has(ip)
    if (seenIps.size >= SEEN_IPS_MAX) seenIps.clear() // registre de passage, pas un vrai état à préserver à tout prix
    seenIps.add(ip)
    let tries = 0
    let user = ''
    openSessions.set(sessionId, { ip, commands: 0 })
    log({ event: 'connect', ip, sessionId, port: info.port, client: clip(info.header?.identRaw, 200), returning })

    client.on('authentication', (authCtx) => {
      user = clip(authCtx.username, 80)
      if (authCtx.method === 'password') {
        tries++
        // Le premier essai échoue toujours (un vrai serveur se trompe parfois) : plus crédible qu'une réussite
        // immédiate. Sauf pour une adresse déjà venue dans une session précédente : inutile de refaire le même
        // numéro à quelqu'un qui l'a déjà vu, on lui rend directement le faux shell. `accepted` (pas seulement
        // `tries`) dit explicitement si CETTE tentative a marché : indispensable pour les lecteurs du journal
        // (deploy/sentinel/lib.mjs, sentinel-admin), sinon ils ne peuvent plus déduire l'acceptation du seul nombre
        // d'essais une fois ce raccourci en place.
        const accepted = tries > 1 || returning
        log({ event: 'auth', ip, sessionId, user, password: clip(authCtx.password, 80), tries, accepted })
        if (!accepted) return authCtx.reject(['password'])
        counters.logins++
        return authCtx.accept()
      }
      if (authCtx.method === 'none') return authCtx.reject(['password'])
      authCtx.reject(['password'])
    })

    client.on('ready', () => {
      client.on('session', (accept) => {
        const session = accept()
        session.on('pty', (accept) => accept && accept())
        session.on('window-change', (accept) => accept && accept())
        session.on('shell', (accept) => runShell(accept(), { ip, sessionId, user }))
        session.on('exec', (accept, _reject, info) => runExec(accept(), info.command, { ip, sessionId, user }))
      })
    })

    // Filet de sécurité : couvre une session `exec` (jamais passée par runShell/finish) et toute fermeture abrupte
    // (erreur réseau, client qui raccroche sans dire « exit ») — endSession() est sans effet si déjà journalisée.
    client.on('close', () => { active--; endSession(sessionId, ip) })
    client.on('error', () => {})
  })

  server.on('error', (err) => console.error('honeypot: server error', err.message))
  server.listen(PORT, '0.0.0.0', () => console.log(`honeypot: listening on ${PORT}`))

  // Arrêt propre (mise à jour, incident, `systemctl restart`) : journaliser un `disconnect` pour chaque session
  // encore ouverte avant de quitter, plutôt que de laisser le prochain `systemctl stop` effacer ce qui les tenait
  // actives sans jamais le dire à qui lit le journal (sentinel-admin, qui sinon les garde « actives » pour toujours).
  function shutdown(signal) {
    console.log(`honeypot: ${signal} received, closing ${openSessions.size} open session(s)`)
    for (const [sessionId, entry] of openSessions) log({ event: 'disconnect', ip: entry.ip, sessionId, commands: entry.commands })
    openSessions.clear()
    process.exit(0)
  }
  process.on('SIGTERM', () => shutdown('SIGTERM'))
  process.on('SIGINT', () => shutdown('SIGINT'))
}

start()
