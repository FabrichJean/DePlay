// Faux serveur Deplay pour développer l'application sans compte : `node android/dev/mock-api.mjs`
// L'émulateur l'atteint sur http://10.0.2.2:8787 (build debug). Jeton accepté : dpl_demo…
import { createServer } from 'node:http'

const ago = (min) => new Date(Date.now() - min * 60_000).toISOString()
const days = Array.from({ length: 14 }, (_, i) => {
  const d = new Date(Date.now() - (13 - i) * 86_400_000).toISOString().slice(0, 10)
  const base = 300 + Math.round(180 * Math.sin(i / 2.2) + i * 38)
  return { day: d, visits: base, requests: base * 7 + 90, errors: i === 9 ? 63 : 4 + (i % 4), deployed: i % 3, failed: i === 11 ? 1 : 0 }
})
const sum = (k) => days.reduce((a, d) => a + d[k], 0)
const spark = (n) => Array.from({ length: 14 }, (_, i) => Math.max(0, Math.round(n + 40 * Math.sin(i / 1.7 + n) + i * 6)))

const projects = [
  { id: 'p1', name: 'portfolio', url: 'https://portfolio.fabrich.site', description: 'Personal site and blog, built with Nuxt.', kind: 'none', status: 'live', suspendedReason: '', thumbnailUrl: null, type: 'website', source: 'git', branch: 'main', updatedAt: ago(42), updatedLabel: '42m ago', stats: { deployments: 18, visits: '4.2k', requests: '31k', errors: '0.3%' }, sizeBytes: 2400000, fileCount: 312, sparkline: spark(120) },
  { id: 'p2', name: 'api-gateway', url: 'https://api-gateway.fabrich.site', description: 'Node service in front of the internal APIs.', kind: 'none', status: 'building', suspendedReason: '', thumbnailUrl: null, type: 'webservice', source: 'git', branch: 'develop', updatedAt: ago(1), updatedLabel: 'just now', stats: { deployments: 41, visits: '980', requests: '88k', errors: '1.8%' }, sizeBytes: 900000, fileCount: 88, sparkline: spark(60) },
  { id: 'p3', name: 'docs-site', url: 'https://docs-site.fabrich.site', description: '', kind: 'none', status: 'attention', suspendedReason: '', thumbnailUrl: null, type: 'website', source: 'upload', branch: '', updatedAt: ago(60 * 26), updatedLabel: '1d ago', stats: { deployments: 5, visits: '210', requests: '1.9k', errors: '0%' }, sizeBytes: 540000, fileCount: 42, sparkline: spark(20) },
  { id: 'p4', name: 'sandbox', url: '', description: '', kind: 'none', status: 'live', suspendedReason: '', thumbnailUrl: null, type: 'shell', source: 'upload', branch: '', updatedAt: ago(60 * 5), updatedLabel: '5h ago', stats: { deployments: 0, visits: '0', requests: '0', errors: '0%' }, sizeBytes: 0, fileCount: 0, sparkline: [] },
  { id: 'p5', name: 'media-bucket', url: '', description: '', kind: 'none', status: 'live', suspendedReason: '', thumbnailUrl: null, type: 'bucket', source: 'upload', branch: '', updatedAt: ago(60 * 70), updatedLabel: '2d ago', stats: { deployments: 0, visits: '0', requests: '0', errors: '0%' }, sizeBytes: 83000000, fileCount: 214, sparkline: [] },
]
const deployments = [
  { id: 'd1', projectId: 'p2', projectName: 'api-gateway', status: 'building', branch: 'develop', url: '', duration: '', deployedLabel: '', createdLabel: 'just now' },
  { id: 'd2', projectId: 'p1', projectName: 'portfolio', status: 'deployed', branch: 'main', url: '', duration: '48s', deployedLabel: '42m ago', createdLabel: '42m ago' },
  { id: 'd3', projectId: 'p3', projectName: 'docs-site', status: 'failed', branch: '', url: '', duration: '1m 12s', deployedLabel: '', createdLabel: '1d ago' },
  { id: 'd4', projectId: 'p1', projectName: 'portfolio', status: 'deployed', branch: 'main', url: '', duration: '51s', deployedLabel: '', createdLabel: '2d ago' },
  { id: 'd5', projectId: 'p2', projectName: 'api-gateway', status: 'deployed', branch: 'main', url: '', duration: '2m 03s', deployedLabel: '', createdLabel: '3d ago' },
]
const bars = (fail) => Array.from({ length: 24 }, (_, i) => (i === 7 && fail ? 0.4 : i > 20 && fail === 2 ? 1 : 0))
const overview = {
  days,
  traffic: { visits: sum('visits'), requests: sum('requests'), errors: sum('errors'), bytes: 1.4e9, top: [
    { id: 'p1', name: 'portfolio', visits: 4210, requests: 31000 }, { id: 'p2', name: 'api-gateway', visits: 980, requests: 88000 }, { id: 'p3', name: 'docs-site', visits: 210, requests: 1900 } ] },
  deployments: { deployed: 17, failed: 2, successPercent: 89, latest: [{ id: 'd3', projectId: 'p3', status: 'failed', createdAt: ago(60 * 26) }] },
  health: { monitored: 3, up: 3, down: 0, unknown: 0, uptimePercent: 99.94, avgLatencyMs: 118, items: [
    { projectId: 'p1', name: 'portfolio', type: 'website', url: '', state: 'up', uptimePercent: 100, avgLatencyMs: 84, bars: bars(0) },
    { projectId: 'p2', name: 'api-gateway', type: 'webservice', url: '', state: 'up', uptimePercent: 99.8, avgLatencyMs: 162, bars: bars(1) },
    { projectId: 'p3', name: 'docs-site', type: 'website', url: '', state: 'up', uptimePercent: 100, avgLatencyMs: 108, bars: bars(0) } ] },
  domains: { total: 2, active: 1, pending: 1, problems: [{ id: 'dm1', projectId: 'p3', projectName: 'docs-site', domain: 'docs.example.com', status: 'error', detail: 'DNS does not point to Deplay yet' }], expiring: [] },
  cron: { jobs: 2, enabled: 2, failing: [] },
}
const lines = [
  ['10:21:04', 'Cloning github.com/fabrich/api-gateway (branch develop)', 'muted'],
  ['10:21:06', 'Detected Node.js 20 · web service on port 3000', 'default'],
  ['10:21:07', 'npm ci', 'muted'],
  ['10:21:19', 'added 312 packages in 12s', 'default'],
  ['10:21:20', 'npm run build', 'muted'],
  ['10:21:31', 'warn  deprecated inflight@1.0.6: This module is not supported', 'default'],
  ['10:21:44', 'Build finished in 24s', 'success'],
  ['10:21:45', 'Starting container…', 'default'],
]
const FAKE_APK = Buffer.alloc(3 << 20, 7)
const cutOnce = { done: false }
const send = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)) }

