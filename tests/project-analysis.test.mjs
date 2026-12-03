import { test } from 'node:test'
import assert from 'node:assert/strict'
import { analyze, nodeMajors, referencedScripts, wantedTexts, candidateRoots, diffSettings, isDevServer } from '../utils/project-analysis.mjs'

// Instantané d'un projet à partir d'un objet { chemin: contenu }. Un contenu `null` : fichier présent mais non lu.
function snap(files, extra = {}) {
  const paths = Object.keys(files)
  const texts = {}
  for (const [path, content] of Object.entries(files)) if (typeof content === 'string' && content !== '') texts[path] = content
  return { source: 'git', paths, texts, repo: { reachable: true, empty: false, branchExists: true, defaultBranch: 'main', branches: ['main'], private: false, archived: false, sizeKb: 100 }, ...extra }
}
const site = (over = {}) => ({ name: 'demo', type: 'website', runtime: 'node', source: 'git', repository: 'you/demo', branch: 'main', preset: 'static', rootDirectory: './', installCommand: '', buildCommand: '', outputDirectory: '.', startCommand: '', envKeys: [], ...over })
const service = (over = {}) => site({ type: 'webservice', preset: 'vite', startCommand: 'npm start', installCommand: 'npm install', ...over })
const pkg = (value) => JSON.stringify(value)
const ids = (result, level) => result.findings.filter((item) => !level || item.level === level).map((item) => item.id)
const find = (result, id) => result.findings.find((item) => item.id === id)

test('the KMM_SERVICE case: a Node server deployed as a website', () => {
  const files = { 'package.json': pkg({ name: 'kmm', dependencies: { express: '^4.19.0' }, scripts: { start: 'node server.js' } }), 'server.js': 'const express = require("express"); app.listen(process.env.PORT || 3000)', 'package-lock.json': '{}' }
  const result = analyze(snap(files), site({ preset: 'vite', installCommand: 'npm install', buildCommand: 'npm run build', outputDirectory: 'dist' }))
  assert.equal(result.ok, false)
  assert.ok(ids(result, 'error').includes('type.node-server'))
  assert.ok(!ids(result).includes('cmd.build-script'), 'the type error explains the build error')
  const fix = find(result, 'type.node-server').fixes[0]
  assert.equal(fix.patch.type, 'webservice')
  assert.equal(fix.patch.startCommand, 'npm start')
  assert.equal(fix.patch.runtime, 'node')
  // le correctif suffit : plus aucune erreur une fois appliqué
  const fixed = analyze(snap(files), { ...service(), ...fix.patch })
  assert.deepEqual(ids(fixed, 'error'), [])
})

test('a Nuxt 3 site with the default settings passes, and nuxt build is flagged', () => {
  const files = { 'package.json': pkg({ dependencies: { nuxt: '^3.13.0' }, scripts: { build: 'nuxt build', generate: 'nuxt generate' } }), 'package-lock.json': '{}', 'nuxt.config.ts': 'export default defineNuxtConfig({})' }
  const ok = analyze(snap(files), site({ preset: 'nuxt', installCommand: 'npm install', buildCommand: 'npx nuxt generate', outputDirectory: '.output/public' }))
  assert.deepEqual(ids(ok, 'error'), [])
  assert.equal(ok.detected.stack, 'nuxt')
  assert.equal(ok.detected.label, 'Nuxt 3')
  assert.equal(ok.changes.length, 0)
  const bad = analyze(snap(files), site({ preset: 'nuxt', installCommand: 'npm install', buildCommand: 'npm run build', outputDirectory: '.output/public' }))
  assert.ok(ids(bad, 'warn').includes('build.nuxt-build'))
  assert.equal(find(bad, 'build.nuxt-build').fixes[0].patch.buildCommand, 'npm run generate')
})

test('Nuxt 3 server routes on a website are flagged', () => {
  const files = { 'package.json': pkg({ dependencies: { nuxt: '^3.13.0' } }), 'server/api/hello.ts': '', 'nuxt.config.ts': '' }
  const result = analyze(snap(files), site({ preset: 'nuxt', buildCommand: 'npx nuxt generate', outputDirectory: '.output/public', installCommand: 'npm install' }))
  assert.ok(ids(result, 'warn').includes('type.nuxt-server-routes'))
})

test('Next.js: server build is an error for a website, static export is fine', () => {
  const base = { 'package.json': pkg({ dependencies: { next: '14.2.0', react: '18' }, scripts: { build: 'next build' } }), 'package-lock.json': '{}' }
  const bad = analyze(snap({ ...base, 'next.config.js': 'module.exports = {}' }), site({ preset: 'next', installCommand: 'npm install', buildCommand: 'npm run build', outputDirectory: 'out' }))
  assert.ok(ids(bad, 'error').includes('type.next-server'))
  const fix = find(bad, 'type.next-server').fixes[0].patch
  assert.equal(fix.type, 'webservice')
  assert.equal(fix.startCommand, 'npx next start -p $PORT')
  assert.equal(fix.buildCommand, 'npm run build')
  const good = analyze(snap({ ...base, 'next.config.mjs': "export default { output: 'export' }" }), site({ preset: 'next', installCommand: 'npm install', buildCommand: 'npm run build', outputDirectory: 'out' }))
  assert.deepEqual(ids(good, 'error'), [])
  assert.ok(ids(good).includes('next.images'))
})

