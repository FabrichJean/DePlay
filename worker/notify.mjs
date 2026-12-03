// Notifications : e-mail (SMTP) et webhook (Slack, Discord ou JSON).
// Le worker et l'application déposent des lignes dans la table Notification ; l'application les envoie (reprises comprises).
// Module partagé, sans dépendance obligatoire : nodemailer n'est chargé que pour envoyer un e-mail.
//
// Sécurité du webhook : c'est le serveur qui appelle une adresse choisie par l'utilisateur. Sont refusés : tout ce qui n'est pas https sur le
// port 443, les identifiants dans l'adresse, les adresses IP écrites en clair, et tout nom qui pointe vers une adresse privée, locale, réservée
// ou vers une adresse de ce serveur. La vérification se fait au moment de la connexion (pas avant) : un changement de DNS entre deux
// n'ouvre rien. Les redirections ne sont pas suivies.
import dns from 'node:dns'
import https from 'node:https'
import net from 'node:net'
import os from 'node:os'
import { openSecret } from './secrets.mjs'
import { appUrl, mailFrom } from '../utils/platform-urls.mjs'

export const EVENTS = [
  { key: 'build.failed', label: 'A deployment fails', hint: 'The build or the start of your project fails.', default: true },
  { key: 'build.succeeded', label: 'A deployment succeeds', hint: 'Every successful deployment, including rollbacks.', default: false },
  { key: 'site.down', label: 'A site or service goes down', hint: 'It did not answer for 3 minutes in a row.', default: true },
  { key: 'site.recovered', label: 'A site or service comes back', hint: 'Sent once after an outage, with its length.', default: true },
  { key: 'cron.failed', label: 'A scheduled task fails', hint: 'Sent for the first failure in a row.', default: true },
  { key: 'service.stopped', label: 'A service is stopped by a limit', hint: 'A Docker service wrote more data than its limits allow.', default: true },
]
const EVENT_KEYS = new Set(EVENTS.map((event) => event.key))
export const isEventKey = (key) => EVENT_KEYS.has(key)

const MAX_PER_HOUR = 30
const RETRY_DELAYS_MS = [60_000, 5 * 60_000, 30 * 60_000]
const MAX_ATTEMPTS = RETRY_DELAYS_MS.length + 1
const APP_URL = () => appUrl()

// ───────────── Configuration ─────────────

export const mailConfigured = () => Boolean(process.env.DEPLAY_SMTP_URL)
export const platformChannels = () => ({ email: process.env.DEPLAY_ALERT_EMAIL || '', webhook: process.env.DEPLAY_ALERT_WEBHOOK || '' })

// ───────────── Textes des notifications ─────────────

const clip = (text, length) => (String(text ?? '').length > length ? `${String(text).slice(0, length - 1)}…` : String(text ?? ''))

/** Titre, texte, niveau et lien d'un événement. `ctx` : project, url, reason, duration, commit, job, code, downtime… */
export function compose(kind, ctx = {}) {
  const project = ctx.project || 'your project'
  const link = ctx.projectId ? `/projects/${ctx.projectId}` : ''
  switch (kind) {
    case 'build.failed':
      return { level: 'danger', link, title: `Deployment failed: ${project}`, body: `${clip(ctx.reason || 'The build did not finish.', 300)}${ctx.commit ? `\nCommit ${ctx.commit}` : ''}\nThe previous version, if any, keeps running unless the new one had already replaced it.` }
    case 'build.succeeded':
      return { level: 'success', link, title: `${ctx.rollback ? 'Rolled back' : 'Deployed'}: ${project}`, body: `${ctx.url ? `Live at ${ctx.url}` : 'Live.'}${ctx.duration ? `\nTook ${ctx.duration}.` : ''}${ctx.commit ? `\nCommit ${ctx.commit}` : ''}` }
    case 'site.down':
      return { level: 'danger', link, title: `Down: ${project}`, body: `${ctx.url || project} did not answer for ${ctx.minutes || 3} minutes.\n${clip(ctx.reason || '', 200)}`.trim() }
    case 'site.recovered':
      return { level: 'success', link, title: `Back online: ${project}`, body: `${ctx.url || project} answers again${ctx.downtime ? ` after ${ctx.downtime}` : ''}.` }
    case 'service.stopped':
      return { level: 'danger', link, title: `Stopped: ${project}`, body: `${clip(ctx.reason || 'The service went beyond a limit.', 300)}\nFree some space, then redeploy the service to start it again.` }
    case 'cron.failed':
      return { level: 'warning', link, title: `Scheduled task failed: ${ctx.job || 'task'} (${project})`, body: `${clip(ctx.reason || 'The task failed.', 300)}\nSchedule: ${ctx.schedule || '—'} (UTC).` }
    default:
      return { level: ctx.level || 'info', link: ctx.link || '', title: clip(ctx.title || kind, 150), body: clip(ctx.body || '', 1000) }
  }
}

