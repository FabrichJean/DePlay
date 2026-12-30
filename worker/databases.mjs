// Bases MySQL des web services, côté worker (table Database, une base par service).
//
// Isolation :
//   - une instance MySQL (un conteneur) par service : aucun compte, aucune donnée, aucun processus partagé entre utilisateurs ;
//   - la base n'est que sur le réseau « internal » de son service : pas de port publié, pas d'accès à Internet, invisible des autres services ;
//   - le service, lui, sort par un réseau à part, propre au projet et isolé des autres réseaux ;
//   - conteneur sans capacité, sans élévation, racine en lecture seule, utilisateur mysql (sous-UID de l'hôte), mémoire et processus bornés ;
//   - le compte donné au service n'a de droits que sur sa base ; root n'est utilisable que depuis l'intérieur du conteneur.
// Les mots de passe sont générés ici, chiffrés en base (secrets.mjs), et passent par des fichiers privés ou l'entrée standard :
// jamais par une ligne de commande, un journal ou l'interface.
//
// États : creating → running ; stopped (projet suspendu) ; error (détail dans `error`) ; deleting (dernière sauvegarde, puis suppression).
// L'application n'écrit que `status = deleting` et `requested` (backup, rotate, restore:<sauvegarde>).
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { mkdir, readdir, rename, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { createGunzip, createGzip } from 'node:zlib'
import { containerEnv } from './container-env.mjs'
import { openSecret, sealSecret } from './secrets.mjs'
import { DB_HOST, DB_NAME, DB_USER, DELETED_BACKUP_DAYS, backupName, backupsToPrune, databaseEnv, parseBackupName } from '../utils/database.mjs'

const CHECK_MS = 30_000
const SIZE_MS = 60_000
const DAY_MS = 24 * 60 * 60_000
const BACKUP_RETRY_MS = 60 * 60_000
const READY_TIMEOUT_MS = 120_000
const TRANSFER_TIMEOUT_MS = 15 * 60_000
const DATA_DIR = '/var/lib/mysql'

const newPassword = () => randomBytes(24).toString('base64url')
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))
const oneLine = (text) => String(text ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 300)
const isSuspended = (project) => Boolean(project?.status === 'suspended' && project.suspendedAt)

/** Réseaux d'un service lié : le sien pour sortir, celui de sa base pour lui parler */
export function databaseNames(prefix, projectId) {
  return { container: `${prefix}db-${projectId}`, volume: `${prefix}db-${projectId}`, network: `${prefix}dbnet-${projectId}`, egress: `${prefix}egress-${projectId}` }
}

/** Arguments de « run » du conteneur MySQL (sans secret) */
export function databaseRunArgs({ names, projectId, image, memory, cpus, podman, uidMap, envArgs = [] }) {
  return [
    'run', '-d', '--name', names.container,
    ...(podman ? ['--log-driver', 'k8s-file', '--log-opt', 'max-size=5mb'] : []),
    '--label', `deplay.project=${projectId}`, '--label', 'deplay.kind=database',
    '--network', names.network, '--network-alias', DB_HOST,
    ...(podman && uidMap ? ['--uidmap', uidMap, '--gidmap', uidMap] : []),
    '--user', 'mysql',
    '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges',
    '--read-only', '--tmpfs', '/tmp:rw,noexec,nosuid,size=128m', '--tmpfs', '/var/run/mysqld:rw,noexec,nosuid,size=1m,mode=1777',
    '--memory', memory, '--memory-swap', memory, '--cpus', cpus, '--pids-limit', '256',
    '--stop-timeout', '30',
    '-v', `${names.volume}:${DATA_DIR}`,
    ...envArgs,
    image,
    '--skip-log-bin', '--skip-name-resolve', '--mysqlx=OFF', '--local-infile=OFF', '--secure-file-priv=NULL',
    '--performance-schema=OFF', '--innodb-buffer-pool-size=64M', '--innodb-redo-log-capacity=32M',
    '--innodb-temp-data-file-path=ibtmp1:12M:autoextend:max:512M', '--max-connections=50',
  ]
}