test('Vite: the output directory follows vite.config', () => {
  const files = { 'package.json': pkg({ devDependencies: { vite: '^5.0.0' }, scripts: { build: 'vite build' } }), 'package-lock.json': '{}', 'vite.config.ts': "export default { build: { outDir: 'build' } }" }
  const result = analyze(snap(files), site({ preset: 'vite', installCommand: 'npm install', buildCommand: 'npm run build', outputDirectory: 'dist' }))
  const finding = find(result, 'output.mismatch')
  assert.equal(finding.level, 'warn')
  assert.equal(finding.fixes[0].patch.outputDirectory, 'build')
  const fine = analyze(snap({ ...files, 'vite.config.ts': 'export default {}' }), site({ preset: 'vite', installCommand: 'npm install', buildCommand: 'npm run build', outputDirectory: 'dist' }))
  assert.deepEqual(ids(fine, 'warn'), [])
})

test('static HTML', () => {
  const ok = analyze(snap({ 'index.html': '<html>', 'style.css': '' }), site())
  assert.deepEqual(ids(ok, 'error'), [])
  assert.equal(ok.detected.stack, 'static')
  const nested = analyze(snap({ 'docs/index.html': '<html>', 'README.md': '' }), site())
  assert.ok(ids(nested, 'error').includes('root.empty'))
  assert.equal(find(nested, 'root.empty').fixes[0].patch.rootDirectory, 'docs')
  const emptyOutput = analyze(snap({ 'index.html': '<html>' }), site({ outputDirectory: 'dist' }))
  assert.ok(ids(emptyOutput, 'error').includes('output.missing'))
  const none = analyze(snap({ 'README.md': '# hi', 'logo.png': '' }), site())
  assert.ok(ids(none, 'error').includes('root.empty'))
})

test('a static site with a build command that cannot work', () => {
  const files = { 'package.json': pkg({ name: 'x', dependencies: { lodash: '4' } }), 'index.html': '<html>' }
  const result = analyze(snap(files), site({ preset: 'vite', installCommand: 'npm install', buildCommand: 'npm run build', outputDirectory: 'dist' }))
  assert.ok(ids(result, 'error').includes('cmd.build-script'))
  const fix = find(result, 'cmd.build-script').fixes
  assert.ok(fix.some((item) => item.patch.buildCommand === ''))
})

test('Python: uvicorn must be in requirements, port must come from $PORT', () => {
  const files = { 'requirements.txt': 'fastapi==0.110\n', 'main.py': 'from fastapi import FastAPI\napp = FastAPI()' }
  const result = analyze(snap(files), service({ runtime: 'python', installCommand: 'pip install -r requirements.txt', startCommand: 'python -m uvicorn main:app --host 0.0.0.0 --port $PORT' }))
  assert.ok(ids(result, 'error').includes('py.uvicorn'))
  const fixed = analyze(snap({ ...files, 'requirements.txt': 'fastapi\nuvicorn\n' }), service({ runtime: 'python', installCommand: 'pip install -r requirements.txt', startCommand: 'python -m uvicorn main:app --host 0.0.0.0 --port $PORT' }))
  assert.deepEqual(ids(fixed, 'error'), [])
  const fixedPort = analyze(snap({ ...files, 'requirements.txt': 'fastapi\nuvicorn\n' }), service({ runtime: 'python', installCommand: 'pip install -r requirements.txt', startCommand: 'python -m uvicorn main:app --port 8000' }))
  assert.ok(ids(fixedPort, 'error').includes('service.port'))
  assert.equal(fixedPort.recommended.startCommand, 'python -m uvicorn main:app --host 0.0.0.0 --port $PORT')
})

test('a Python project deployed as a website', () => {
  const result = analyze(snap({ 'requirements.txt': 'flask\n', 'app.py': 'from flask import Flask' }), site())
  assert.ok(ids(result, 'error').includes('type.python-website'))
  const patch = find(result, 'type.python-website').fixes[0].patch
  assert.equal(patch.type, 'webservice')
  assert.equal(patch.runtime, 'python')
  assert.match(patch.startCommand, /flask --app app run --host 0\.0\.0\.0 --port \$PORT/)
})

test('a Python service on the Node runtime, and the opposite', () => {
  const py = analyze(snap({ 'requirements.txt': 'flask\n', 'app.py': '' }), service({ runtime: 'node', startCommand: 'python app.py' }))
  assert.ok(ids(py, 'error').includes('service.runtime'))
  const node = analyze(snap({ 'package.json': pkg({ scripts: { start: 'node index.js' } }), 'index.js': '' }), service({ runtime: 'python', startCommand: 'npm start' }))
  assert.equal(find(node, 'service.runtime').level, 'warn')
})

