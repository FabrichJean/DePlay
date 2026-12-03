import test from 'node:test'
import assert from 'node:assert/strict'
import { appUrl, docsUrl, hostOf, landingUrl, mailFrom, previewDomain, projectUrl, siteDomain } from '../utils/platform-urls.mjs'

test('neutral defaults when nothing is configured', () => {
  const env = {}
  assert.equal(siteDomain(env), 'localhost')
  assert.equal(appUrl(env), 'http://localhost:3000')
  assert.equal(landingUrl(env), '')
  assert.equal(previewDomain(env), 'localhost')
  assert.equal(docsUrl(env), 'http://localhost:3000/docs')
  assert.equal(mailFrom(env), 'Deplay <noreply@localhost>')
})

test('a self-hosted instance only sets its own domains', () => {
  const env = { SITE_DOMAIN: 'Apps.Example.org.', DEPLAY_APP_URL: 'https://console.example.org/', DEPLAY_LANDING_URL: 'https://example.org/' }
  assert.equal(siteDomain(env), 'apps.example.org')
  assert.equal(projectUrl('shop', env), 'https://shop.apps.example.org')
  assert.equal(appUrl(env), 'https://console.example.org')
  assert.equal(docsUrl(env), 'https://example.org/docs')
  assert.equal(previewDomain(env), 'apps.example.org')
  assert.equal(mailFrom(env), 'Deplay <noreply@console.example.org>')
})

test('explicit values win over derived ones', () => {
  const env = { SITE_DOMAIN: 'apps.example.org', SHELL_PREVIEW_DOMAIN: 'preview.example.net', DEPLAY_MAIL_FROM: 'Ops <ops@example.org>' }
  assert.equal(previewDomain(env), 'preview.example.net')
  assert.equal(mailFrom(env), 'Ops <ops@example.org>')
})

test('blank values count as unset', () => {
  assert.equal(siteDomain({ SITE_DOMAIN: '   ' }), 'localhost')
  assert.equal(appUrl({ DEPLAY_APP_URL: '' }), 'http://localhost:3000')
})

test('hostOf tolerates invalid URLs', () => {
  assert.equal(hostOf('https://a.example.org/x'), 'a.example.org')
  assert.equal(hostOf('not a url'), '')
})