export function createDatabaseManager({ prisma, docker, engine, uidMap, commandEnv, prefix, image, memory, cpus, maxBytes, backupsDir, stopService, restartService, log = console.log }) {
  const busy = new Set()
  const checkedAt = new Map()
  const sizedAt = new Map()
  const backupTriedAt = new Map()
  let provisioning = 0
  let cleanedAt = 0
  const namesOf = (projectId) => databaseNames(prefix, projectId)
  const dirOf = (row) => join(backupsDir, row.id)
  const save = (row, data) => prisma.database.updateMany({ where: { id: row.id }, data })
  // L'utilisateur peut demander la suppression pendant une opération : son état n'est alors jamais écrasé
  const saveStatus = (row, data) => prisma.database.updateMany({ where: { id: row.id, NOT: { status: 'deleting' } }, data })

  async function must(args, what) {
    const result = await docker(args)
    if (result.code !== 0) throw new Error(`${what}: ${oneLine(result.err.split('\n').slice(-2).join(' '))}`)
    return result.out
  }

  // Commande dans le conteneur. Le mot de passe passe par MYSQL_PWD (fichier privé --env-file), le SQL par l'entrée standard.
  async function exec(row, command, { password, input, output, timeoutMs = 60_000 }) {
    const prepared = await containerEnv({ MYSQL_PWD: password })
    try {
      const child = spawn('docker', ['exec', '-i', ...prepared.args, namesOf(row.projectId).container, ...command], { env: { ...commandEnv(), ...prepared.env } })
      const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs)
      let out = ''
      let err = ''
      child.stderr.on('data', (chunk) => { err = (err + chunk).slice(-4000) })
      const closed = new Promise((done, fail) => { child.on('error', fail); child.on('close', done) })
      const work = [closed]
      if (output) work.push(pipeline(child.stdout, createGzip(), createWriteStream(output, { mode: 0o600 })))
      else child.stdout.on('data', (chunk) => { out = (out + chunk).slice(-100_000) })
      // Une commande qui échoue ferme son entrée avant la fin : c'est son code de retour qui compte
      child.stdin.on('error', () => {})
      let inputError = null
      if (typeof input === 'string' || input === undefined) child.stdin.end(input ?? '')
      else work.push(pipeline(...input, child.stdin).catch((error) => { if (error.code !== 'EPIPE' && error.code !== 'ERR_STREAM_PREMATURE_CLOSE') { inputError = error; child.kill('SIGKILL') } }))
      try {
        const [code] = await Promise.all(work)
        if (inputError) throw inputError
        if (code !== 0) throw new Error(oneLine(err) || `exit code ${code}`)
        return out.trim()
      } finally {
        clearTimeout(timer)
      }
    } finally {
      await prepared.cleanup()
    }
  }

  const asRoot = (row, sql) => exec(row, ['mysql', '-uroot', '-N', '-B'], { password: openSecret(row.rootPassword), input: sql })

  async function running(projectId) {
    const result = await docker(['inspect', '-f', '{{.State.Running}}', namesOf(projectId).container])
    return result.code === 0 && result.out === 'true'
  }

  async function ensureNetworks(projectId) {
    const names = namesOf(projectId)
    const podman = (await engine()) === 'podman'
    const label = ['--label', `deplay.project=${projectId}`]
    for (const [name, options] of [[names.network, ['--internal']], [names.egress, podman ? ['--opt', 'isolate=true'] : []]]) {
      if ((await docker(['network', 'inspect', name])).code === 0) continue
      const created = await docker(['network', 'create', ...options, ...label, name])
      // Deux opérations peuvent créer le même réseau en même temps
      if (created.code !== 0 && (await docker(['network', 'inspect', name])).code !== 0) throw new Error(`could not create the private network: ${oneLine(created.err)}`)
    }
    return names
  }

  // Le serveur temporaire de l'initialisation n'écoute pas en TCP : une réponse sur 127.0.0.1 vient du serveur définitif
  async function waitReady(row) {
    const deadline = Date.now() + READY_TIMEOUT_MS
    for (;;) {
      try {
        await exec(row, ['mysql', '-h127.0.0.1', `-u${DB_USER}`, DB_NAME], { password: openSecret(row.password), input: 'SELECT 1;', timeoutMs: 10_000 })
        return
      } catch (error) {
        if (!(await running(row.projectId))) throw new Error('MySQL stopped while starting')
        if (Date.now() > deadline) throw new Error(`MySQL did not become ready: ${error.message}`)
      }
      await sleep(1000)
    }
  }

  async function start(row, initEnv) {
    const names = await ensureNetworks(row.projectId)
    await docker(['rm', '-f', names.container])
    const prepared = initEnv ? await containerEnv(initEnv) : { args: [], env: {}, cleanup: async () => {} }
    try {
      const result = await docker(databaseRunArgs({
        names, projectId: row.projectId, image, memory, cpus, podman: (await engine()) === 'podman', uidMap: await uidMap(), envArgs: prepared.args,
      }), prepared.env)
      if (result.code !== 0) throw new Error(`could not start MySQL: ${oneLine(result.err.split('\n').slice(-2).join(' '))}`)
    } finally {
      await prepared.cleanup()
    }
    await waitReady(row)
  }

  async function provision(row) {
    provisioning++
    try {
      const names = namesOf(row.projectId)
      // Une création interrompue laisse un volume à moitié initialisé, sans aucune donnée de l'utilisateur
      await docker(['rm', '-f', names.container])
      if ((await docker(['volume', 'inspect', names.volume])).code === 0) await must(['volume', 'rm', names.volume], 'could not reset the volume')
      await must(['volume', 'create', '--label', `deplay.project=${row.projectId}`, names.volume], 'could not create the volume')
      const secrets = { password: newPassword(), rootPassword: newPassword() }
      const sealed = { password: sealSecret(secrets.password), rootPassword: sealSecret(secrets.rootPassword) }
      await save(row, sealed)
      Object.assign(row, sealed)
      await start(row, { MYSQL_ROOT_PASSWORD: secrets.rootPassword, MYSQL_ROOT_HOST: 'localhost', MYSQL_DATABASE: DB_NAME, MYSQL_USER: DB_USER, MYSQL_PASSWORD: secrets.password })
      await save(row, { initializedAt: new Date(), lastBackupAt: new Date() })
      await saveStatus(row, { status: 'running', error: '' })
      log(`Database of project ${row.projectId} is ready`)
      restartService(row.projectId)
    } catch (error) {
      await docker(['rm', '-f', namesOf(row.projectId).container])
      await saveStatus(row, { status: 'error', error: oneLine(error.message) })
      log(`Database of project ${row.projectId} not created: ${oneLine(error.message)}`)
    } finally {
      provisioning--
    }
  }

  // ───────────── sauvegardes ─────────────

  async function backup(row, kind) {
    const dir = dirOf(row)
    await mkdir(dir, { recursive: true, mode: 0o700 })
    const name = backupName(kind)
    const part = join(dir, `${name}.part`)
    try {
      await exec(row, ['mysqldump', '-uroot', '--single-transaction', '--quick', '--routines', '--events', '--triggers', '--no-tablespaces', '--set-gtid-purged=OFF', DB_NAME],
        { password: openSecret(row.rootPassword), output: part, timeoutMs: TRANSFER_TIMEOUT_MS })
      await rename(part, join(dir, name))
    } catch (error) {
      await rm(part, { force: true })
      throw new Error(`backup failed: ${error.message}`)
    }
    for (const old of backupsToPrune(await readdir(dir))) await rm(join(dir, old), { force: true })
    await save(row, { lastBackupAt: new Date() })
    return name
  }

  // Le fichier est relu avec le compte du service, jamais root : son contenu vient de l'utilisateur
  async function load(row, name) {
    await asRoot(row, `DROP DATABASE IF EXISTS \`${DB_NAME}\`; CREATE DATABASE \`${DB_NAME}\` CHARACTER SET utf8mb4;`)
    await exec(row, ['mysql', `-u${DB_USER}`, DB_NAME], { password: openSecret(row.password), input: [createReadStream(join(dirOf(row), name)), createGunzip()], timeoutMs: TRANSFER_TIMEOUT_MS })
  }

  async function restore(row, requestedName) {
    const wanted = parseBackupName(requestedName)
    if (!wanted || !(await stat(join(dirOf(row), wanted.name)).catch(() => null))) throw new Error('this backup no longer exists')
    const previous = await backup(row, 'prerestore')
    await setWritable(row, true)
    try {
      await load(row, wanted.name)
    } catch (error) {
      await load(row, previous)
      throw new Error(`the backup could not be restored, the previous data was put back: ${error.message}`)
    } finally {
      restartService(row.projectId)
    }
  }

  // ───────────── limites ─────────────

  // Au-delà de la limite : lecture et suppression seulement, pour que l'utilisateur puisse faire de la place
  async function setWritable(row, writable) {
    const account = `'${DB_USER}'@'%'`
    await asRoot(row, writable
      ? `GRANT ALL PRIVILEGES ON \`${DB_NAME}\`.* TO ${account};`
      : `REVOKE ALL PRIVILEGES ON \`${DB_NAME}\`.* FROM ${account}; GRANT SELECT, DELETE, DROP, EXECUTE, SHOW VIEW ON \`${DB_NAME}\`.* TO ${account};`)
    await save(row, { overLimit: !writable })
    row.overLimit = !writable
  }

  async function checkSize(row) {
    const du = await exec(row, ['du', '-sb', `${DATA_DIR}/${DB_NAME}`], { password: '' })
    // Un DELETE libère de la place dans les fichiers sans les réduire : cette place réutilisable n'est pas comptée
    const free = Number(await asRoot(row, `SET SESSION information_schema_stats_expiry = 0; SELECT COALESCE(SUM(DATA_FREE), 0) FROM information_schema.TABLES WHERE TABLE_SCHEMA = '${DB_NAME}';`))
    const bytes = Math.max(0, Number(du.split(/\s+/)[0]) - free)
    if (!Number.isFinite(bytes)) return
    if (bytes !== Number(row.sizeBytes)) await save(row, { sizeBytes: Math.min(bytes, 2 ** 31 - 1) })
    const change = !row.overLimit && bytes > maxBytes ? false : row.overLimit && bytes < maxBytes * 0.9 ? true : null
    if (change === null) return
    await setWritable(row, change)
    // Les connexions ouvertes gardent leurs anciens droits : on les ferme en relançant MySQL
    await start(row)
    log(`Database of project ${row.projectId} is ${change ? 'writable again' : 'read-only (size limit)'}`)
  }

  // ───────────── cycle de vie ─────────────

  async function rotate(row) {
    const password = newPassword()
    // Les deux mots de passe marchent jusqu'à ce que le nouveau soit enregistré : aucun échec ne laisse le service dehors
    await asRoot(row, `ALTER USER '${DB_USER}'@'%' IDENTIFIED BY '${password}' RETAIN CURRENT PASSWORD;`)
    const sealed = sealSecret(password)
    await save(row, { password: sealed })
    row.password = sealed
    await asRoot(row, `ALTER USER '${DB_USER}'@'%' DISCARD OLD PASSWORD;`)
    restartService(row.projectId)
  }

  async function remove(row) {
    const { projectId } = row
    const names = namesOf(projectId)
    let keepVolume = false
    if (row.initializedAt) {
      try {
        if (!(await running(projectId))) await start(row)
        await backup(row, 'final')
      } catch (error) {
        keepVolume = true
        log(`Database of deleted project ${projectId}: ${error.message}. Its volume ${names.volume} is kept: check it by hand.`)
      }
    }
    await docker(['stop', names.container])
    await docker(['rm', '-f', names.container])
    // Le service encore branché sur ces réseaux empêcherait de les retirer ; le worker le relance ensuite sans la base
    await stopService(projectId)
    for (const network of [names.network, names.egress]) await docker(['network', 'rm', network])
    if (!keepVolume) await docker(['volume', 'rm', names.volume])
    await prisma.database.deleteMany({ where: { id: row.id } })
    for (const map of [checkedAt, sizedAt, backupTriedAt]) map.delete(row.id)
    restartService(projectId)
    log(`Removed database of project ${projectId}`)
  }

  async function runRequest(row) {
    const [action, argument] = row.requested.split(':')
    // Retirée avant l'exécution : un arrêt du worker en plein travail ne rejoue pas une restauration
    await save(row, { requested: '' })
    try {
      if (action === 'backup') await backup(row, 'manual')
      else if (action === 'rotate') await rotate(row)
      else if (action === 'restore') await restore(row, argument)
      await save(row, { error: '' })
    } catch (error) {
      await save(row, { error: oneLine(error.message) })
      log(`Database of project ${row.projectId}, ${action}: ${oneLine(error.message)}`)
    }
  }

  async function maintain(row, project) {
    if (isSuspended(project)) {
      if (await running(row.projectId)) await docker(['stop', namesOf(row.projectId).container])
      if (row.status !== 'stopped') await saveStatus(row, { status: 'stopped' })
      return
    }
    if (!(await running(row.projectId))) await start(row)
    if (row.status !== 'running') await saveStatus(row, { status: 'running', error: '' })
    if (row.requested) return runRequest(row)
    if (Date.now() - (sizedAt.get(row.id) ?? 0) > SIZE_MS) {
      sizedAt.set(row.id, Date.now())
      await checkSize(row)
    }
    if (Date.now() - (row.lastBackupAt?.getTime() ?? 0) > DAY_MS && Date.now() - (backupTriedAt.get(row.id) ?? 0) > BACKUP_RETRY_MS) {
      backupTriedAt.set(row.id, Date.now())
      await backup(row, 'daily')
    }
  }

  async function handle(row, project) {
    try {
      if (row.status === 'deleting') await remove(row)
      else if (!row.initializedAt) await provision(row)
      else await maintain(row, project)
    } catch (error) {
      if (row.status !== 'deleting') await saveStatus(row, { status: 'error', error: oneLine(error.message) }).catch(() => {})
      log(`Database of project ${row.projectId}: ${oneLine(error.message)}`)
    }
  }

  // Sauvegardes des bases supprimées, au bout du délai annoncé
  async function cleanBackups() {
    for (const entry of await readdir(backupsDir, { withFileTypes: true }).catch(() => [])) {
      if (!entry.isDirectory() || (await prisma.database.findUnique({ where: { id: entry.name }, select: { id: true } }))) continue
      const dir = join(backupsDir, entry.name)
      if (Date.now() - (await stat(dir)).mtimeMs < DELETED_BACKUP_DAYS * DAY_MS) continue
      await rm(dir, { recursive: true, force: true })
      log(`Removed the backups of deleted database ${entry.name}`)
    }
  }

  // Appelé à chaque tour du worker. Le travail continue en arrière-plan : une création ne retarde ni les builds ni les autres bases.
  async function tick() {
    const rows = await prisma.database.findMany()
    for (const row of rows) {
      if (busy.has(row.id)) continue
      const waiting = !row.initializedAt && row.status !== 'deleting'
      if (waiting && (row.status !== 'creating' || provisioning > 0)) continue
      const urgent = waiting || row.requested || row.status === 'deleting'
      if (!urgent && Date.now() - (checkedAt.get(row.id) ?? 0) < CHECK_MS) continue
      if (row.status === 'deleting' && Date.now() - (checkedAt.get(row.id) ?? 0) < 3000) continue
      const project = await prisma.project.findUnique({ where: { id: row.projectId }, select: { status: true, suspendedAt: true } })
      checkedAt.set(row.id, Date.now())
      busy.add(row.id)
      handle(row, project).finally(() => busy.delete(row.id))
    }
    if (Date.now() - cleanedAt > BACKUP_RETRY_MS) {
      cleanedAt = Date.now()
      await cleanBackups()
    }
  }

  // Ce qu'il faut donner à un service au démarrage : rien s'il n'a pas de base prête
  async function linkFor(projectId) {
    const row = await prisma.database.findUnique({ where: { projectId } })
    if (!row?.initializedAt || row.status === 'deleting') return { env: {}, networkArgs: [] }
    const names = await ensureNetworks(projectId)
    return { env: databaseEnv(openSecret(row.password)), networkArgs: ['--network', names.egress, '--network', names.network] }
  }

  return { tick, linkFor, idle: () => busy.size === 0 }
}