test('repository: unreachable, empty, branch missing', () => {
  const none = analyze({ source: 'git', paths: [], texts: {}, repo: { reachable: false, reason: 'private' } }, site())
  assert.deepEqual(ids(none, 'error'), ['repo.unreachable'])
  const empty = analyze({ source: 'git', paths: [], texts: {}, repo: { reachable: true, empty: true, branchExists: false, branches: [], defaultBranch: '' } }, site())
  assert.deepEqual(ids(empty, 'error'), ['repo.empty'])
  const missing = analyze({ source: 'git', paths: ['index.html'], texts: {}, repo: { reachable: true, empty: false, branchExists: false, branches: ['master', 'dev'], defaultBranch: 'master', analyzedBranch: 'master' } }, site({ branch: 'main' }))
  assert.deepEqual(ids(missing, 'error'), [], 'Deplay falls back to the default branch: not blocking')
  assert.equal(find(missing, 'repo.branch').level, 'warn')
  const fixes = find(missing, 'repo.branch').fixes
  assert.equal(fixes[0].patch.branch, 'master')
  assert.equal(fixes[1].patch.branch, 'dev')
})

test('a project in a subfolder (monorepo) is found', () => {
  const files = { 'README.md': '', 'apps/web/package.json': pkg({ dependencies: { vite: '5' }, scripts: { build: 'vite build' } }), 'apps/api/package.json': pkg({}), 'packages/ui/package.json': pkg({}) }
  const result = analyze(snap(files), site({ preset: 'vite', buildCommand: 'npm run build', installCommand: 'npm install', outputDirectory: 'dist' }))
  const finding = find(result, 'root.empty')
  assert.equal(finding.level, 'error')
  assert.deepEqual(finding.fixes.map((item) => item.patch.rootDirectory), ['apps/api', 'apps/web', 'packages/ui'])
  const inside = analyze(snap(files), site({ rootDirectory: 'apps/web', preset: 'vite', buildCommand: 'npm run build', installCommand: 'npm install', outputDirectory: 'dist' }))
  assert.deepEqual(ids(inside, 'error'), [])
  const missing = analyze(snap(files), site({ rootDirectory: 'apps/nothing' }))
  assert.ok(ids(missing, 'error').includes('root.missing'))
  const dots = analyze(snap(files), site({ rootDirectory: '../etc' }))
  assert.ok(ids(dots, 'error').includes('root.invalid'))
})

test('Node engine versions', () => {
  const files = (engines) => ({ 'package.json': pkg({ dependencies: { vite: '5' }, scripts: { build: 'vite build' }, engines: { node: engines } }), 'package-lock.json': '{}' })
  const cfg = site({ preset: 'vite', installCommand: 'npm install', buildCommand: 'npm run build', outputDirectory: 'dist' })
  assert.equal(find(analyze(snap(files('>=18')), cfg), 'node.version').level, 'ok')
  assert.equal(find(analyze(snap(files('^18.0.0')), cfg), 'node.version').level, 'warn')
  assert.equal(find(analyze(snap(files('>=24')), cfg), 'node.version').level, 'warn')
  assert.equal(find(analyze(snap(files('^20 || ^22')), cfg), 'node.version').level, 'ok')
  assert.equal(find(analyze(snap(files('weird range')), cfg), 'node.version'), undefined)
})

test('nodeMajors', () => {
  const allows = (range, major = 22) => nodeMajors(range)?.ranges.some(([lo, hi]) => major >= lo && major <= hi)
  assert.equal(allows('>=18'), true)
  assert.equal(allows('>=18 <21'), false)
  assert.equal(allows('^22.1.0'), true)
  assert.equal(allows('~20.11'), false)
  assert.equal(allows('18.x'), false)
  assert.equal(allows('22'), true)
  assert.equal(allows('v22.3.0'), true)
  assert.equal(allows('14 - 20'), false)
  assert.equal(allows('<=22'), true)
  assert.equal(allows('<22'), false)
  assert.equal(allows('<23'), true)
  assert.equal(allows('>16'), true)
  assert.equal(allows('lts/*'), true)
  assert.equal(allows('*'), true)
  assert.equal(nodeMajors('lts/iron'), null)
  assert.equal(nodeMajors('nonsense words'), null)
  assert.equal(nodeMajors(''), null)
})

