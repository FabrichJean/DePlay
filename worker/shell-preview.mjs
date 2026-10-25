// Liens publics d'aperçu : un serveur lancé dans un shell reçoit une adresse https://sh-<code>.<domaine>.
// nginx envoie ces adresses ici (deploy/nginx/deplay-previews.conf) ; le lien existe seulement tant que la session du shell dure.
// Ce que l'on expose est du code d'utilisateur, ouvert à tout Internet : le serveur
//   - ne parle qu'au port publié sur 127.0.0.1 par le conteneur de la session (jamais à autre chose),
//   - affiche d'abord une page d'avertissement aux navigateurs (comme ngrok), avec un cookie propre au lien,
//   - ne transmet jamais les cookies de la plateforme (Clerk) au serveur de l'utilisateur,
//   - rend « host-only » les cookies que le serveur de l'utilisateur dépose (pas de Domain=.domaine),
//   - borne les connexions, le débit et la taille des envois par lien.
import { randomBytes } from 'node:crypto'
import { createServer, request as httpRequest } from 'node:http'
import { connect } from 'node:net'

const MAX_CONNECTIONS_PER_LINK = 64
const MAX_REQUESTS_PER_10S = 300
const MAX_BODY_BYTES = 50 * 1024 * 1024
const UPSTREAM_TIMEOUT_MS = 120_000
const CONSENT_COOKIE = 'deplay_preview'
const CONTINUE_PATH = '/__deplay/continue'

