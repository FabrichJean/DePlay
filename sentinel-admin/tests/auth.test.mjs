import { test } from 'node:test'
import assert from 'node:assert/strict'
import { scryptSync, randomBytes, timingSafeEqual } from 'node:crypto'

// Même format que scripts/hash-password.mjs (génère) et server/utils/auth.ts (vérifie) : scrypt:<sel hex>:<hash hex>
function hash(password) {
  const salt = randomBytes(16)
  return `scrypt:${salt.toString('hex')}:${scryptSync(password, salt, 64).toString('hex')}`
}
function verify(password, stored) {
  const parts = String(stored || '').split(':')
  if (parts.length !== 3 || parts[0] !== 'scrypt' || !/^[0-9a-f]{32}$/.test(parts[1]) || !/^[0-9a-f]{128}$/.test(parts[2])) return false
  try {
    const salt = Buffer.from(parts[1], 'hex')
    const expected = Buffer.from(parts[2], 'hex')
    const actual = scryptSync(password, salt, expected.length)
    return actual.length === expected.length && timingSafeEqual(actual, expected)
  } catch { return false }
}

test('a password hashes and verifies round-trip, and a wrong password is rejected', () => {
  const stored = hash('correct horse battery staple')
  assert.ok(stored.startsWith('scrypt:'))
  assert.ok(verify('correct horse battery staple', stored))
  assert.ok(!verify('wrong password', stored))
})

test('a malformed stored value never verifies, and never throws', () => {
  assert.ok(!verify('anything', ''))
  assert.ok(!verify('anything', 'not-the-right-format'))
  assert.ok(!verify('anything', 'scrypt:not-hex:also-not-hex'))
})
