import test from 'node:test'
import assert from 'node:assert/strict'
import { roleAtLeast, roleOn, isMemberRole } from '../utils/team-roles.mjs'

test('owner, member and stranger', () => {
  const project = { ownerId: 'u1' }
  assert.equal(roleOn(project, 'u1', null), 'owner')
  assert.equal(roleOn(project, 'u2', { role: 'developer' }), 'developer')
  assert.equal(roleOn(project, 'u3', null), null)
  assert.equal(roleOn(project, null, null), null)
})

test('a project without owner gives nobody access', () => {
  assert.equal(roleOn({ ownerId: null }, 'u1', null), null)
})

test('an unknown stored role gives no access', () => {
  assert.equal(roleOn({ ownerId: 'u1' }, 'u2', { role: 'admin' }), null)
  assert.equal(roleOn({ ownerId: 'u1' }, 'u2', { role: 'owner' }), null)
  assert.equal(isMemberRole('owner'), false)
})

test('role ordering', () => {
  assert.equal(roleAtLeast('viewer', 'viewer'), true)
  assert.equal(roleAtLeast('viewer', 'developer'), false)
  assert.equal(roleAtLeast('developer', 'viewer'), true)
  assert.equal(roleAtLeast('developer', 'owner'), false)
  assert.equal(roleAtLeast('owner', 'developer'), true)
  assert.equal(roleAtLeast(null, 'viewer'), false)
})
