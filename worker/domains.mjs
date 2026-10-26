// Domaines personnalisés : vérification DNS, certificat Let's Encrypt et configuration nginx, côté worker.
//
// Parcours d'un domaine (table CustomDomain) :
//   pending  : on attend l'enregistrement TXT « _deplay-challenge.<domaine> » = « deplay-verify=<jeton> » (preuve que l'utilisateur contrôle le domaine) ;
//   issuing  : preuve reçue. On vérifie que le domaine pointe vers ce serveur, puis : nginx en HTTP, certificat (défi HTTP-01), nginx en HTTPS ;
//   active   : HTTPS en service. Le worker réécrit la configuration si le projet change (port d'un service, suspension) et suit la date d'expiration ;
//   error    : plusieurs tentatives ont échoué (le message dit pourquoi) ; l'utilisateur peut relancer la vérification.
// Tout ce qui demande les droits root passe par deploy/domain-route.sh (sudo, une seule commande autorisée, entrées validées).
import { spawn } from 'node:child_process'
import dns from 'node:dns'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

const PENDING_LIMIT_MS = 7 * 24 * 60 * 60_000
const MAX_ATTEMPTS = 4
const SCRIPT_TIMEOUT_MS = 180_000
// Intervalle des tâches de fond (vérification du script, synchronisation des configurations, nettoyage) : 60 s, réduit pour les essais
const SYNC_MS = Math.max(1, Number(process.env.DOMAINS_SYNC_SECONDS ?? 60)) * 1000

export const challengeName = (domain) => `_deplay-challenge.${domain}`
export const challengeValue = (token) => `deplay-verify=${token}`

const oneLine = (text, length = 280) => String(text ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, length)

