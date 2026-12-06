import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { transformSync } from 'esbuild'
import { PrismaClient } from '@prisma/client'

// Le journal d'activité : masquage des secrets, écriture par lots dans une base de test
const dir = mkdtempSync(join(tmpdir(), 'activity-'))
const dbFile = join(dir, 'test.db')
const migration = readFileSync(new URL('../prisma/migrations/20261206120000_activity_log/migration.sql', import.meta.url), 'utf8')
execFileSync('sqlite3', [dbFile], { input: migration })

const prisma = new PrismaClient({ datasources: { db: { url: `file:${dbFile}` } } })
globalThis.prisma = prisma
globalThis.clientIp = () => '203.0.113.9'
globalThis.getHeader = (_event, name) => (name === 'user-agent' ? 'test-agent' : undefined)

const source = readFileSync(new URL('../server/utils/activity.ts', import.meta.url), 'utf8')
const file = join(dir, 'activity.mjs')
writeFileSync(file, transformSync(source, { loader: 'ts', format: 'esm' }).code)
const { activity, redact, flushActivity, pushActivity } = await import(file)

test('redact hides secret-looking keys, at any depth', () => {
  const out = redact({ names: ['A'], password: 'x', nested: { apiToken: 'y', ok: 1 }, authorization: 'Bearer z' })
  assert.deepEqual(out, { names: ['A'], password: '[hidden]', nested: { apiToken: '[hidden]', ok: 1 }, authorization: '[hidden]' })
})

test('activity() writes one row with actor, target and redacted details', async () => {
  const event = { method: 'POST', path: '/api/tokens?x=1', context: { apiToken: { userId: 'user_1', name: 'cli' } } }
  activity(event, { action: 'token.create', targetType: 'token', targetId: 't1', targetName: 'My token', details: { secret: 'abc', allowShell: true } })
  await flushActivity()
  const rows = await prisma.activityLog.findMany()
  assert.equal(rows.length, 1)
  assert.equal(rows[0].userId, 'user_1')
  assert.equal(rows[0].via, 'token')
  assert.equal(rows[0].path, '/api/tokens')
  assert.equal(rows[0].ip, '203.0.113.9')
  assert.deepEqual(JSON.parse(rows[0].details), { secret: '[hidden]', allowShell: true })
})

test('batches are written together and an anonymous visitor is recorded', async () => {
  for (let i = 0; i < 5; i++) pushActivity({ action: 'http.request', path: `/api/x${i}`, status: 200 })
  await flushActivity()
  assert.equal(await prisma.activityLog.count({ where: { action: 'http.request', via: 'anonymous' } }), 5)
})

test.after(async () => { await prisma.$disconnect() })