createServer((req, res) => {
  const url = new URL(req.url, 'http://x')
  const auth = req.headers.authorization || ''
  if (!auth.startsWith('Bearer dpl_demo')) return send(res, 401, { statusCode: 401, statusMessage: 'Invalid or revoked API token' })
  const p = url.pathname
  console.log(req.method, p)
  if (p === '/api/cli/whoami') return send(res, 200, { userId: 'u1', admin: true, adminEligible: false, token: 'Pixel 8', shell: true, projects: 5, storage: { used: 412_000_000, quota: 1_073_741_824 } })
  // Mise à jour : un faux APK de 3 Mo ; la première connexion est coupée à 1 Mo pour vérifier la reprise (Range)
  if (p === '/api/app/info') return send(res, 200, { available: true, requireAccount: false, signedIn: true, linkMinutes: 10, release: { version: '9.9.9', versionCode: 999, bytes: FAKE_APK.length, sha256: '', notes: 'Test update', publishedAt: new Date().toISOString() } })
  if (p === '/api/app/latest') {
    const m = /^bytes=(\d+)-/.exec(req.headers.range || '')
    const start = m ? Number(m[1]) : 0
    const body = FAKE_APK.subarray(start)
    res.writeHead(start ? 206 : 200, { 'content-type': 'application/vnd.android.package-archive', 'content-length': body.length, 'accept-ranges': 'bytes', ...(start ? { 'content-range': `bytes ${start}-${FAKE_APK.length - 1}/${FAKE_APK.length}` } : {}) })
    if (!start && !cutOnce.done) { cutOnce.done = true; res.write(body.subarray(0, 1 << 20)); return setTimeout(() => res.destroy(), 300) }
    return res.end(body)
  }
  if (p === '/api/platform') return send(res, 200, { announcement: { level: 'info', text: 'Scheduled maintenance on Sunday 02:00 UTC. Builds may pause for a few minutes.' }, paused: { builds: false, shells: false, uploads: false, message: '' }, suspended: null })
  if (p === '/api/overview') return send(res, 200, overview)
  if (p === '/api/projects') return send(res, 200, { projects, usage: { usedPercent: 38, period: 'Oct', items: [
    { label: 'Web services', value: '1 / 3', percent: 33 }, { label: 'Buckets', value: '1 / 2', percent: 50 }, { label: 'Custom domains', value: '2 / 5', percent: 40 } ] } })
  if (p === '/api/deployments') return send(res, 200, { deployments })
  if (p === '/api/admin/overview') return send(res, 200, {
    users: { total: 128, newThisWeek: 9, suspended: 1 }, projects: { total: 342, live: 301, building: 3, attention: 4, suspended: 2 },
    deployments: { total: 2210, queued: 0, building: 3, deployed24h: 87, failed24h: 2 },
    storage: { bytes: 41_300_000_000, files: 1_240_000, disk: { percent: 46 } },
    runtime: { worker: { alive: true, activeBuilds: 3, maxBuilds: 4 }, shell: { alive: true, sessions: 5, maxSessions: 20 } },
    alerts: [{ level: 'warning', text: '2 custom domains need attention (error or certificate expiring).' }],
    recentAudit: [
      { action: 'project.suspend', target: 'promo-landing', targetType: 'project', at: ago(12) },
      { action: 'user.unsuspend', target: 'alice@example.com', targetType: 'user', at: ago(95) },
      { action: 'app.release.publish', target: '1.0.8', targetType: 'app-release', at: ago(180) } ] })
  if (p === '/api/admin/users') return send(res, 200, { page: 1, pageSize: 25, total: 128, items: [
    { id: 'u2', user: { name: 'Alice Martin', email: 'alice@example.com', banned: false }, projects: 6, storageBytes: 210_000_000, tokens: 2, suspended: false, admin: false },
    { id: 'u3', user: { name: 'Karim Benali', email: 'karim@example.com', banned: false }, projects: 3, storageBytes: 88_000_000, tokens: 1, suspended: false, admin: false },
    { id: 'u4', user: { name: 'Léa Dubois', email: 'lea@example.com', banned: false }, projects: 11, storageBytes: 640_000_000, tokens: 4, suspended: true, admin: false },
    { id: 'u1', user: { name: 'You', email: 'you@example.com', banned: false }, projects: 5, storageBytes: 412_000_000, tokens: 3, suspended: false, admin: true } ] })
  if (p.endsWith('/uptime')) return send(res, 200, { monitored: true, state: 'up', uptimePercent: 99.97, avgLatencyMs: 112, checks: 1440, bars: Array.from({ length: 24 }, (_, i) => ({ checks: 60, failures: i === 9 ? 3 : 0 })) })
  let m
  if ((m = p.match(/^\/api\/projects\/(\w+)$/))) return send(res, 200, projects.find((x) => x.id === m[1]) ?? projects[0])
  if (p.endsWith('/history')) return send(res, 200, { kept: 5, deployments: [
    { id: 'h1', status: 'building', createdAt: ago(1), deployedAt: '', duration: '', commit: 'a91c3de', branch: 'develop', url: '', trigger: 'webhook', rollbackOf: '', current: false, canRollback: false },
    { id: 'h2', status: 'deployed', createdAt: ago(42), deployedAt: ago(41), duration: '48s', commit: '7be20f1', branch: 'main', url: '', trigger: 'webhook', rollbackOf: '', current: true, canRollback: false },
    { id: 'h3', status: 'failed', createdAt: ago(60 * 26), deployedAt: '', duration: '1m 12s', commit: '3d4f9aa', branch: 'main', url: '', trigger: 'manual', rollbackOf: '', current: false, canRollback: false },
    { id: 'h4', status: 'deployed', createdAt: ago(60 * 50), deployedAt: ago(60 * 50), duration: '51s', commit: '0c8e77b', branch: 'main', url: '', trigger: 'rollback', rollbackOf: 'h0', current: false, canRollback: true } ] })
  if (p.endsWith('/logs')) return send(res, 200, { project: { id: 'p2', name: 'api-gateway', type: 'webservice' }, build: { deploymentId: 'd1', status: 'deployed', createdAt: ago(3), lines: lines.map(([time, message, tone]) => ({ time, message, tone })) }, runtime: { available: true, state: 'running', lines: ['listening on 0.0.0.0:3000', 'GET /health 200 2ms', 'GET /v1/users 200 14ms', 'POST /v1/login 401 6ms'] } })
  if (p.endsWith('/redeploy')) return send(res, 201, { id: 'dnew', projectId: 'p2' })
  send(res, 404, { statusCode: 404, statusMessage: 'Not found' })
}).listen(8787, '0.0.0.0', () => console.log('mock Deplay API on :8787'))
