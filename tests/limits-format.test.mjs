import { test } from 'node:test'
import assert from 'node:assert/strict'
import { UNLIMITED, isUnlimited, formatLimit } from '../utils/limits-format.mjs'

test('isUnlimited is true only at or above the sentinel', () => {
  assert.equal(isUnlimited(UNLIMITED), true)
  assert.equal(isUnlimited(UNLIMITED - 1), false)
  assert.equal(isUnlimited(5), false)
  assert.equal(isUnlimited(0), false)
})

test('formatLimit shows the number, or the infinity symbol for an admin account', () => {
  assert.equal(formatLimit(5), '5')
  assert.equal(formatLimit(0), '0')
  assert.equal(formatLimit(UNLIMITED), '∞')
})
