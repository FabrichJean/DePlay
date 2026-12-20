import assert from 'node:assert/strict'
import { test } from 'node:test'
import { startupOutput } from '../worker/startup-output.mjs'

const stack = Array.from({ length: 12 }, (_, i) => `    at step${i} (node:internal/modules/cjs/loader:${i}:1)`)

test('keeps the Node error message that precedes a long stack trace', () => {
  const { lines, summary } = startupOutput(['/work/a.js:7', "  throw new Error('AUTH_SECRET required')", '  ^', '', 'Error: AUTH_SECRET required', ...stack, '', 'Node.js v22.23.3'].join('\n'))
  assert.equal(summary, 'Error: AUTH_SECRET required')
  assert.ok(lines.includes('Error: AUTH_SECRET required'))
})

test('reads Python exceptions and Node error codes', () => {
  assert.equal(startupOutput("Traceback (most recent call last):\n  File \"a.py\"\nKeyError: 'DB_HOST'").summary, "KeyError: 'DB_HOST'")
  assert.equal(startupOutput("Error [ERR_MODULE_NOT_FOUND]: Cannot find package 'x'\n  code: 'ERR_MODULE_NOT_FOUND'\n}").summary, "Error [ERR_MODULE_NOT_FOUND]: Cannot find package 'x'")
})

test('falls back to the last lines, and handles an empty output', () => {
  assert.equal(startupOutput('a\nb\nc\nd\ne\n').summary, 'b | c | d | e')
  assert.deepEqual(startupOutput('\n'), { lines: [], summary: '' })
})