test('referencedScripts', () => {
  assert.deepEqual(referencedScripts('npm run build'), [{ pm: 'npm', script: 'build' }])
  assert.deepEqual(referencedScripts('npm install && npm run build -- --mode prod'), [{ pm: 'npm', script: 'build' }])
  assert.deepEqual(referencedScripts('yarn build'), [{ pm: 'yarn', script: 'build' }])
  assert.deepEqual(referencedScripts('yarn install --frozen-lockfile'), [])
  assert.deepEqual(referencedScripts('corepack pnpm run generate'), [{ pm: 'pnpm', script: 'generate' }])
  assert.deepEqual(referencedScripts('pnpm install'), [])
  assert.deepEqual(referencedScripts('npm start'), [{ pm: 'npm', script: 'start', builtin: true }])
  assert.deepEqual(referencedScripts('npx nuxt generate'), [])
  assert.deepEqual(referencedScripts('npm ci'), [])
  assert.deepEqual(referencedScripts('npm run-script lint ; npm run build'), [{ pm: 'npm', script: 'lint' }, { pm: 'npm', script: 'build' }])
})

test('package manager and install command', () => {
  const files = { 'package.json': pkg({ dependencies: { vite: '5' }, scripts: { build: 'vite build' } }), 'pnpm-lock.yaml': '' }
  const result = analyze(snap(files), site({ preset: 'vite', installCommand: 'npm install', buildCommand: 'npm run build', outputDirectory: 'dist' }))
  assert.equal(result.detected.packageManager, 'pnpm')
  const finding = find(result, 'cmd.pm-mismatch')
  assert.equal(finding.level, 'warn')
  assert.equal(finding.fixes[0].patch.installCommand, 'corepack pnpm install --frozen-lockfile')
  assert.equal(result.recommended.buildCommand, 'corepack pnpm run build')
  const yarn = analyze(snap({ 'package.json': pkg({ dependencies: { vite: '5' }, scripts: { build: 'vite build' } }), 'yarn.lock': '' }), site({ preset: 'vite', installCommand: 'npm install', buildCommand: 'npm run build', outputDirectory: 'dist' }))
  assert.equal(find(yarn, 'cmd.pm-mismatch').fixes[0].patch.installCommand, 'yarn install --frozen-lockfile')
})

test('commands that cannot run in the build image', () => {
  const files = { 'package.json': pkg({ dependencies: { vite: '5', 'node-sass': '7' }, scripts: { build: 'vite build' } }) }
  const result = analyze(snap(files), site({ preset: 'vite', installCommand: 'sudo apt-get install -y python3 && npm install', buildCommand: 'npm run build', outputDirectory: 'dist' }))
  assert.ok(ids(result, 'error').includes('cmd.install-forbidden'))
  assert.ok(ids(result, 'error').includes('deps.native-node-sass'))
  const noInstall = analyze(snap(files), site({ preset: 'vite', installCommand: '', buildCommand: 'npm run build', outputDirectory: 'dist' }))
  assert.ok(ids(noInstall, 'error').includes('cmd.no-install'))
})

test('web service: start script, start file, dev server', () => {
  const files = { 'package.json': pkg({ dependencies: { express: '4' }, scripts: {} }), 'index.js': 'app.listen(process.env.PORT)' }
  const noScript = analyze(snap(files), service({ startCommand: 'npm start' }))
  assert.ok(ids(noScript, 'error').includes('cmd.start-missing'), 'npm start only falls back to server.js')
  assert.equal(find(noScript, 'cmd.start-missing').fixes[0].patch.startCommand, 'node index.js')
  const withServerJs = analyze(snap({ ...files, 'server.js': 'app.listen(process.env.PORT)' }), service({ startCommand: 'npm start' }))
  assert.equal(find(withServerJs, 'cmd.start-missing'), undefined)
  const missingFile = analyze(snap(files), service({ startCommand: 'node server.js' }))
  assert.ok(ids(missingFile, 'error').includes('service.start-file'))
  assert.equal(find(missingFile, 'service.start-file').fixes[0].patch.startCommand, 'node index.js')
  const built = analyze(snap({ 'package.json': pkg({ scripts: { build: 'tsc', start: 'node dist/index.js' }, main: 'dist/index.js' }) }), service({ startCommand: 'node dist/index.js', buildCommand: '' }))
  assert.equal(find(built, 'service.start-file').level, 'warn')
  const dev = analyze(snap({ 'package.json': pkg({ scripts: { start: 'next dev' }, dependencies: { next: '14' } }) }), service({ startCommand: 'npm start' }))
  assert.ok(ids(dev, 'warn').includes('service.dev-server'))
  const empty = analyze(snap(files), service({ startCommand: '' }))
  assert.ok(ids(empty, 'error').includes('service.no-start'))
})

test('web service: port and host in the entry file', () => {
  const run = (source, extra = {}) => analyze(snap({ 'package.json': pkg({ main: 'server.js', dependencies: { express: '4' } }), 'server.js': source, ...extra }), service({ startCommand: 'node server.js' }))
  assert.ok(ids(run('app.listen(3000)'), 'error').includes('service.port'))
  assert.equal(find(run('app.listen(process.env.PORT || 3000)'), 'service.port').level, 'ok')
  assert.ok(ids(run("app.listen(PORT, 'localhost')"), 'error').includes('service.host'))
  assert.equal(find(run('app.listen(3000)', { 'server.js': undefined }), 'service.port'), undefined)
})

