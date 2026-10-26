import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseCron, nextRun, nextRuns, minGapMinutes, describeCron } from '../worker/cron.mjs'

const at = (text) => new Date(text)

test('every minute', () => {
  assert.equal(nextRun('* * * * *', at('2026-10-26T10:00:30Z')).toISOString(), '2026-10-26T10:01:00.000Z')
  assert.equal(nextRun('* * * * *', at('2026-10-26T10:00:00Z')).toISOString(), '2026-10-26T10:01:00.000Z')
})

test('steps, lists and ranges', () => {
  assert.equal(nextRun('*/15 * * * *', at('2026-10-26T10:07:00Z')).toISOString(), '2026-10-26T10:15:00.000Z')
  assert.equal(nextRun('5,35 * * * *', at('2026-10-26T10:36:00Z')).toISOString(), '2026-10-26T11:05:00.000Z')
  assert.equal(nextRun('0 9-17 * * *', at('2026-10-26T18:00:00Z')).toISOString(), '2026-10-27T09:00:00.000Z')
  assert.equal(nextRun('10-40/10 * * * *', at('2026-10-26T10:11:00Z')).toISOString(), '2026-10-26T10:20:00.000Z')
  assert.equal(nextRun('5/20 * * * *', at('2026-10-26T10:06:00Z')).toISOString(), '2026-10-26T10:25:00.000Z')
})

test('daily, weekly, monthly', () => {
  assert.equal(nextRun('30 3 * * *', at('2026-10-26T04:00:00Z')).toISOString(), '2026-10-27T03:30:00.000Z')
  // 2026-10-26 est un lundi ; 0 = dimanche
  assert.equal(nextRun('0 0 * * 0', at('2026-10-26T04:00:00Z')).toISOString(), '2026-11-01T00:00:00.000Z')
  assert.equal(nextRun('0 0 * * 7', at('2026-10-26T04:00:00Z')).toISOString(), '2026-11-01T00:00:00.000Z')
  assert.equal(nextRun('0 12 1 * *', at('2026-10-26T04:00:00Z')).toISOString(), '2026-11-01T12:00:00.000Z')
  assert.equal(nextRun('0 0 1 jan *', at('2026-10-26T04:00:00Z')).toISOString(), '2027-01-01T00:00:00.000Z')
  assert.equal(nextRun('0 8 * * mon-fri', at('2026-10-30T09:00:00Z')).toISOString(), '2026-11-02T08:00:00.000Z')
})

test('day of month and day of week are ORed when both are restricted', () => {
  // le 1er du mois OU un lundi
  assert.equal(nextRun('0 0 1 * 1', at('2026-10-26T04:00:00Z')).toISOString(), '2026-11-01T00:00:00.000Z')
  assert.equal(nextRun('0 0 1 * 1', at('2026-10-20T04:00:00Z')).toISOString(), '2026-10-26T00:00:00.000Z')
})

test('aliases', () => {
  assert.equal(nextRun('@hourly', at('2026-10-26T10:10:00Z')).toISOString(), '2026-10-26T11:00:00.000Z')
  assert.equal(nextRun('@daily', at('2026-10-26T10:10:00Z')).toISOString(), '2026-10-27T00:00:00.000Z')
})

test('leap day is found', () => {
  assert.equal(nextRun('0 0 29 2 *', at('2026-10-26T00:00:00Z')).toISOString(), '2028-02-29T00:00:00.000Z')
})

test('impossible dates give null', () => {
  assert.equal(nextRun('0 0 31 2 *', at('2026-10-26T00:00:00Z')), null)
})

test('invalid expressions are refused with a readable message', () => {
  for (const bad of ['', '* * * *', '* * * * * *', '60 * * * *', '* 24 * * *', '* * 0 * *', '* * * 13 *', '*/0 * * * *', 'a * * * *', '5-1 * * * *', '1,,2 * * * *', '*/5/2 * * * *', '@sometimes']) {
    assert.throws(() => parseCron(bad), Error, `should refuse "${bad}"`)
  }
  assert.throws(() => parseCron('x'.repeat(200)), /too long/)
})

test('minimum gap', () => {
  assert.equal(minGapMinutes('* * * * *'), 1)
  assert.equal(minGapMinutes('*/5 * * * *'), 5)
  assert.equal(minGapMinutes('0 * * * *'), 60)
  assert.equal(minGapMinutes('0,2 * * * *'), 2)
  assert.ok(minGapMinutes('0 0 1 1 *') >= 525_600)
  assert.equal(minGapMinutes('0 0 31 2 *'), Infinity)
})

test('nextRuns returns increasing dates', () => {
  const runs = nextRuns('*/20 * * * *', 4, at('2026-10-26T10:00:00Z'))
  assert.deepEqual(runs.map((date) => date.toISOString().slice(11, 16)), ['10:20', '10:40', '11:00', '11:20'])
})

test('description', () => {
  assert.equal(describeCron('*/5 * * * *'), 'Every 5 minutes')
  assert.equal(describeCron('30 3 * * *'), 'Every day at 03:30 UTC')
  assert.equal(describeCron('@daily'), 'Every day at 00:00 UTC')
  assert.equal(describeCron('0 0 * * 1'), 'Every Monday at 00:00 UTC')
  assert.equal(describeCron('bad'), '')
})