// ───────────── Adresses autorisées pour un webhook ─────────────

const blocked = new net.BlockList()
for (const [network, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24],
  ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
]) blocked.addSubnet(network, prefix, 'ipv4')
for (const [network, prefix] of [
  ['::', 128], ['::1', 128], ['64:ff9b::', 96], ['100::', 64], ['2001::', 32], ['2001:db8::', 32], ['2002::', 16], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8],
]) blocked.addSubnet(network, prefix, 'ipv6')

function ownAddresses() {
  const list = []
  for (const addresses of Object.values(os.networkInterfaces())) for (const entry of addresses ?? []) list.push(entry)
  return list
}

/** Vrai si l'adresse est publique et n'est pas une adresse de cette machine. */
export function isPublicAddress(address) {
  const family = net.isIP(address)
  if (!family) return false
  const type = family === 4 ? 'ipv4' : 'ipv6'
  // Adresse IPv4 écrite en IPv6 (::ffff:a.b.c.d) : refusée telle quelle (BlockList la confondrait avec l'IPv4 correspondante)
  if (family === 6 && /^(0{0,4}:){2,5}ffff:/i.test(address)) return false
  if (blocked.check(address, type)) return false
  return !ownAddresses().some((own) => own.address === address)
}

/** Vérifie la forme de l'adresse d'un webhook (synchrone). Renvoie l'objet URL ou lève une erreur lisible. */
export function parseWebhookUrl(raw) {
  let url
  try { url = new URL(String(raw ?? '').trim()) } catch { throw new Error('This is not a valid address.') }
  if (url.protocol !== 'https:') throw new Error('The address must start with https://')
  if (url.username || url.password) throw new Error('The address must not contain a user name or password.')
  if (url.port && url.port !== '443') throw new Error('Only the standard HTTPS port (443) is allowed.')
  if (net.isIP(url.hostname.replace(/^\[|\]$/g, ''))) throw new Error('Use a host name, not an IP address.')
  if (!url.hostname.includes('.') || /\.(local|internal|localhost|lan|home|corp)$/i.test(url.hostname)) throw new Error('This host name is not public.')
  if (String(raw).length > 500) throw new Error('The address is too long.')
  return url
}

function guardedLookup(hostname, options, callback) {
  dns.lookup(hostname, { all: true, verbatim: true }, (error, addresses) => {
    if (error) return callback(error)
    if (!addresses.length || addresses.some((entry) => !isPublicAddress(entry.address))) {
      return callback(new Error('this host name points to a private or reserved address'))
    }
    if (options?.all) return callback(null, addresses)
    return callback(null, addresses[0].address, addresses[0].family)
  })
}

/** Résout le nom et refuse s'il pointe vers une adresse non publique (retour d'information à l'enregistrement). */
export async function assertPublicHost(url) {
  await new Promise((done, fail) => guardedLookup(url.hostname, {}, (error) => (error ? fail(error) : done())))
}

/** POST JSON vers un webhook, avec les garde-fous ci-dessus. Lève une erreur si la réponse n'est pas 2xx. */
export function postJson(rawUrl, payload, { timeoutMs = 8000 } = {}) {
  const url = parseWebhookUrl(rawUrl)
  const body = Buffer.from(JSON.stringify(payload))
  return new Promise((done, fail) => {
    const request = https.request(
      {
        method: 'POST',
        hostname: url.hostname,
        port: 443,
        path: `${url.pathname}${url.search}`,
        lookup: guardedLookup,
        timeout: timeoutMs,
        headers: { 'content-type': 'application/json', 'content-length': body.length, 'user-agent': 'Deplay-Notifications/1' },
      },
      (response) => {
        response.resume()
        response.on('end', () => {
          if (response.statusCode >= 200 && response.statusCode < 300) done({ status: response.statusCode })
          else fail(new Error(`the webhook answered HTTP ${response.statusCode}`))
        })
      },
    )
    request.on('timeout', () => request.destroy(new Error('the webhook did not answer in time')))
    request.on('error', (error) => fail(new Error(clip(error.message, 160))))
    request.end(body)
  })
}