test('repository particularities', () => {
  const files = {
    'index.html': '', '.gitmodules': '[submodule "x"]', '.gitattributes': '*.png filter=lfs diff=lfs', '.env': 'SECRET=1', 'node_modules/a/index.js': '',
  }
  const result = analyze(snap(files, { symlinks: ['link'] }), site())
  for (const id of ['repo.submodules', 'repo.lfs', 'repo.symlinks', 'repo.env-committed', 'repo.node-modules']) assert.ok(ids(result, 'warn').includes(id), id)
  const clean = analyze(snap({ 'index.html': '' }), site())
  assert.equal(ids(clean).filter((id) => id.startsWith('repo.')).join(','), 'repo.reachable,repo.branch')
})

test('environment variables', () => {
  const files = { 'index.html': '', '.env.example': 'API_URL=\n# comment\nexport KEY=1\nPORT=3000\n' }
  const missing = analyze(snap(files), site({ envKeys: ['API_URL'] }))
  const finding = find(missing, 'env.missing')
  assert.equal(finding.level, 'warn')
  assert.match(finding.title, /1 variable/)
  assert.ok(finding.detail.includes('KEY'))
  const set = analyze(snap(files), site({ envKeys: ['API_URL', 'KEY'] }))
  assert.equal(find(set, 'env.missing'), undefined)
  assert.ok(ids(set).includes('env.public'))
  const reserved = analyze(snap(files), service({ envKeys: ['PORT'], startCommand: 'node index.js' }))
  assert.ok(ids(reserved).includes('env.reserved'))
  const empty = analyze(snap(files), site({ envKeys: ['API_URL', 'KEY'], emptyEnvKeys: ['KEY'] }))
  assert.ok(ids(empty, 'warn').includes('env.empty'))
})

test('account: name taken or reserved, limits, pause', () => {
  const account = { webServices: 2, webServicesLimit: 2, nameTaken: true, nameReserved: false, suggestions: ['demo-2'], storageQuota: 700 * 1048576, storageUsed: 0, buildsRunning: 1, buildsPaused: false }
  const result = analyze(snap({ 'index.html': '' }, { account }), site())
  assert.ok(ids(result, 'error').includes('name.taken'))
  assert.equal(find(result, 'name.taken').fixes[0].patch.name, 'demo-2')
  assert.ok(ids(result, 'info').includes('limit.queue'))
  const svc = analyze(snap({ 'package.json': pkg({ scripts: { start: 'node a.js' } }), 'a.js': 'listen(process.env.PORT)' }, { account: { ...account, nameTaken: false } }), service())
  assert.ok(ids(svc, 'error').includes('limit.services'))
  const reserved = analyze(snap({ 'index.html': '' }, { account: { ...account, nameTaken: false, nameReserved: true, webServices: 0 } }), site())
  assert.ok(ids(reserved, 'error').includes('name.reserved'))
  const paused = analyze(snap({ 'index.html': '' }, { account: { ...account, nameTaken: false, webServices: 0, buildsPaused: true, pausedMessage: 'Back soon' } }), site())
  assert.equal(find(paused, 'platform.paused').detail, 'Back soon')
})

test('upload: storage left and size', () => {
  const account = { webServices: 0, webServicesLimit: 2, nameTaken: false, storageQuota: 700 * 1048576, storageUsed: 690 * 1048576, buildsRunning: 0 }
  const result = analyze({ source: 'upload', paths: ['index.html'], texts: {}, totalBytes: 50 * 1048576, account }, site({ source: 'upload', repository: '' }))
  assert.ok(ids(result, 'error').includes('limit.storage'))
  const big = analyze({ source: 'upload', paths: ['index.html'], texts: {}, totalBytes: 250 * 1048576 }, site({ source: 'upload' }))
  assert.ok(ids(big, 'error').includes('files.too-large'))
  const none = analyze({ source: 'upload', paths: [], texts: {} }, site({ source: 'upload' }))
  assert.ok(ids(none, 'error').includes('files.none'))
})

test('unsupported stacks', () => {
  const hugo = analyze(snap({ 'hugo.toml': 'baseURL = "/"', 'content/_index.md': '' }), site())
  assert.ok(ids(hugo, 'error').includes('stack.unsupported'))
  assert.match(find(hugo, 'stack.unsupported').title, /Hugo/)
  const php = analyze(snap({ 'composer.json': '{}', 'index.php': '' }), site())
  assert.ok(ids(php, 'error').includes('stack.unsupported'))
  // A Dockerfile is no longer refused: the website is redirected to a Docker web service
  const docker = analyze(snap({ Dockerfile: 'FROM node' }), site())
  assert.ok(ids(docker, 'error').includes('stack.docker-website'))
  assert.equal(find(docker, 'stack.docker-website').fixes[0].patch.runtime, 'docker')
  const withHtml = analyze(snap({ 'index.html': '', Dockerfile: 'FROM nginx' }), site())
  assert.deepEqual(ids(withHtml, 'error'), [])
})

