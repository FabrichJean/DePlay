import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { transformSync } from 'esbuild'
import { PrismaClient } from '@prisma/client'

// Connexion GitHub propre à Deplay : état vérifié, jeton chiffré, un même compte GitHub sur plusieurs comptes Deplay
const dir = mkdtempSync(join(tmpdir(), 'github-'))
const dbFile = join(dir, 'test.db')
execFileSync('sqlite3', [dbFile], { input: readFileSync(new URL('../prisma/migrations/20261207090000_github_connection/migration.sql', import.meta.url), 'utf8') })
process.env.DEPLAY_SECRETS_KEY = Buffer.alloc(32, 7).toString('base64')
process.env.DEPLAY_GITHUB_CLIENT_ID = 'cid'
process.env.DEPLAY_GITHUB_CLIENT_SECRET = 'csecret'

const load = async (path, replace = (code) => code) => {
  const code = transformSync(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'), { loader: 'ts', format: 'esm' }).code
  const file = join(dir, `${path.replace(/\W/g, '_')}.mjs`)
  writeFileSync(file, replace(code))
  return import(file)
}

const prisma = new PrismaClient({ datasources: { db: { url: `file:${dbFile}` } } })
const events = []
Object.assign(globalThis, {
  prisma,
  defineEventHandler: (handler) => handler,
  requireSessionUser: (event) => ({ userId: event.userId }),
  getQuery: (event) => event.query,
  getCookie: (event) => event.cookie,
  setCookie: (event, _name, value) => { event.cookie = value },
  deleteCookie: () => {},
  setResponseHeader: () => {},
  sendRedirect: (_event, location) => location,
  createError: (input) => Object.assign(new Error(input.statusMessage), input),
  activity: (_event, entry) => events.push(entry),
})
const secrets = await load('server/utils/secrets.ts')
Object.assign(globalThis, { sealSecret: secrets.sealSecret, openSecret: secrets.openSecret })
const oauth = await load('server/utils/github-oauth.ts', (code) => code.replace('../../utils/platform-urls.mjs', new URL('../utils/platform-urls.mjs', import.meta.url).href))
Object.assign(globalThis, oauth)
const connect = (await load('server/api/github/connect.get.ts')).default
const callback = (await load('server/api/github/callback.get.ts')).default

const calls = []
globalThis.fetch = async (url, options = {}) => {
  calls.push({ url: String(url), method: options.method ?? 'GET', body: options.body })
  if (String(url).endsWith('/access_token')) return Response.json({ access_token: `tok-${calls.length}`, scope: 'repo' })
  if (String(url).endsWith('/user')) return Response.json({ id: 42, login: 'octocat' })
  return new Response(null, { status: 204 })
}

async function link(userId) {
  const event = { userId, query: { return: 'import' } }
  const authorize = new URL(await connect(event))
  event.query = { code: 'abc', state: authorize.searchParams.get('state') }
  return callback(event)
}

test('two Deplay accounts can link the same GitHub account, tokens encrypted', async () => {
  assert.equal(await link('user_a'), '/new/website?github=connected')
  assert.equal(await link('user_b'), '/new/website?github=connected')
  const rows = await prisma.githubConnection.findMany({ orderBy: { userId: 'asc' } })
  assert.deepEqual(rows.map((row) => [row.userId, row.githubId]), [['user_a', '42'], ['user_b', '42']])
  assert.ok(rows.every((row) => row.token.startsWith('enc1:')))
})

test('a wrong state, or a state issued to another account, is refused', async () => {
  const before = calls.length
  assert.equal(await callback({ userId: 'user_c', cookie: 'good.import.user_c', query: { code: 'x', state: 'bad' } }), '/new/website?github=failed')
  assert.equal(await callback({ userId: 'user_c', cookie: 'good.import.user_a', query: { code: 'x', state: 'good' } }), '/new/website?github=failed')
  assert.equal(calls.length, before)
  assert.equal(await prisma.githubConnection.count({ where: { userId: 'user_c' } }), 0)
})

test('disconnecting revokes only that token, never the whole grant', async () => {
  calls.length = 0
  assert.equal(await oauth.forgetGithubConnection('user_a'), true)
  assert.equal(calls[0].url, 'https://api.github.com/applications/cid/token')
  assert.equal(calls[0].method, 'DELETE')
  assert.equal(await prisma.githubConnection.count(), 1)
})

test.after(async () => { await prisma.$disconnect() })