// Slack et Discord n'acceptent pas le même corps ; tout autre service reçoit un JSON complet qui contient aussi « text »
export function webhookBody(rawUrl, note) {
  const host = new URL(rawUrl).hostname.toLowerCase()
  const link = note.link ? (note.link.startsWith('http') ? note.link : `${APP_URL()}${note.link}`) : ''
  const lines = `${note.title}\n${note.body || ''}${link ? `\n${link}` : ''}`.trim()
  if (host === 'hooks.slack.com') return { text: clip(`*${note.title}*\n${note.body || ''}${link ? `\n<${link}|Open in Deplay>` : ''}`, 3000) }
  if (/(^|\.)discord(app)?\.com$/.test(host)) return { username: 'Deplay', content: clip(`**${note.title}**\n${note.body || ''}${link ? `\n${link}` : ''}`, 1900) }
  return { source: 'deplay', event: note.kind, level: note.level, title: note.title, body: note.body || '', link, project: note.project || '', at: new Date().toISOString(), text: clip(lines, 3000) }
}

// ───────────── E-mail ─────────────

let transport
async function mailTransport() {
  if (!mailConfigured()) throw new Error('e-mail is not configured on this server')
  if (!transport) {
    const { default: nodemailer } = await import('nodemailer')
    transport = nodemailer.createTransport(process.env.DEPLAY_SMTP_URL)
  }
  return transport
}

const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char])
const COLORS = { danger: '#ef4444', warning: '#f59e0b', success: '#22c55e', info: '#3b82f6' }

async function sendMail(to, note, { platform = false } = {}) {
  const sender = await mailTransport()
  const link = note.link ? (note.link.startsWith('http') ? note.link : `${APP_URL()}${note.link}`) : ''
  const footer = platform ? 'Platform alert from Deplay.' : `You receive this because you enabled notifications in your Deplay settings: ${APP_URL()}/settings?tab=notifications`
  const text = `${note.title}\n\n${note.body || ''}\n${link ? `\n${link}\n` : ''}\n--\n${footer}`
  const html = `<div style="font:15px/1.5 system-ui,sans-serif;color:#111"><div style="border-left:4px solid ${COLORS[note.level] || COLORS.info};padding:2px 14px"><h2 style="margin:0 0 6px;font-size:17px">${escapeHtml(note.title)}</h2><p style="margin:0;white-space:pre-line">${escapeHtml(note.body || '')}</p>${link ? `<p style="margin:12px 0 0"><a href="${escapeHtml(link)}">Open in Deplay</a></p>` : ''}</div><p style="margin:18px 0 0;font-size:12px;color:#666">${escapeHtml(footer)}</p></div>`
  await sender.sendMail({
    from: mailFrom(),
    to,
    subject: clip(`[Deplay] ${note.title}`.replace(/[\r\n]+/g, ' '), 200),
    text,
    html,
  })
}

// ───────────── Dépôt et envoi ─────────────

const parseEvents = (json) => { try { const value = JSON.parse(json || '[]'); return Array.isArray(value) ? value.filter(isEventKey) : [] } catch { return [] } }

/** Dépose une notification pour un compte si ses préférences la veulent. Ne lève jamais d'erreur (une notification ne doit pas faire échouer un build). */
export async function notify(prisma, userId, kind, ctx = {}) {
  try {
    if (!userId || !isEventKey(kind)) return false
    const pref = await prisma.notificationPref.findUnique({ where: { userId } })
    if (!pref || !parseEvents(pref.events).includes(kind)) return false
    // La configuration SMTP n'est lue qu'à l'envoi (par l'application) : le worker n'a pas à la connaître
    const emailOn = pref.emailEnabled && pref.email
    const webhookOn = pref.webhookEnabled && pref.webhookUrl
    if (!emailOn && !webhookOn) return false
    const recent = await prisma.notification.count({ where: { userId, createdAt: { gte: new Date(Date.now() - 60 * 60_000) } } })
    if (recent >= MAX_PER_HOUR) return false
    const note = compose(kind, ctx)
    await prisma.notification.create({ data: { userId, kind, projectId: ctx.projectId || '', level: note.level, title: note.title, body: note.body, link: note.link } })
    return true
  } catch (error) {
    console.warn(`notification not queued: ${error.message}`)
    return false
  }
}