test('a broken package.json', () => {
  const result = analyze(snap({ 'package.json': '{ "name": "x", }' }), site({ preset: 'vite', installCommand: 'npm install', buildCommand: 'npm run build', outputDirectory: 'dist' }))
  assert.ok(ids(result, 'error').includes('pkg.invalid'))
})

test('workspaces', () => {
  const files = { 'package.json': pkg({ workspaces: ['apps/*'] }), 'apps/web/package.json': pkg({ dependencies: { vite: '5' }, scripts: { build: 'vite build' } }) }
  const result = analyze(snap(files, { texts: { 'package.json': files['package.json'], 'apps/web/package.json': files['apps/web/package.json'] } }), site({ rootDirectory: 'apps/web', preset: 'vite', installCommand: 'npm install', buildCommand: 'npm run build', outputDirectory: 'dist' }))
  const finding = find(result, 'root.workspace-install')
  assert.equal(finding.level, 'warn')
  assert.equal(finding.fixes[0].patch.installCommand, 'cd ../.. && npm install')
})

test('Astro, SvelteKit, Angular, CRA output directories', () => {
  const run = (dependencies, extra = {}, scripts = { build: 'x build' }) => analyze(snap({ 'package.json': pkg({ dependencies, scripts }), 'package-lock.json': '{}', ...extra }), site({ preset: 'vite', installCommand: 'npm install', buildCommand: 'npm run build', outputDirectory: 'x' }))
  assert.equal(run({ astro: '4' }).recommended.outputDirectory, 'dist')
  assert.equal(run({ astro: '4' }, { 'astro.config.mjs': "export default { outDir: './public-out' }" }).recommended.outputDirectory, 'public-out')
  assert.equal(run({ 'react-scripts': '5' }).recommended.outputDirectory, 'build')
  assert.equal(run({ gatsby: '5' }).recommended.outputDirectory, 'public')
  assert.equal(run({ '@docusaurus/core': '3' }).recommended.outputDirectory, 'build')
  const ng = run({ '@angular/core': '17' }, { 'angular.json': JSON.stringify({ projects: { app: { architect: { build: { builder: '@angular-devkit/build-angular:application', options: { outputPath: 'dist/app' } } } } } }) })
  assert.equal(ng.recommended.outputDirectory, 'dist/app/browser')
  const ng14 = run({ '@angular/core': '14' }, { 'angular.json': JSON.stringify({ projects: { app: { architect: { build: { builder: '@angular-devkit/build-angular:browser', options: { outputPath: 'dist/app' } } } } } }) })
  assert.equal(ng14.recommended.outputDirectory, 'dist/app')
  const kit = run({ '@sveltejs/kit': '2' })
  assert.ok(ids(kit, 'error').includes('type.sveltekit-server'))
  const kitStatic = run({ '@sveltejs/kit': '2', '@sveltejs/adapter-static': '3' })
  assert.deepEqual(ids(kitStatic, 'error'), [])
  assert.equal(kitStatic.recommended.outputDirectory, 'build')
  const astroServer = run({ astro: '4' }, { 'astro.config.mjs': "export default { output: 'server' }" })
  assert.ok(ids(astroServer, 'error').includes('type.astro-server'))
})

test('a website deployed as a web service suggests a website', () => {
  const result = analyze(snap({ 'index.html': '<html>' }), service({ runtime: 'node', startCommand: 'npx serve' }))
  const info = find(result, 'type.static-service')
  assert.equal(info.level, 'info')
  assert.equal(info.fixes[0].patch.type, 'website')
  assert.equal(info.fixes[0].patch.preset, 'static')
  const vite = analyze(snap({ 'package.json': pkg({ devDependencies: { vite: '5' }, scripts: { build: 'vite build' } }) }), service({ startCommand: 'npm start' }))
  const patch = find(vite, 'type.static-service').fixes[0].patch
  assert.equal(patch.type, 'website')
  assert.equal(patch.outputDirectory, 'dist')
  assert.equal(patch.buildCommand, 'npm run build')
})

test('diffSettings and the recommendation for a Vite site', () => {
  const files = { 'package.json': pkg({ devDependencies: { vite: '5' }, scripts: { build: 'vite build' } }), 'package-lock.json': '{}' }
  const result = analyze(snap(files), site({ preset: 'static', installCommand: '', buildCommand: '', outputDirectory: '.' }))
  const fields = result.changes.map((item) => item.field)
  assert.deepEqual(fields, ['preset', 'installCommand', 'buildCommand', 'outputDirectory'])
  assert.deepEqual(diffSettings(site({ preset: 'vite', installCommand: 'npm install', buildCommand: 'npm run build', outputDirectory: './dist/' }), result.recommended), [])
})

