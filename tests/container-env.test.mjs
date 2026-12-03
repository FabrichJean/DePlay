import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, stat } from 'node:fs/promises'
import { containerEnv, splitContainerEnv } from '../worker/container-env.mjs'

test('single-line values go to the file, never to the host environment', () => {
  const { lines, passthrough, dropped } = splitContainerEnv({ API_KEY: 'a=b c', CONTAINERS_CONF: '/work/evil.conf', PYTHONPATH: '/work', EMPTY: '' })
  assert.deepEqual(lines, ['API_KEY=a=b c', 'CONTAINERS_CONF=/work/evil.conf', 'PYTHONPATH=/work', 'EMPTY='])
  assert.deepEqual(passthrough, {})
  assert.deepEqual(dropped, [])
})

test('multi-line values stay in the environment only for harmless names', () => {
  const pem = '-----BEGIN KEY-----\nabc\n-----END KEY-----'
  const { lines, passthrough, dropped } = splitContainerEnv({
    PRIVATE_KEY: pem, GCONV_PATH: 'x\ny', LD_AUDIT: 'a\nb', CONTAINERS_CONF: 'a\nb', BUILDAH_ISOLATION: 'chroot\n', PYTHONSTARTUP: 'a\nb',
    GODEBUG: 'a\nb', HTTPS_PROXY: 'a\nb', XDG_CONFIG_HOME: 'a\nb', NODE_OPTIONS: 'a\nb', REGISTRY_AUTH_FILE: 'a\nb', 'bad-name': 'x',
  })
  assert.deepEqual(lines, [])
  assert.deepEqual(passthrough, { PRIVATE_KEY: pem })
  assert.deepEqual(dropped.sort(), ['BUILDAH_ISOLATION', 'CONTAINERS_CONF', 'GCONV_PATH', 'GODEBUG', 'HTTPS_PROXY', 'LD_AUDIT', 'NODE_OPTIONS', 'PYTHONSTARTUP', 'REGISTRY_AUTH_FILE', 'XDG_CONFIG_HOME', 'bad-name'])
})

test('the env file is private and removed by cleanup', async () => {
  const prepared = await containerEnv({ A: '1', B: 'two words', MULTI: 'x\ny' })
  assert.equal(prepared.args[0], '--env-file')
  const file = prepared.args[1]
  assert.deepEqual(prepared.args.slice(2), ['-e', 'MULTI'])
  assert.deepEqual(prepared.env, { MULTI: 'x\ny' })
  assert.equal(await readFile(file, 'utf8'), 'A=1\nB=two words\n')
  assert.equal((await stat(file)).mode & 0o777, 0o600)
  await prepared.cleanup()
  await assert.rejects(stat(file))
})

test('no file when there is nothing to pass', async () => {
  const prepared = await containerEnv({})
  assert.deepEqual(prepared.args, [])
  await prepared.cleanup()
})
