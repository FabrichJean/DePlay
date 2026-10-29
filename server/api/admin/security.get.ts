import { readFile, stat } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'

type Status = 'ok' | 'warn' | 'fail' | 'info'
interface Check { id: string, title: string, status: Status, detail: string, link?: string }

const mode = async (path: string) => {
  const info = await stat(path).catch(() => null)
  return info ? (info.mode & 0o777).toString(8).padStart(3, '0') : null
}

// Contrôles de sécurité calculés à l'instant : chacun dit ce qu'il a vu, pas seulement « OK »
export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const checks: Check[] = []
  const add = (id: string, title: string, status: Status, detail: string, link?: string) => checks.push({ id, title, status, detail, link })

  // 1. Secrets
  const key = process.env.DEPLAY_SECRETS_KEY ?? ''
  const keyOk = (() => { try { return Buffer.from(key, 'base64').length === 32 } catch { return false } })()
  add('secrets-key', 'Encryption key for project variables', keyOk ? 'ok' : 'fail', keyOk ? 'DEPLAY_SECRETS_KEY is set (32 bytes).' : 'DEPLAY_SECRETS_KEY is missing or invalid: variables are stored in clear text.')

  const projects = await prisma.project.findMany({ select: { envVars: true } })
  let clear = 0
  for (const project of projects) {
    try { clear += (JSON.parse(project.envVars) as { value?: string }[]).filter((item) => typeof item.value === 'string' && item.value !== '' && !item.value.startsWith('enc1:')).length } catch { /* ligne illisible : ignorée */ }
  }
  add('secrets-clear', 'Variables stored in clear text', clear === 0 ? 'ok' : 'fail', clear === 0 ? 'Every stored value is encrypted.' : `${clear} value(s) are not encrypted. Run prisma/encrypt-env.mjs.`)

  // 2. Fichiers sensibles
  const dbPath = databasePath()
  const dbMode = dbPath ? await mode(dbPath) : null
  const dirMode = dbPath ? await mode(dirname(dbPath)) : null
  if (dbMode) add('db-mode', 'Database file permissions', dbMode === '600' ? 'ok' : 'fail', dbMode === '600' ? `Mode ${dbMode}, directory ${dirMode}.` : `Mode ${dbMode}: other users of the server may read it. Run chmod 600.`)
  const envMode = await mode(resolve(process.cwd(), '.env'))
  if (envMode) add('env-mode', '.env permissions', envMode === '600' ? 'ok' : 'fail', envMode === '600' ? 'Mode 600.' : `Mode ${envMode}: it holds the Clerk and encryption keys. Run chmod 600.`)

  // 3. Administrateurs
  const adminIds = (process.env.DEPLAY_ADMIN_IDS ?? '').split(',').map((value) => value.trim()).filter(Boolean)
  const adminEmails = (process.env.DEPLAY_ADMIN_EMAILS ?? '').split(',').map((value) => value.trim()).filter(Boolean)
  const adminList = await getUserSummaries(event, [admin.userId, ...adminIds])
  const noTwoFactor = [...adminList.values()].filter((user) => (adminIds.includes(user.id) || user.id === admin.userId) && !user.twoFactor)
  add('admins', 'Administrators', adminIds.length + adminEmails.length <= 3 ? 'ok' : 'warn', `${adminIds.length} by identifier, ${adminEmails.length} by e-mail address. Keep this list short.`)
  add('admin-2fa', 'Two-factor authentication for administrators', noTwoFactor.length === 0 ? 'ok' : 'warn', noTwoFactor.length === 0 ? 'Every administrator has it turned on.' : `Not turned on for: ${noTwoFactor.map((user) => user.email || user.id).join(', ')}. An administrator's session controls the whole platform.`)

  // 4. Journal
  const chain = await verifyAuditChain()
  add('audit-chain', 'Audit log integrity', chain.ok ? 'ok' : 'fail', chain.ok ? `${chain.checked} entries, chain intact.` : `Broken at entry ${chain.brokenAt}: ${chain.reason}`, '/admin/audit')

  // 5. Processus et isolation
  const [worker, shell, units] = await Promise.all([readSnapshot('worker'), readSnapshot<ShellSnapshot>('shell'), unitStates(['deplay-egress', 'deplay-backup.timer'])])
  add('worker', 'Build worker', worker.alive ? 'ok' : 'fail', worker.alive ? 'Reporting.' : 'Not reporting.')
  add('shell-server', 'Shell server', shell.alive ? 'ok' : 'fail', shell.alive ? 'Reporting.' : 'Not reporting.')
  const buildIsolation = process.env.BUILD_ISOLATION ?? 'docker'
  const shellIsolation = process.env.SHELL_ISOLATION ?? 'docker'
  add('isolation', 'Container isolation', buildIsolation === 'docker' && shellIsolation === 'docker' ? 'ok' : 'fail', `Builds: ${buildIsolation}. Shells: ${shellIsolation}. Anything other than “docker” runs user code on the server itself.`)
  if (units['deplay-egress'] !== 'unknown') add('egress', 'Outbound firewall for containers', units['deplay-egress'] === 'active' ? 'ok' : 'fail', units['deplay-egress'] === 'active' ? 'deplay-egress is active.' : `deplay-egress is ${units['deplay-egress']}: containers could reach the server's internal ports.`)

  // 6. Sauvegardes
  const statusFile = join(resolve(projectStorageRoot(), '..'), 'backup-status.json')
  let backup: { at: string, name: string } | null = null
  try { backup = JSON.parse(await readFile(statusFile, 'utf8')) } catch { backup = null }
  if (backup) {
    const age = (Date.now() - new Date(backup.at).getTime()) / 3_600_000
    add('backup', 'Backups', age <= 36 ? 'ok' : 'fail', age <= 36 ? `Last backup ${backup.name}, ${Math.round(age)} h ago.` : `Last backup is ${Math.round(age)} h old (${backup.name}).`)
  } else {
    add('backup', 'Backups', units['deplay-backup.timer'] === 'unknown' ? 'info' : 'warn', 'No backup report yet. The nightly timer writes one after each backup.')
  }
  add('offsite', 'Backups outside the server', 'info', 'Not verifiable from here. Copy /var/backups/deplay to another machine, encrypted (see SECURITY.md).')

  // 7. Système
  const updates = await readFile('/var/lib/update-notifier/updates-available', 'utf8').catch(() => '')
  const pending = /(\d+) (?:updates?|packages?) can be (?:applied|updated)/.exec(updates)
  const security = /(\d+) of these updates (?:is|are) (?:a )?security/.exec(updates)
  if (updates) add('os-updates', 'Operating system updates', pending && Number(pending[1]) > 0 ? 'warn' : 'ok', pending ? `${pending[1]} update(s) pending${security ? `, ${security[1]} for security` : ''}.` : 'Up to date.')
  const reboot = await stat('/var/run/reboot-required').catch(() => null)
  if (updates || reboot) add('reboot', 'Restart required', reboot ? 'warn' : 'ok', reboot ? 'A kernel or library update is waiting for a restart.' : 'No restart pending.')
  const disk = await diskOf(storageRoots().projects)
  if (disk) add('disk', 'Disk space', disk.percent >= 90 ? 'fail' : disk.percent >= 80 ? 'warn' : 'ok', `${disk.percent}% used on ${disk.mount}.`, '/admin/storage')

  // 8. Domaine des cookies
  const host = (getHeader(event, 'x-forwarded-host') ?? getHeader(event, 'host') ?? '').split(':')[0]
  const siteDomain = process.env.SITE_DOMAIN ?? ''
  if (siteDomain && host.endsWith(`.${siteDomain}`)) {
    add('cookie-domain', 'Cookies shared with published sites', 'warn', `The platform (${host}) and the published sites share ${siteDomain}. A published site can read the session cookies of a signed-in visitor. CSRF checks reduce the damage; the real fix is a separate domain for user content (SECURITY.md §4).`)
  }

  // 9. Exposition
  const stale = new Date(Date.now() - 90 * 86_400_000)
  const [shellTokens, staleTokens, openShares, suspended] = await Promise.all([
    prisma.apiToken.count({ where: { allowShell: true } }),
    prisma.apiToken.count({ where: { OR: [{ lastUsedAt: { lt: stale } }, { lastUsedAt: null, createdAt: { lt: stale } }] } }),
    prisma.bucketShare.count({ where: { expiresAt: null } }),
    prisma.account.count({ where: { suspendedAt: { not: null } } }),
  ])
  const noWarning = (shell.data?.sessions ?? []).flatMap((session) => session.links).filter((link) => !link.warning).length
  add('tokens-shell', 'CLI tokens with shell access', shellTokens === 0 ? 'ok' : 'info', `${shellTokens} token(s) can open shells (code execution in a workspace).`, '/admin/tokens?filter=shell')
  add('tokens-stale', 'Unused CLI tokens', staleTokens === 0 ? 'ok' : 'warn', staleTokens === 0 ? 'None older than 90 days without use.' : `${staleTokens} token(s) unused for over 90 days: revoke them.`, '/admin/tokens?filter=stale')
  add('shares-open', 'Public file links without expiry', openShares === 0 ? 'ok' : 'info', `${openShares} link(s) never expire.`, '/admin/buckets')
  add('links-no-warning', 'Public shell links without the warning page', noWarning === 0 ? 'ok' : 'info', `${noWarning} active link(s) skip the warning page.`, '/admin/shells')
  add('suspended', 'Suspended accounts', 'info', `${suspended} account(s).`, '/admin/users?filter=suspended')

  // 10. Détection d'intrusion (sentinelle du serveur, alertes)
  const sentinel = await readSentinel()
  const beat = sentinel.heartbeat ? Date.now() - Date.parse(sentinel.heartbeat.at) : null
  add('sentinel', 'Intrusion detection (server sentinel)', beat !== null && beat < 3 * 60_000 ? 'ok' : sentinel.present ? 'fail' : 'warn',
    beat !== null && beat < 3 * 60_000 ? 'Running: it watches SSH, web traffic, processes, ports and sensitive files.' : sentinel.present ? 'Installed but not reporting: the server is not monitored. systemctl status deplay-sentinel' : 'Not installed on this machine (run deploy/update.sh on the server).', '/admin/threats')
  const seriousOpen = await prisma.securityEvent.count({ where: { status: 'open', severity: { in: ['critical', 'high'] } } })
  add('threats-open', 'Serious detections waiting', seriousOpen === 0 ? 'ok' : 'fail', seriousOpen === 0 ? 'No critical or high detection is open.' : `${seriousOpen} critical or high detection(s) have not been looked at.`, '/admin/threats')
  const alerting = (Boolean(process.env.DEPLAY_ALERT_EMAIL) && Boolean(process.env.DEPLAY_SMTP_URL)) || Boolean(process.env.DEPLAY_ALERT_WEBHOOK)
  add('alert-channel', 'Alerts to the administrator', alerting ? 'ok' : 'warn', alerting ? 'E-mail or webhook alerts are configured.' : 'No alert channel: set DEPLAY_ALERT_EMAIL or DEPLAY_ALERT_WEBHOOK, otherwise you only see detections when you open the Threats page.', '/admin/threats')
  for (const check of sentinel.posture?.checks ?? []) {
    if (check.status === 'ok') continue
    add(`host-${check.id}`, `Server: ${check.title}`, check.status === 'fail' ? 'fail' : check.status === 'warn' ? 'warn' : 'info', `${check.detail}${check.fix ? ` (${check.fix})` : ''}`)
  }

  const counts = { ok: 0, warn: 0, fail: 0, info: 0 }
  for (const check of checks) counts[check.status]++
  return { checkedAt: new Date().toISOString(), counts, checks }
})
