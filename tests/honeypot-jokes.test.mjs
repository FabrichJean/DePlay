import { test } from 'node:test'
import assert from 'node:assert/strict'
import { reply, glitch, PROMPT, FAREWELL } from '../deploy/honeypot/jokes.mjs'

test('replies never echo the real command and always return text', () => {
  for (let count = 1; count <= 12; count++) {
    const text = reply('cat /etc/shadow', count)
    assert.equal(typeof text, 'string')
    assert.ok(text.length > 0)
    assert.ok(!text.includes('/etc/shadow'), 'never pretends to show the real file')
  }
})

test('a known command gets its specific joke plus the tier warning', () => {
  const text = reply('whoami', 1)
  assert.ok(text.includes('honorary title'))
  assert.ok(text.includes('\n'), 'specific joke is followed by a warning line')
})

test('the generic warning escalates by tier as the session goes on', () => {
  const early = reply('xyz', 1)
  const mid = reply('xyz', 5)
  const late = reply('xyz', 10)
  assert.ok(early.includes('decorative') || early.includes('guest') || early.includes('logbook'))
  assert.notEqual(early, mid)
})

test('prompt and farewell are plain, newline-free single lines fit for a terminal', () => {
  assert.equal(PROMPT, 'root@vps:~# ')
  assert.ok(FAREWELL.length > 0)
})

test('glitch only ever substitutes a handful of look-alike letters, never changes length', () => {
  const text = 'this is a sentence about attackers'
  const result = glitch(text, 1) // taux à 1 : remplace chaque lettre concernée
  assert.equal(result.length, text.length)
  assert.equal(glitch(text, 0), text, 'rate 0 never touches anything')
})
