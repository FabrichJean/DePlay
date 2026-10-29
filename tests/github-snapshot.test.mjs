import { test } from 'node:test'
import assert from 'node:assert/strict'
import { githubSnapshot, GithubUnavailable } from '../utils/github-snapshot.mjs'
import { analyze } from '../utils/project-analysis.mjs'

// GitHub simulé : { 'chemin API': [statut, corps] } ; les blobs sont servis en texte brut
function fakeGithub(routes, calls = []) {
  return async (url, options) => {
    const path = url.replace('https://api.github.com', '')
    calls.push({ path, auth: options.headers.Authorization, accept: options.headers.Accept })
    const hit = routes[path]
    if (!hit) return new Response('{}', { status: 404 })
    const [status, body, headers = {}] = hit
    const raw = typeof body === 'string'
    return new Response(raw ? body : JSON.stringify(body), { status, headers })
  }
}
const config = { rootDirectory: './', name: 'x', type: 'website', branch: 'main', repository: 'you/app' }
const tree = (entries) => ({ tree: entries.map(([path, sha, extra = {}]) => ({ path, type: 'blob', sha, size: 10, mode: '100644', ...extra })), truncated: false })
const branch = (name, sha) => ({ name, commit: { commit: { tree: { sha } } } })

test('snapshot of a repository: files, branch, key texts', async () => {
  const pkg = JSON.stringify({ name: 'a', main: 'server.js', dependencies: { express: '4' }, scripts: { start: 'node server.js' } })
  const calls = []
  const routes = {
    '/repos/you/app': [200, { private: true, archived: false, default_branch: 'main', size: 120 }],
    '/repos/you/app/branches?per_page=30': [200, [{ name: 'main' }, { name: 'dev' }]],
    '/repos/you/app/branches/main': [200, branch('main', 'T1')],
    '/repos/you/app/git/trees/T1?recursive=1': [200, tree([['package.json', 'b1'], ['server.js', 'b2'], ['README.md', 'b3'], ['link', 'b4', { mode: '120000' }], ['vendor/x', 'c1', { type: 'commit' }]])],
    '/repos/you/app/git/blobs/b1': [200, pkg],
    '/repos/you/app/git/blobs/b2': [200, 'app.listen(3000)'],
  }
  const snapshot = await githubSnapshot({ repository: 'you/app', branch: 'main', config, token: 'tok', fetchImpl: fakeGithub(routes, calls) })
  assert.deepEqual(snapshot.paths.sort(), ['README.md', 'link', 'package.json', 'server.js'])
  assert.deepEqual(snapshot.symlinks, ['link'])
  assert.deepEqual(snapshot.submodules, ['vendor/x'])
  assert.equal(snapshot.texts['package.json'], pkg)
  assert.equal(snapshot.texts['server.js'], 'app.listen(3000)')
  assert.equal(snapshot.repo.private, true)
  assert.equal(snapshot.repo.branchExists, true)
  assert.equal(snapshot.repo.analyzedBranch, 'main')
  assert.ok(calls.every((call) => call.auth === 'Bearer tok'))
  assert.ok(!calls.some((call) => call.path.includes('README')), 'files that are not useful are not downloaded')
  // et l'analyse du serveur Node déployé comme site
  const result = analyze(snapshot, { ...config, preset: 'vite', installCommand: 'npm install', buildCommand: 'npm run build', outputDirectory: 'dist', startCommand: '', runtime: 'node', envKeys: [] })
  assert.ok(result.findings.some((item) => item.id === 'type.node-server'))
  assert.ok(result.findings.some((item) => item.id === 'repo.symlinks'))
  assert.ok(result.findings.some((item) => item.id === 'repo.submodules'))
})

test('missing branch: the default branch is analysed and the branches listed', async () => {
  const routes = {
    '/repos/you/app': [200, { private: false, default_branch: 'master', size: 1 }],
    '/repos/you/app/branches?per_page=30': [200, [{ name: 'master' }]],
    '/repos/you/app/branches/master': [200, branch('master', 'T2')],
    '/repos/you/app/git/trees/T2?recursive=1': [200, tree([['index.html', 'h1']])],
  }
  const snapshot = await githubSnapshot({ repository: 'you/app', branch: 'main', config, token: null, fetchImpl: fakeGithub(routes) })
  assert.equal(snapshot.repo.branchExists, false)
  assert.equal(snapshot.repo.analyzedBranch, 'master')
  assert.deepEqual(snapshot.paths, ['index.html'])
  const result = analyze(snapshot, { ...config, preset: 'static', installCommand: '', buildCommand: '', outputDirectory: '.', startCommand: '', runtime: 'node', envKeys: [] })
  assert.equal(result.ok, true)
  assert.equal(result.findings.find((item) => item.id === 'repo.branch').fixes[0].patch.branch, 'master')
})

