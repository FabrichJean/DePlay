import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_CONTAINER_PORT, describeDockerfile, normalizeContainerPort, normalizeDockerfilePath, parseDockerfile, registryOf, resolveContainerPort,
} from '../utils/docker-service.mjs'

test('Dockerfile paths stay inside the project', () => {
  assert.equal(normalizeDockerfilePath(''), 'Dockerfile')
  assert.equal(normalizeDockerfilePath(undefined), 'Dockerfile')
  assert.equal(normalizeDockerfilePath('./docker/Dockerfile.prod'), 'docker/Dockerfile.prod')
  assert.equal(normalizeDockerfilePath('api//Dockerfile'), 'api/Dockerfile')
  assert.equal(normalizeDockerfilePath('/etc/passwd'), null)
  assert.equal(normalizeDockerfilePath('../Dockerfile'), null)
  assert.equal(normalizeDockerfilePath('a/../../Dockerfile'), null)
  assert.equal(normalizeDockerfilePath('Docker file'), null)
  assert.equal(normalizeDockerfilePath('x'.repeat(201)), null)
})

test('container ports: empty is automatic, otherwise 1 to 65535', () => {
  assert.equal(normalizeContainerPort(''), null)
  assert.equal(normalizeContainerPort(null), null)
  assert.equal(normalizeContainerPort('3000'), 3000)
  assert.equal(normalizeContainerPort(8080), 8080)
  assert.equal(normalizeContainerPort('0'), undefined)
  assert.equal(normalizeContainerPort('70000'), undefined)
  assert.equal(normalizeContainerPort('80; rm'), undefined)
  assert.equal(normalizeContainerPort('3e3'), undefined)
})

test('parser joins continuations, skips comments and heredoc bodies', () => {
  const steps = parseDockerfile([
    '# syntax=docker/dockerfile:1',
    'FROM node:22-slim AS build',
    'RUN apt-get update \\',
    '  # a comment inside',
    '  && apt-get install -y curl',
    'RUN <<EOF',
    'FROM not-an-instruction',
    'EXPOSE 1',
    'EOF',
    'expose 3000',
  ].join('\n'))
  assert.deepEqual(steps.map((step) => step.instruction), ['FROM', 'RUN', 'RUN', 'EXPOSE'])
  assert.equal(steps[1].args, 'apt-get update  && apt-get install -y curl')
  assert.equal(steps[3].args, '3000')
})

test('only the final stage counts for ports, command and user', () => {
  const info = describeDockerfile([
    'FROM --platform=linux/amd64 node:22 AS build',
    'EXPOSE 9999',
    'CMD ["node", "build.js"]',
    'FROM build AS test',
    'FROM nginx:1.27-alpine',
    'COPY --from=build /app/dist /usr/share/nginx/html',
    'EXPOSE 80/tcp 53/udp',
    'ARG VERSION',
    'ARG MODE=prod',
    'USER nginx',
  ].join('\n'))
  assert.deepEqual(info.exposed, [80])
  assert.equal(info.cmd, null)
  assert.equal(info.user, 'nginx')
  assert.equal(info.finalImage, 'nginx:1.27-alpine')
  assert.deepEqual(info.baseImages, ['node:22', 'nginx:1.27-alpine'])
  assert.deepEqual(info.platforms, ['linux/amd64'])
  assert.deepEqual(info.args.map((arg) => [arg.name, arg.hasDefault]), [['VERSION', false], ['MODE', true]])
  assert.equal(info.copiesEverything, false)
})

test('COPY . . is detected', () => {
  assert.equal(describeDockerfile('FROM node:22\nCOPY . .\n').copiesEverything, true)
  assert.equal(describeDockerfile('FROM node:22\nCOPY --chown=node:node . /app\n').copiesEverything, true)
  assert.equal(describeDockerfile('FROM node:22\nCOPY package.json .\n').copiesEverything, false)
})

test('registries', () => {
  assert.equal(registryOf('node:22'), 'docker.io')
  assert.equal(registryOf('library/node'), 'docker.io')
  assert.equal(registryOf('ghcr.io/org/app:1'), 'ghcr.io')
  assert.equal(registryOf('registry.example.com:5000/app'), 'registry.example.com:5000')
  assert.equal(registryOf('localhost/app'), 'localhost')
})

test('container port resolution', () => {
  assert.deepEqual(resolveContainerPort(5000, [80]), { port: 5000, source: 'project' })
  assert.deepEqual(resolveContainerPort(null, ['3000/tcp']), { port: 3000, source: 'image' })
  assert.deepEqual(resolveContainerPort(null, [80, 443]), { port: 80, source: 'image-first', candidates: [80, 443] })
  assert.deepEqual(resolveContainerPort(null, ['$PORT']), { port: DEFAULT_CONTAINER_PORT, source: 'default' })
  assert.deepEqual(resolveContainerPort(null, []), { port: DEFAULT_CONTAINER_PORT, source: 'default' })
})

test('human sizes from docker ps --size', async () => {
  const { parseHumanSize } = await import('../utils/docker-service.mjs')
  assert.equal(parseHumanSize('14.4kB (virtual 232MB)'), 14400)
  assert.equal(parseHumanSize('512B'), 512)
  assert.equal(parseHumanSize('1.5GB'), 1500000000)
  assert.equal(parseHumanSize('2MiB'), 2097152)
  assert.equal(parseHumanSize('0B (virtual 1GB)'), 0)
  assert.equal(parseHumanSize('n/a'), null)
})

test('several build arguments on one line', () => {
  const info = describeDockerfile('FROM node:22\nARG A B=1 C\n')
  assert.deepEqual(info.args.map((arg) => [arg.name, arg.hasDefault]), [['A', false], ['B', true], ['C', false]])
})