test('wantedTexts reads the project files, then the entry point', () => {
  const paths = ['package.json', 'server.js', 'src/big.js', '.env.example', 'README.md', 'apps/web/package.json']
  const first = wantedTexts(paths, { rootDirectory: './' }, {})
  assert.deepEqual(first.sort(), ['.env.example', 'package.json'])
  const second = wantedTexts(paths, { rootDirectory: './' }, { 'package.json': pkg({ scripts: { start: 'node --watch server.js' } }), '.env.example': '' })
  assert.deepEqual(second, ['server.js'])
  assert.deepEqual(wantedTexts(paths, { rootDirectory: 'apps/web' }, {}), ['apps/web/package.json', 'package.json'])
  assert.deepEqual(wantedTexts(paths, { rootDirectory: './' }, { 'package.json': '{}', '.env.example': '', 'server.js': '' }), [])
  assert.deepEqual(wantedTexts(['package.json'], { rootDirectory: './' }, {}, { 'package.json': 1_000_000 }), [])
})

test('candidateRoots ignores node_modules and hidden folders', () => {
  assert.deepEqual(candidateRoots(['a/package.json', 'node_modules/x/package.json', '.github/package.json', 'a/b/c/d/e/package.json', 'docs/index.html']), ['a', 'docs'])
})

test('partial analysis is flagged', () => {
  const result = analyze(snap({ 'index.html': '' }, { truncated: true }), site())
  assert.equal(result.partial, true)
  assert.ok(ids(result).includes('repo.truncated'))
})

test('development servers are recognised, production commands are not', () => {
  for (const command of ['npm run dev', 'yarn dev', 'nodemon server.js', 'next dev', 'next dev -p 3000', 'vite', 'vite --host', 'ng serve', 'nuxt dev']) assert.equal(isDevServer(command), true, command)
  for (const command of ['node dev-server.js', 'vite build', 'vite preview', 'next start', 'node server.js', 'npm start', 'npm run build && node dist/index.js', 'python main.py', 'node developer.js']) assert.equal(isDevServer(command), false, command)
})

test('a Node server deployed as a website also reports its code problems', () => {
  const files = { 'package.json': pkg({ main: 'server.js', scripts: { start: 'node server.js' }, dependencies: { express: '4' } }), 'server.js': 'app.listen(3000)' }
  const result = analyze(snap(files), site({ preset: 'vite', installCommand: 'npm install', buildCommand: 'npm run build', outputDirectory: 'dist' }))
  assert.ok(ids(result, 'error').includes('type.node-server'))
  assert.ok(ids(result, 'error').includes('service.port'), 'the fixed port is reported before the switch to a web service')
})

// ───────────── web services Docker ─────────────
const dockerService = (over = {}) => service({ runtime: 'docker', installCommand: '', buildCommand: '', startCommand: '', dockerfile: 'Dockerfile', containerPort: '', ...over })
const GO_DOCKERFILE = 'FROM golang:1.23 AS build\nWORKDIR /src\nCOPY . .\nRUN go build -o /app\nFROM gcr.io/distroless/base-debian12\nCOPY --from=build /app /app\nEXPOSE 8080\nCMD ["/app"]\n'

test('a Go project with a Dockerfile: website and Node service point to Docker, the fix passes', () => {
  const files = { 'go.mod': 'module x', 'main.go': 'package main', Dockerfile: GO_DOCKERFILE, '.dockerignore': '.git\n' }
  const asSite = analyze(snap(files), site())
  assert.ok(ids(asSite, 'error').includes('stack.docker-website'))
  const fix = find(asSite, 'stack.docker-website').fixes[0].patch
  assert.equal(fix.type, 'webservice')
  assert.equal(fix.runtime, 'docker')
  assert.equal(fix.dockerfile, 'Dockerfile')

  const asNode = analyze(snap(files), service())
  assert.ok(ids(asNode, 'error').includes('stack.docker-service'))

  const fixed = analyze(snap(files), dockerService(fix))
  assert.deepEqual(ids(fixed, 'error'), [])
  assert.ok(ids(fixed, 'ok').includes('docker.found'))
  assert.equal(find(fixed, 'docker.port').title, 'Traffic goes to port 8080')
  assert.equal(fixed.recommended.runtime, 'docker')
  assert.deepEqual(fixed.changes, [])
})

test('Docker: missing Dockerfile suggests the ones found', () => {
  const files = { 'docker/Dockerfile.prod': 'FROM node:22-slim\nCMD ["node","a.js"]\n', 'package.json': pkg({ name: 'x' }) }
  const result = analyze(snap(files), dockerService())
  const missing = find(result, 'docker.missing')
  assert.equal(missing.level, 'error')
  assert.deepEqual(missing.fixes.map((fix) => fix.patch.dockerfile), ['docker/Dockerfile.prod'])
  const fixed = analyze(snap(files), dockerService({ dockerfile: 'docker/Dockerfile.prod' }))
  assert.ok(!ids(fixed, 'error').includes('docker.missing'))
})

