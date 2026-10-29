import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sanitizeEvent, mergeEvent, isIgnored, RANK } from '../server/utils/events.mjs'

test('sanitizeEvent rejects malformed input and accepts a well-formed finding', () => {
  assert.equal(sanitizeEvent(null), null)
  assert.equal(sanitizeEvent({ severity: 'extreme', source: 'host', kind: 'x', fingerprint: 'f' }), null, 'unknown severity')
  assert.equal(sanitizeEvent({ severity: 'high', source: 'alien', kind: 'x', fingerprint: 'f' }), null, 'unknown source')
  assert.equal(sanitizeEvent({ severity: 'high', source: 'host', kind: 'Not Valid!', fingerprint: 'f' }), null, 'bad kind')
  assert.equal(sanitizeEvent({ severity: 'high', source: 'host', kind: 'x', fingerprint: '   ' }), null, 'blank fingerprint')
  const ok = sanitizeEvent({ severity: 'high', source: 'honeypot', kind: 'honeypot.ssh', fingerprint: 'honeypot.ssh:s1', title: 'x', detail: 'y', subject: '1.2.3.4', count: 3, data: { a: 1 } })
  assert.ok(ok)
  assert.equal(ok.count, 3)
  assert.deepEqual(JSON.parse(ok.data), { a: 1 })
})

test('mergeEvent: new event, repeat, severity escalation, reopen after resolved', () => {
  const now = new Date('2026-01-01T00:00:00Z')
  const event = sanitizeEvent({ severity: 'high', source: 'host', kind: 'x.y', fingerprint: 'f1', title: 't', detail: 'd', subject: 's', count: 1, at: now.toISOString() })

  const first = mergeEvent(null, event, now)
  assert.equal(first.created, true)
  assert.equal(first.fields.status, 'open')

  const existingOpen = { ...first.fields, id: '1' }
  const second = mergeEvent(existingOpen, { ...event, severity: 'critical', count: 2 }, now)
  assert.equal(second.created, false)
  assert.equal(second.fields.severity, 'critical', 'severity only escalates')
  assert.equal(second.fields.count, 3)

  const existingLowerIncoming = { ...existingOpen, severity: 'critical' }
  const third = mergeEvent(existingLowerIncoming, { ...event, severity: 'low', count: 1 }, now)
  assert.equal(third.fields.severity, 'critical', 'never downgrades')

  const resolvedOld = { ...existingOpen, status: 'resolved', lastSeenAt: new Date(now.getTime() - 3 * 3_600_000) }
  const reopened = mergeEvent(resolvedOld, event, now)
  assert.equal(reopened.reopened, true)
  assert.equal(reopened.fields.status, 'open')

  const resolvedRecent = { ...existingOpen, status: 'resolved', lastSeenAt: new Date(now.getTime() - 10 * 60_000) }
  const stillResolved = mergeEvent(resolvedRecent, event, now)
  assert.equal(stillResolved.reopened, false)
  assert.equal(stillResolved.fields.status, 'resolved', 'less than 2h: stays resolved')
})

test('isIgnored matches on kind, with or without a specific subject', () => {
  const rules = [{ kind: 'web.probe', subject: '' }, { kind: 'ssh.bruteforce', subject: '9.9.9.9' }]
  assert.ok(isIgnored(rules, { kind: 'web.probe', subject: 'anything' }), 'no subject = matches all')
  assert.ok(isIgnored(rules, { kind: 'ssh.bruteforce', subject: '9.9.9.9' }))
  assert.ok(!isIgnored(rules, { kind: 'ssh.bruteforce', subject: '1.1.1.1' }))
  assert.ok(!isIgnored(rules, { kind: 'unrelated', subject: 'x' }))
})

test('RANK orders severities as expected', () => {
  assert.ok(RANK.critical > RANK.high && RANK.high > RANK.medium && RANK.medium > RANK.low && RANK.low > RANK.info)
})