// Cookies de la plateforme (Clerk) : jamais transmis au serveur de l'utilisateur
const PLATFORM_COOKIE = /^(__session|__client_uat|__clerk|clerk_|__refresh|__client|deplay[-_])/i
const HOP_BY_HOP = new Set(['connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'te', 'trailer', 'transfer-encoding', 'upgrade', 'proxy-connection'])

const page = (title, body) => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title>
<style>body{font:16px/1.55 system-ui,sans-serif;background:#0b0b0e;color:#e6e6e9;display:grid;place-items:center;min-height:100vh;margin:0;padding:24px}main{max-width:460px}h1{font-size:20px;margin:0 0 10px}p{color:#a1a1aa;margin:0 0 14px}a.btn{display:inline-block;background:#3b82f6;color:#fff;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:600}</style>
<main>${body}</main></html>`

const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch])

export function createPreview({ domain, log, onActivity }) {
  const links = new Map() // slug -> { slug, session, port, hostPort, createdAt, open, hits }

  function slugOf(hostHeader) {
    const host = String(hostHeader ?? '').split(':')[0].toLowerCase()
    return host.endsWith(`.${domain}`) ? host.slice(0, -(domain.length + 1)) : ''
  }

  // warning : afficher la page d'avertissement aux navigateurs (par défaut). L'utilisateur peut la désactiver pour un lien, par exemple pour une démonstration.
  // name : adresse choisie par l'utilisateur (<nom>.domaine), sinon un code aléatoire sh-<code>. expiresAt : fin du lien (ms), sinon la fin de la session.
  function create(session, port, hostPort, { warning = true, name = '', expiresAt = null } = {}) {
    const slug = name || `sh-${randomBytes(12).toString('hex')}`
    const link = { slug, session, port, hostPort, createdAt: Date.now(), open: 0, hits: [], warning, expiresAt }
    links.set(slug, link)
    return link
  }

  const remove = (slug) => links.delete(slug)
  const removeAll = (session) => { for (const [slug, link] of links) if (link.session === session) links.delete(slug) }
  const list = (session) => [...links.values()].filter((link) => link.session === session)
  const publicView = (link) => ({ slug: link.slug, port: link.port, url: `https://${link.slug}.${domain}`, createdAt: link.createdAt, warning: link.warning, expiresAt: link.expiresAt })

  // En-têtes envoyés au serveur de l'utilisateur
  function upstreamHeaders(req, link) {
    const headers = {}
    for (const [name, value] of Object.entries(req.headers)) {
      if (HOP_BY_HOP.has(name) || name === 'cookie' || name === 'x-forwarded-for' || name === 'x-forwarded-proto') continue
      headers[name] = value
    }
    const cookies = String(req.headers.cookie ?? '').split(/;\s*/).filter((part) => part && !PLATFORM_COOKIE.test(part.split('=')[0]))
    if (cookies.length) headers.cookie = cookies.join('; ')
    const ip = String(req.headers['x-real-ip'] ?? req.socket.remoteAddress ?? '')
    headers['x-forwarded-for'] = ip
    headers['x-forwarded-proto'] = 'https'
    headers['x-forwarded-host'] = req.headers.host
    return headers
  }

  function admit(link) {
    const now = Date.now()
    link.hits = link.hits.filter((time) => now - time < 10_000)
    if (link.hits.length >= MAX_REQUESTS_PER_10S || link.open >= MAX_CONNECTIONS_PER_LINK) return false
    link.hits.push(now)
    return true
  }

  const hasConsent = (req) => String(req.headers.cookie ?? '').split(/;\s*/).includes(`${CONSENT_COOKIE}=1`)

  function reply(res, status, title, body, extra = {}) {
    res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow', ...extra })
    res.end(page(title, body))
  }

  const server = createServer((req, res) => {
    const link = links.get(slugOf(req.headers.host))
    if (link && link.expiresAt && Date.now() > link.expiresAt) links.delete(link.slug)
    if (!link || link.session.ended || (link.expiresAt && Date.now() > link.expiresAt)) {
      // L'en-tête sert à savoir qu'un nom n'est servi par personne d'autre (vérification avant création d'un lien)
      reply(res, 404, 'Preview not found', '<h1>This preview link is not active</h1><p>The person who shared it has closed their shell, or stopped sharing.</p>', { 'X-Deplay-Preview': 'not-active' })
      return
    }

    const url = new URL(req.url ?? '/', 'http://x')
    if (url.pathname === CONTINUE_PATH) {
      const next = url.searchParams.get('next') ?? '/'
      const target = next.startsWith('/') && !next.startsWith('//') && !next.includes('\\') ? next : '/'
      res.writeHead(302, {
        Location: target,
        'Set-Cookie': `${CONSENT_COOKIE}=1; Path=/; Max-Age=7200; HttpOnly; Secure; SameSite=Lax`,
        'Cache-Control': 'no-store',
      })
      res.end()
      return
    }

    // Première visite d'un navigateur : avertissement avant d'afficher le contenu d'un tiers
    if (link.warning && req.method === 'GET' && String(req.headers.accept ?? '').includes('text/html') && !hasConsent(req)) {
      const next = escapeHtml(encodeURIComponent(req.url ?? '/'))
      reply(res, 200, 'Temporary preview', `<h1>Temporary preview</h1><p>This page is served by a development server that a Deplay user is running in a shell. Deplay did not review it. Only continue if you trust the person who sent you this link, and do not enter passwords or payment details.</p><p><a class="btn" href="${CONTINUE_PATH}?next=${next}">Continue</a></p>`)
      return
    }

    if (!admit(link)) {
      reply(res, 429, 'Too many requests', '<h1>Too many requests</h1><p>Try again in a few seconds.</p>', { 'Retry-After': '10' })
      return
    }
    if (Number(req.headers['content-length'] ?? 0) > MAX_BODY_BYTES) {
      reply(res, 413, 'Too large', '<h1>Request too large</h1>')
      return
    }

    onActivity(link.session)
    link.open++
    const done = () => { link.open = Math.max(0, link.open - 1) }
    res.once('close', done)

    const upstream = httpRequest({ host: '127.0.0.1', port: link.hostPort, method: req.method, path: req.url, headers: upstreamHeaders(req, link), timeout: UPSTREAM_TIMEOUT_MS }, (answer) => {
      const headers = {}
      for (const [name, value] of Object.entries(answer.headers)) {
        if (HOP_BY_HOP.has(name)) continue
        // Un cookie du serveur de l'utilisateur reste limité à cette adresse (pas de Domain=.domaine : il toucherait la plateforme)
        headers[name] = name === 'set-cookie' ? [].concat(value).map((cookie) => cookie.replace(/;\s*Domain=[^;]*/gi, '')) : value
      }
      headers['x-robots-tag'] = 'noindex, nofollow'
      res.writeHead(answer.statusCode ?? 502, headers)
      answer.pipe(res)
    })
    upstream.on('timeout', () => upstream.destroy(new Error('timeout')))
    upstream.on('error', () => {
      if (res.headersSent) { res.destroy(); return }
      reply(res, 502, 'Nothing is answering', `<h1>Nothing is answering on port ${link.port}</h1><p>Start your server in the shell, and make it listen on 0.0.0.0 (not only localhost).</p>`)
    })

    let received = 0
    req.on('data', (chunk) => {
      received += chunk.length
      if (received > MAX_BODY_BYTES) { upstream.destroy(); req.destroy(); res.destroy() }
    })
    req.pipe(upstream)
  })

  // WebSocket (rechargement à chaud, applications temps réel) : même cible, mêmes limites, sans page d'avertissement
  server.on('upgrade', (req, socket, head) => {
    const link = links.get(slugOf(req.headers.host))
    if (!link || link.session.ended || (link.expiresAt && Date.now() > link.expiresAt) || !admit(link)) {
      socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n')
      socket.destroy()
      return
    }
    onActivity(link.session)
    link.open++
    const upstream = connect(link.hostPort, '127.0.0.1')
    const headers = upstreamHeaders(req, link)
    headers.connection = 'Upgrade'
    headers.upgrade = req.headers.upgrade
    upstream.on('connect', () => {
      upstream.write(`${req.method} ${req.url} HTTP/1.1\r\n${Object.entries(headers).map(([name, value]) => `${name}: ${[].concat(value).join(', ')}`).join('\r\n')}\r\n\r\n`)
      if (head?.length) upstream.write(head)
      socket.pipe(upstream)
      upstream.pipe(socket)
    })
    const end = () => { socket.destroy(); upstream.destroy() }
    upstream.on('error', end)
    socket.on('error', end)
    upstream.on('close', () => { link.open = Math.max(0, link.open - 1); socket.destroy() })
    socket.on('close', () => upstream.destroy())
    socket.setTimeout(3 * 60 * 60 * 1000, end)
  })

  // Retire les liens arrivés à échéance ; renvoie les sessions concernées (pour prévenir leurs onglets)
  function expire() {
    const sessions = new Set()
    for (const [slug, link] of links) {
      if (link.expiresAt && Date.now() > link.expiresAt) { links.delete(slug); sessions.add(link.session) }
    }
    return sessions
  }

  return { server, create, remove, removeAll, list, publicView, links, expire }
}