test('branch names with slashes are encoded segment by segment', async () => {
  const calls = []
  const routes = {
    '/repos/you/app': [200, { default_branch: 'main' }],
    '/repos/you/app/branches?per_page=30': [200, [{ name: 'feature/x y' }]],
    '/repos/you/app/branches/feature/x%20y': [200, branch('feature/x y', 'T3')],
    '/repos/you/app/git/trees/T3?recursive=1': [200, tree([['index.html', 'h1']])],
  }
  const snapshot = await githubSnapshot({ repository: 'you/app', branch: 'feature/x y', config, token: 't', fetchImpl: fakeGithub(routes, calls) })
  assert.equal(snapshot.repo.branchExists, true)
})

test('empty repository, unreachable repository', async () => {
  const empty = await githubSnapshot({ repository: 'you/app', branch: 'main', config, token: 't', fetchImpl: fakeGithub({ '/repos/you/app': [200, { default_branch: 'main', size: 0 }], '/repos/you/app/branches?per_page=30': [200, []] }) })
  assert.equal(empty.repo.empty, true)
  assert.equal(analyze(empty, { ...config, preset: 'static', rootDirectory: './' }).findings[0].id, 'repo.empty')

  const noScope = await githubSnapshot({ repository: 'you/app', branch: 'main', config, token: 't', fetchImpl: fakeGithub({ '/user': [200, {}, { 'x-oauth-scopes': 'read:user' }] }) })
  assert.deepEqual(noScope.repo, { reachable: false, reason: 'private' })
  const withScope = await githubSnapshot({ repository: 'you/app', branch: 'main', config, token: 't', fetchImpl: fakeGithub({ '/user': [200, {}, { 'x-oauth-scopes': 'repo, read:user' }] }) })
  assert.equal(withScope.repo.reason, 'not-found')
  const anonymous = await githubSnapshot({ repository: 'you/app', branch: 'main', config, token: null, fetchImpl: fakeGithub({}) })
  assert.equal(anonymous.repo.reason, 'private')
})

test('GitHub outages do not look like project problems', async () => {
  await assert.rejects(githubSnapshot({ repository: 'you/app', branch: 'main', config, token: 't', fetchImpl: fakeGithub({ '/repos/you/app': [503, '{}'] }) }), GithubUnavailable)
  await assert.rejects(githubSnapshot({ repository: 'you/app', branch: 'main', config, token: 't', fetchImpl: fakeGithub({ '/repos/you/app': [403, '{}', { 'x-ratelimit-remaining': '0' }] }) }), GithubUnavailable)
  await assert.rejects(githubSnapshot({ repository: 'you/app', branch: 'main', config, token: 't', fetchImpl: async () => { throw new Error('offline') } }), GithubUnavailable)
  await assert.rejects(githubSnapshot({ repository: '../etc/passwd', branch: 'main', config, token: 't', fetchImpl: fakeGithub({}) }), GithubUnavailable)
})

test('root directory: the files of that folder are read', async () => {
  const routes = {
    '/repos/you/app': [200, { default_branch: 'main' }],
    '/repos/you/app/branches?per_page=30': [200, [{ name: 'main' }]],
    '/repos/you/app/branches/main': [200, branch('main', 'T4')],
    '/repos/you/app/git/trees/T4?recursive=1': [200, tree([['apps/web/package.json', 'p1'], ['apps/web/.env.example', 'e1'], ['package.json', 'p0']])],
    '/repos/you/app/git/blobs/p1': [200, JSON.stringify({ devDependencies: { vite: '5' }, scripts: { build: 'vite build' } })],
    '/repos/you/app/git/blobs/e1': [200, 'API_URL=\n'],
    '/repos/you/app/git/blobs/p0': [200, JSON.stringify({ workspaces: ['apps/*'] })],
  }
  const snapshot = await githubSnapshot({ repository: 'you/app', branch: 'main', config: { ...config, rootDirectory: 'apps/web' }, token: 't', fetchImpl: fakeGithub(routes) })
  assert.deepEqual(Object.keys(snapshot.texts).sort(), ['.env.example'.replace(/^/, 'apps/web/'), 'apps/web/package.json', 'package.json'].sort())
  const result = analyze(snapshot, { ...config, rootDirectory: 'apps/web', preset: 'vite', installCommand: 'npm install', buildCommand: 'npm run build', outputDirectory: 'dist', startCommand: '', runtime: 'node', envKeys: [] })
  assert.ok(result.findings.some((item) => item.id === 'env.missing'))
  assert.ok(result.findings.some((item) => item.id === 'root.workspace-install'))
})