test('Docker: a Dockerfile at a custom path is enough to find the project', () => {
  const files = { 'deploy/app.Dockerfile': 'FROM nginx:1.27\nEXPOSE 80\n', 'README.md': '' }
  const result = analyze(snap(files), dockerService({ dockerfile: 'deploy/app.Dockerfile' }))
  assert.ok(!ids(result, 'error').includes('root.empty'))
  assert.ok(ids(result, 'ok').includes('docker.found'))
})

test('Docker: port checks', () => {
  const several = analyze(snap({ Dockerfile: 'FROM nginx:1.27\nEXPOSE 80 443\n' }), dockerService())
  assert.equal(find(several, 'docker.port-several').level, 'warn')
  assert.deepEqual(find(several, 'docker.port-several').fixes.map((fix) => fix.patch.containerPort), ['80', '443'])
  const none = analyze(snap({ Dockerfile: 'FROM node:22-slim\nCMD ["node","s.js"]\n' }), dockerService())
  assert.equal(find(none, 'docker.port-default').level, 'warn')
  const mismatch = analyze(snap({ Dockerfile: 'FROM node:22-slim\nEXPOSE 3000\nCMD ["node","s.js"]\n' }), dockerService({ containerPort: '5000' }))
  assert.equal(find(mismatch, 'docker.port-mismatch').fixes[0].patch.containerPort, '3000')
  const invalid = analyze(snap({ Dockerfile: 'FROM node:22-slim\nEXPOSE 3000\n' }), dockerService({ containerPort: '99999' }))
  assert.ok(ids(invalid, 'error').includes('docker.port-invalid'))
})

test('Docker: images, platform, command, build arguments, volumes and secrets', () => {
  const dockerfile = [
    'FROM --platform=linux/arm64 registry.example.com/team/base AS build',
    'ARG NPM_TOKEN',
    'ARG TARGETARCH',
    'FROM node',
    'VOLUME /var/lib/data',
    'COPY . .',
  ].join('\n')
  const result = analyze(snap({ Dockerfile: dockerfile, '.env': 'SECRET=1', 'package.json': pkg({}) }), dockerService())
  assert.ok(ids(result, 'error').includes('docker.platform'))
  assert.equal(find(result, 'docker.registry').level, 'warn')
  assert.ok(ids(result, 'info').includes('docker.latest'))
  assert.equal(find(result, 'docker.no-cmd').level, 'warn')
  assert.deepEqual(find(result, 'docker.args').fixes[0].patch.envAdd, ['NPM_TOKEN'])
  assert.ok(ids(result, 'info').includes('docker.volume'))
  assert.equal(find(result, 'docker.env-copied').level, 'warn')
  // Node.js rules do not apply to a Docker service
  assert.ok(!ids(result).some((id) => id.startsWith('cmd.') || id.startsWith('service.') || id.startsWith('node.')))

  const ignored = analyze(snap({ Dockerfile: 'FROM node:22-slim\nCOPY . .\nCMD ["node","s.js"]\nEXPOSE 3000\n', '.env': 'A=1', '.dockerignore': 'node_modules\n.env*\n' }), dockerService())
  assert.ok(!ids(ignored).includes('docker.env-copied'))
  assert.ok(!ids(ignored).includes('docker.ignore'))
  const started = analyze(snap({ Dockerfile: 'FROM node:22-slim\nEXPOSE 3000\n' }), dockerService({ startCommand: 'node server.js' }))
  assert.ok(ids(started, 'info').includes('docker.start'))
  assert.ok(!ids(started).includes('docker.no-cmd'))
})

test('Docker: a Node project with a Dockerfile can switch to Docker', () => {
  const files = { 'package.json': pkg({ dependencies: { express: '^4' }, scripts: { start: 'node server.js' } }), 'server.js': 'app.listen(process.env.PORT)', Dockerfile: 'FROM node:22-slim\nCOPY . .\nCMD ["node","server.js"]\n' }
  const result = analyze(snap(files), service())
  const hint = find(result, 'docker.available')
  assert.equal(hint.level, 'info')
  assert.equal(hint.fixes[0].patch.runtime, 'docker')
})

test('Docker: the Dockerfile and a custom one are read by the snapshot', () => {
  const paths = ['Dockerfile', '.dockerignore', 'ops/Dockerfile.web', 'src/a.go']
  assert.ok(wantedTexts(paths, { rootDirectory: './' }).includes('Dockerfile'))
  assert.ok(wantedTexts(paths, { rootDirectory: './' }).includes('.dockerignore'))
  assert.ok(wantedTexts(paths, { rootDirectory: './', dockerfile: 'ops/Dockerfile.web' }).includes('ops/Dockerfile.web'))
  assert.ok(!wantedTexts(paths, { rootDirectory: './', dockerfile: '../etc/passwd' }).includes('../etc/passwd'))
})
