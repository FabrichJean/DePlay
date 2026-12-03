import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isPublicAddress, parseWebhookUrl, webhookBody, compose, EVENTS, isEventKey } from '../worker/notify.mjs'

test('private, local and reserved addresses are refused', () => {
  for (const address of ['127.0.0.1', '10.1.2.3', '172.16.0.5', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '255.255.255.255',
    '::1', '::', 'fe80::1', 'fc00::1', 'fd12:3456::1', '::ffff:127.0.0.1', '::ffff:8.8.8.8', '64:ff9b::7f00:1', '2001:db8::1', 'ff02::1', 'not-an-ip', '']) {
    assert.equal(isPublicAddress(address), false, `${address} must be refused`)
  }
})

test('public addresses are accepted', () => {
  for (const address of ['8.8.8.8', '1.1.1.1', '140.82.112.3', '2606:4700:4700::1111']) assert.equal(isPublicAddress(address), true, address)
})

test('webhook addresses: only plain https on 443 with a public-looking host name', () => {
  assert.ok(parseWebhookUrl('https://hooks.slack.com/services/T000/B000/XXXX'))
  assert.ok(parseWebhookUrl('https://discord.com/api/webhooks/1/abc'))
  assert.ok(parseWebhookUrl('https://example.com:443/hook'))
  for (const bad of ['http://example.com/x', 'ftp://example.com', 'https://user:pass@example.com/x', 'https://example.com:8443/x', 'https://127.0.0.1/x', 'https://[::1]/x', 'https://localhost/x',
    'https://intranet/x', 'https://printer.local/x', 'https://db.internal/x', 'javascript:alert(1)', '', 'not a url', `https://example.com/${'a'.repeat(600)}`]) {
    assert.throws(() => parseWebhookUrl(bad), Error, `${bad.slice(0, 40)} must be refused`)
  }
})

test('webhook bodies match the service', () => {
  // Lien absolu vers la console configurée de l'instance (DEPLAY_APP_URL)
  process.env.DEPLAY_APP_URL = 'https://console.example.org'
  const note = { kind: 'build.failed', level: 'danger', title: 'Deployment failed: shop', body: 'npm ERR!', link: '/projects/abc' }
  const slack = webhookBody('https://hooks.slack.com/services/x', note)
  assert.deepEqual(Object.keys(slack), ['text'])
  assert.match(slack.text, /\*Deployment failed: shop\*/)
  const discord = webhookBody('https://discord.com/api/webhooks/1/a', note)
  assert.equal(discord.username, 'Deplay')
  assert.match(discord.content, /\*\*Deployment failed: shop\*\*/)
  const generic = webhookBody('https://example.com/hook', note)
  assert.equal(generic.event, 'build.failed')
  assert.equal(generic.link, 'https://console.example.org/projects/abc')
  assert.ok(generic.text.includes('Deployment failed'))
})

test('every event produces a title, a level and no raw undefined', () => {
  for (const event of EVENTS) {
    const note = compose(event.key, { project: 'shop', projectId: 'p1', url: 'https://shop.fabrich.site', reason: 'boom', job: 'cleanup', schedule: '*/5 * * * *', downtime: '12 min' })
    assert.ok(note.title && note.level && note.body !== undefined)
    assert.ok(!`${note.title}${note.body}`.includes('undefined'))
    assert.ok(isEventKey(event.key))
  }
  assert.equal(isEventKey('nope'), false)
})