export function createDomainManager({ prisma, scriptPath, siteDomain, appUrl, acmeEmail = '', noSudo = false, dnsServers = [], serverIps = [], log = console.log }) {
  const resolver = new dns.promises.Resolver({ timeout: 4000, tries: 2 })
  if (dnsServers.length) resolver.setServers(dnsServers)
  const appHost = (() => { try { return new URL(appUrl).hostname } catch { return '' } })()
  const routesFile = process.env.DOMAIN_ROUTES_FILE

  const state = { ready: false, readyDetail: 'not checked yet', readyAt: 0, ips: { v4: [], v6: [] }, ipsAt: 0, applied: new Map(), expiryAt: new Map(), lastSync: 0, lastStale: 0 }

  // ───────────── script root ─────────────
  function run(args) {
    return new Promise((done) => {
      const [command, argv] = noSudo ? [scriptPath, args] : ['sudo', ['-n', scriptPath, ...args]]
      const child = spawn(command, argv, { env: { PATH: process.env.PATH ?? '/usr/bin:/bin' } })
      let out = ''
      let err = ''
      const timer = setTimeout(() => child.kill('SIGKILL'), SCRIPT_TIMEOUT_MS)
      child.stdout.on('data', (chunk) => (out += chunk))
      child.stderr.on('data', (chunk) => (err += chunk))
      child.on('error', (error) => { clearTimeout(timer); done({ code: -1, out, err: error.message }) })
      child.on('close', (code) => { clearTimeout(timer); done({ code, out: out.trim(), err: err.trim() }) })
    })
  }

  async function refreshReady() {
    if (Date.now() - state.readyAt < SYNC_MS) return
    state.readyAt = Date.now()
    const result = await run(['ready'])
    state.ready = result.code === 0
    state.readyDetail = result.code === 0 ? 'ready' : oneLine(result.err || 'custom domains are not set up on this server', 160)
  }

  async function refreshIps() {
    if (Date.now() - state.ipsAt < 10 * 60_000) return
    state.ipsAt = Date.now()
    if (serverIps.length) {
      state.ips = { v4: serverIps.filter((ip) => !ip.includes(':')), v6: serverIps.filter((ip) => ip.includes(':')) }
      return
    }
    if (!appHost) return
    const [v4, v6] = await Promise.all([resolver.resolve4(appHost).catch(() => []), resolver.resolve6(appHost).catch(() => [])])
    if (v4.length || v6.length) state.ips = { v4, v6 }
  }

  // ───────────── DNS ─────────────
  async function txtRecords(name) {
    const records = await resolver.resolveTxt(name).catch(() => [])
    return records.map((parts) => parts.join(''))
  }

  async function addressesOf(domain) {
    const [v4, v6] = await Promise.all([resolver.resolve4(domain).catch(() => []), resolver.resolve6(domain).catch(() => [])])
    return [...v4, ...v6]
  }

  const serverAddressList = () => [...state.ips.v4, ...state.ips.v6]

  // ───────────── configuration voulue ─────────────
  async function desired(domain) {
    const project = await prisma.project.findUnique({ where: { id: domain.projectId } })
    if (!project) return null
    const proxy = project.type === 'webservice' && project.status !== 'suspended' && project.port
    return { project, args: proxy ? ['set', domain.domain, 'proxy', String(project.port), project.name] : ['set', domain.domain, 'static', project.name] }
  }

  // ───────────── liste des domaines écrits par le worker (pour nettoyer ceux dont la ligne a disparu) ─────────────
  async function readRoutes() { return routesFile ? JSON.parse(await readFile(routesFile, 'utf8').catch(() => '[]')) : [] }
  async function writeRoutes(list) {
    if (!routesFile) return
    await mkdir(dirname(routesFile), { recursive: true })
    await writeFile(routesFile, JSON.stringify([...new Set(list)]))
  }
  const remember = async (domain) => writeRoutes([...(await readRoutes()), domain])

  // ───────────── étapes ─────────────
  const fail = (domain, attempts, text) =>
    prisma.customDomain.update({
      where: { id: domain.id },
      data: attempts >= MAX_ATTEMPTS
        ? { status: 'error', attempts, detail: oneLine(text), nextCheckAt: new Date(Date.now() + 24 * 60 * 60_000) }
        : { attempts, detail: oneLine(`${text} Trying again soon.`), nextCheckAt: new Date(Date.now() + attempts * 3 * 60_000) },
    })

  async function checkPending(domain) {
    const wanted = challengeValue(domain.token)
    const found = (await txtRecords(challengeName(domain.domain))).some((value) => value.trim() === wanted || value.trim() === domain.token)
    if (found) {
      await prisma.customDomain.update({ where: { id: domain.id }, data: { status: 'issuing', verifiedAt: new Date(), attempts: 0, detail: 'Ownership confirmed. Setting up HTTPS…', nextCheckAt: new Date() } })
      log(`Domain ${domain.domain}: ownership confirmed`)
      return
    }
    if (Date.now() - domain.createdAt.getTime() > PENDING_LIMIT_MS) {
      await prisma.customDomain.update({ where: { id: domain.id }, data: { status: 'error', detail: 'The TXT record was not found within 7 days. Check the record, then use “Check again”.', nextCheckAt: new Date(Date.now() + 24 * 60 * 60_000) } })
      return
    }
    const young = Date.now() - domain.createdAt.getTime() < 15 * 60_000
    await prisma.customDomain.update({ where: { id: domain.id }, data: { detail: `Waiting for the TXT record ${challengeName(domain.domain)}. DNS changes can take a few minutes to spread.`, nextCheckAt: new Date(Date.now() + (young ? 30_000 : 120_000)) } })
  }

  async function issue(domain) {
    if (!state.ready) {
      await prisma.customDomain.update({ where: { id: domain.id }, data: { detail: 'Waiting for the server administrator to enable custom domains.', nextCheckAt: new Date(Date.now() + 60_000) } })
      return
    }
    const want = await desired(domain)
    if (!want) { await prisma.customDomain.delete({ where: { id: domain.id } }).catch(() => {}); return }

    // Le domaine doit pointer vers ce serveur, sinon Let's Encrypt échouera : on le dit avant de tenter
    const servers = serverAddressList()
    if (servers.length) {
      const addresses = await addressesOf(domain.domain)
      if (!addresses.some((address) => servers.includes(address))) {
        const target = state.ips.v4[0] ?? state.ips.v6[0]
        await prisma.customDomain.update({
          where: { id: domain.id },
          data: { detail: addresses.length ? `The domain points to ${addresses.slice(0, 3).join(', ')}, not to this server. Point it to ${target}.` : `The domain does not resolve yet. Point it to ${target}.`, nextCheckAt: new Date(Date.now() + 60_000) },
        })
        return
      }
    }

    const attempts = domain.attempts + 1
    let result = await run(want.args)
    if (result.code !== 0) return fail(domain, attempts, `The web server configuration was refused: ${result.err}`)
    await remember(domain.domain)
    result = await run(['cert', domain.domain, ...(acmeEmail ? [acmeEmail] : [])])
    if (result.code !== 0) return fail(domain, attempts, `The certificate could not be issued: ${result.err.split('\n').slice(-3).join(' ')}`)
    result = await run(want.args)
    if (result.code !== 0) return fail(domain, attempts, `HTTPS could not be enabled: ${result.err}`)
    const expiry = await run(['expiry', domain.domain])
    const expires = expiry.code === 0 && expiry.out !== 'none' ? new Date(expiry.out) : null
    state.applied.set(domain.domain, want.args.join(' '))
    await prisma.customDomain.update({ where: { id: domain.id }, data: { status: 'active', attempts: 0, detail: '', certExpiresAt: expires && !Number.isNaN(expires.getTime()) ? expires : null, nextCheckAt: new Date(Date.now() + 60 * 60_000) } })
    log(`Domain ${domain.domain} is live over HTTPS`)
  }

  // Domaines actifs : la configuration suit le projet (nouveau port, suspension) ; le certificat est surveillé
  async function syncActive() {
    if (Date.now() - state.lastSync < SYNC_MS) return
    state.lastSync = Date.now()
    if (!state.ready) return
    const rows = await prisma.customDomain.findMany({ where: { status: 'active' } })
    for (const domain of rows) {
      const want = await desired(domain)
      if (!want) continue
      const signature = want.args.join(' ')
      if (state.applied.get(domain.domain) !== signature) {
        const result = await run(want.args)
        if (result.code === 0) state.applied.set(domain.domain, signature)
        else await prisma.customDomain.update({ where: { id: domain.id }, data: { detail: oneLine(`Could not update the web server configuration: ${result.err}`) } })
      }
      if (Date.now() - (state.expiryAt.get(domain.domain) ?? 0) > 60 * 60_000) {
        state.expiryAt.set(domain.domain, Date.now())
        const expiry = await run(['expiry', domain.domain])
        if (expiry.code === 0 && expiry.out === 'none') {
          // Le certificat a disparu : on repart de l'émission
          await prisma.customDomain.update({ where: { id: domain.id }, data: { status: 'issuing', attempts: 0, detail: 'The certificate is missing. Issuing it again…', nextCheckAt: new Date() } })
        } else if (expiry.code === 0) {
          const date = new Date(expiry.out)
          if (!Number.isNaN(date.getTime())) await prisma.customDomain.update({ where: { id: domain.id }, data: { certExpiresAt: date } })
        }
      }
    }
  }

  // Domaines supprimés : on retire leur configuration nginx et leur certificat
  async function removeStale() {
    if (Date.now() - state.lastStale < SYNC_MS) return
    state.lastStale = Date.now()
    if (!state.ready) return
    const known = new Set((await prisma.customDomain.findMany({ select: { domain: true } })).map((row) => row.domain))
    const routes = await readRoutes()
    const keep = []
    for (const domain of routes) {
      if (known.has(domain)) { keep.push(domain); continue }
      const result = await run(['remove', domain])
      if (result.code === 0) { state.applied.delete(domain); log(`Domain ${domain} removed`) } else keep.push(domain)
    }
    if (keep.length !== routes.length) await writeRoutes(keep)
  }

  async function tick() {
    await refreshReady()
    await refreshIps()
    const due = await prisma.customDomain.findMany({ where: { status: { in: ['pending', 'issuing'] }, nextCheckAt: { lte: new Date() } }, orderBy: { nextCheckAt: 'asc' }, take: 5 })
    for (const domain of due) {
      try {
        if (domain.status === 'pending') await checkPending(domain)
        else await issue(domain)
      } catch (error) {
        await prisma.customDomain.update({ where: { id: domain.id }, data: { detail: oneLine(`Unexpected error: ${error.message}`), nextCheckAt: new Date(Date.now() + 120_000) } }).catch(() => {})
      }
    }
    await syncActive()
    await removeStale()
  }

  return { tick, status: () => ({ ready: state.ready, detail: state.readyDetail, ips: state.ips }) }
}
