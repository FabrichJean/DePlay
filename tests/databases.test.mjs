import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DB_ENV_NAMES, backupName, backupsToPrune, databaseEnv, parseBackupName } from '../utils/database.mjs'
import { databaseNames, databaseRunArgs } from '../worker/databases.mjs'

test('the interface announces exactly the variables given to the service', () => {
  assert.deepEqual(Object.keys(databaseEnv('x')).sort(), [...DB_ENV_NAMES].sort())
})

test('the password is encoded in DATABASE_URL', () => {
  const url = new URL(databaseEnv('a/b@c:d').DATABASE_URL)
  assert.equal(url.hostname, 'db')
  assert.equal(decodeURIComponent(url.password), 'a/b@c:d')
})

test('backup names round-trip and refuse anything else', () => {
  const name = backupName('manual', new Date('2026-12-30T10:11:12Z'))
  assert.equal(name, '20261230-101112-manual.sql.gz')
  assert.deepEqual(parseBackupName(name), { name, kind: 'manual', createdAt: '2026-12-30T10:11:12Z' })
  for (const bad of ['../../.env', `../${name}`, `${name}.part`, `${name}\n`, '20261230-101112-other.sql.gz', '', null, 3, [name]]) assert.equal(parseBackupName(bad), null, String(bad))
})

test('pruning keeps the newest backups of each kind and ignores other files', () => {
  const daily = Array.from({ length: 9 }, (_, i) => `2026120${i + 1}-030000-daily.sql.gz`)
  const manual = ['20260101-000000-manual.sql.gz']
  assert.deepEqual(backupsToPrune([...daily, ...manual, 'x.part']).sort(), daily.slice(0, 2))
})

test('the MySQL container is private and unprivileged', () => {
  const args = databaseRunArgs({ names: databaseNames('deplay-', 'p1'), projectId: 'p1', image: 'mysql:8.4', memory: '512m', cpus: '1', podman: true, uidMap: '0:1:65536' })
  assert.ok(!args.includes('-p') && !args.includes('--publish') && !args.includes('--privileged') && !args.includes('--cap-add'))
  assert.equal(args[args.indexOf('--network') + 1], 'deplay-dbnet-p1')
  assert.equal(args.filter((arg) => arg === '--network').length, 1)
  assert.equal(args[args.indexOf('--cap-drop') + 1], 'ALL')
  assert.ok(args.includes('no-new-privileges') && args.includes('--read-only'))
  assert.equal(args[args.indexOf('--user') + 1], 'mysql')
})
