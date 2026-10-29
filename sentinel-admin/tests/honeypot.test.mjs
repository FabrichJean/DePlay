import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseHoneypotLine, parseHoneypotLines } from '../server/utils/honeypot.mjs'

test('parses each event type from honeypot.mjs into a typed action', () => {
  const connect = parseHoneypotLine(JSON.stringify({ event: 'connect', ip: '1.2.3.4', sessionId: 's1', port: 1, client: 'SSH-2.0-Go' }))
  assert.deepEqual(connect.type, 'start')
  assert.equal(connect.ip, '1.2.3.4')
  assert.equal(connect.clientBanner, 'SSH-2.0-Go')

  const auth = parseHoneypotLine(JSON.stringify({ event: 'auth', ip: '1.2.3.4', sessionId: 's1', user: 'root', password: 'x', tries: 2 }))
  assert.equal(auth.type, 'auth')
  assert.equal(auth.tries, 2)

  const command = parseHoneypotLine(JSON.stringify({ event: 'command', ip: '1.2.3.4', sessionId: 's1', user: 'root', index: 3, command: 'ls', response: 'nope' }))
  assert.equal(command.type, 'command')
  assert.equal(command.kind, 'command')
  assert.equal(command.index, 3)

  const exec = parseHoneypotLine(JSON.stringify({ event: 'exec', ip: '1.2.3.4', sessionId: 's1', command: 'id', response: 'nope' }))
  assert.equal(exec.type, 'command')
  assert.equal(exec.kind, 'exec')
  assert.equal(exec.index, 1, 'exec has no index of its own: treated as command 1')

  const end = parseHoneypotLine(JSON.stringify({ event: 'disconnect', ip: '1.2.3.4', sessionId: 's1', commands: 2 }))
  assert.equal(end.type, 'end')
})

test('rejects unreadable or incomplete lines instead of crashing', () => {
  assert.equal(parseHoneypotLine('not json'), null)
  assert.equal(parseHoneypotLine('{}'), null, 'no sessionId')
  assert.equal(parseHoneypotLine(JSON.stringify({ event: 'connect', sessionId: 's1' })), null, 'connect without ip')
  assert.equal(parseHoneypotLine(JSON.stringify({ event: 'unknown-event', sessionId: 's1', ip: '1.1.1.1' })), null)
  assert.deepEqual(parseHoneypotLines(['not json', '', JSON.stringify({ event: 'disconnect', sessionId: 's1', ip: '1.1.1.1' })]).length, 1)
})