/** Alerte de la plateforme, pour l'administrateur (canaux de l'environnement). */
export async function notifyPlatform(prisma, kind, { level = 'warning', title, body = '', link = '' }) {
  try {
    const channels = platformChannels()
    if (!(channels.email && mailConfigured()) && !channels.webhook) return false
    await prisma.notification.create({ data: { userId: '', kind, level, title: clip(title, 150), body: clip(body, 1000), link } })
    return true
  } catch (error) {
    console.warn(`platform alert not queued: ${error.message}`)
    return false
  }
}

// Canaux d'une ligne : [{ name, run }]
function channelsFor(row, pref) {
  const note = { ...row, project: '' }
  const list = []
  if (!row.userId) {
    const platform = platformChannels()
    if (platform.email && mailConfigured()) list.push({ name: 'email', run: () => sendMail(platform.email, note, { platform: true }) })
    if (platform.webhook) list.push({ name: 'webhook', run: () => postJson(platform.webhook, webhookBody(platform.webhook, note)) })
    return list
  }
  if (!pref) return list
  if (pref.emailEnabled && pref.email && mailConfigured()) list.push({ name: 'email', run: () => sendMail(pref.email, note) })
  if (pref.webhookEnabled && pref.webhookUrl) {
    const url = openSecret(pref.webhookUrl)
    list.push({ name: 'webhook', run: () => postJson(url, webhookBody(url, note)) })
  }
  return list
}

/** Envoie une ligne de la file. Renvoie l'état de chaque canal ; les canaux déjà réussis à un essai précédent ne sont pas rejoués. */
async function deliver(prisma, row) {
  const pref = row.userId ? await prisma.notificationPref.findUnique({ where: { userId: row.userId } }) : null
  const done = (() => { try { return JSON.parse(row.result || '{}') } catch { return {} } })()
  const states = { ...done }
  const list = channelsFor(row, pref)
  if (!list.length) return { states: { none: 'no channel enabled' }, complete: true }
  for (const channel of list) {
    if (states[channel.name] === 'sent') continue
    try {
      await channel.run()
      states[channel.name] = 'sent'
    } catch (error) {
      states[channel.name] = `failed: ${clip(error.message, 160)}`
    }
  }
  return { states, complete: list.every((channel) => states[channel.name] === 'sent') }
}

/** Envoie les notifications en attente (à appeler toutes les quelques secondes). */
export async function processQueue(prisma, { limit = 10 } = {}) {
  const rows = await prisma.notification.findMany({ where: { status: 'pending', nextAttemptAt: { lte: new Date() } }, orderBy: { createdAt: 'asc' }, take: limit })
  let sent = 0
  for (const row of rows) {
    const claim = await prisma.notification.updateMany({ where: { id: row.id, status: 'pending', attempts: row.attempts }, data: { attempts: row.attempts + 1 } })
    if (claim.count !== 1) continue
    const attempts = row.attempts + 1
    try {
      const { states, complete } = await deliver(prisma, row)
      const result = JSON.stringify(states)
      if (complete) {
        await prisma.notification.update({ where: { id: row.id }, data: { status: 'sent', sentAt: new Date(), result } })
        sent++
      } else if (attempts >= MAX_ATTEMPTS) {
        await prisma.notification.update({ where: { id: row.id }, data: { status: 'failed', result } })
      } else {
        await prisma.notification.update({ where: { id: row.id }, data: { result, nextAttemptAt: new Date(Date.now() + RETRY_DELAYS_MS[attempts - 1]) } })
      }
    } catch (error) {
      await prisma.notification.update({ where: { id: row.id }, data: { status: attempts >= MAX_ATTEMPTS ? 'failed' : 'pending', result: clip(error.message, 200), nextAttemptAt: new Date(Date.now() + (RETRY_DELAYS_MS[attempts - 1] ?? 0)) } }).catch(() => {})
    }
  }
  return sent
}

/** Supprime les notifications terminées depuis plus de 30 jours. */
export async function pruneNotifications(prisma) {
  await prisma.notification.deleteMany({ where: { status: { in: ['sent', 'failed'] }, createdAt: { lt: new Date(Date.now() - 30 * 24 * 60 * 60_000) } } })
}

/** Envoi immédiat d'un message d'essai sur un canal, pour le bouton « Send a test ». Lève l'erreur du canal. */
export async function sendTest({ channel, email, webhookUrl }) {
  const note = { kind: 'test', level: 'info', title: 'Test notification', body: 'This is a test from Deplay. If you can read this, notifications reach you.', link: '/settings?tab=notifications', project: '' }
  if (channel === 'email') return sendMail(email, note)
  if (channel === 'webhook') return postJson(webhookUrl, webhookBody(webhookUrl, note))
  throw new Error('unknown channel')
}
