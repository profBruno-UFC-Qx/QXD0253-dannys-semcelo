import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getBusinessDate, isCollectionPeriodPast } from '../src/utils/business-date.js'

test('business date follows the Fortaleza civil date around UTC midnight', () => {
  assert.equal(getBusinessDate(new Date('2026-10-27T02:59:59.999Z')).toISOString(), '2026-10-26T00:00:00.000Z')
  assert.equal(getBusinessDate(new Date('2026-10-27T03:00:00.000Z')).toISOString(), '2026-10-27T00:00:00.000Z')
})

test('detects past collection dates and elapsed shifts in Fortaleza timezone', () => {
  // 11:59 Fortaleza (14:59 UTC): both shifts today are still open
  const beforeNoon = new Date('2026-12-06T14:59:00.000Z')
  assert.equal(isCollectionPeriodPast('2026-12-05', 'TARDE', beforeNoon), true)
  assert.equal(isCollectionPeriodPast('2026-12-06', 'MANHA', beforeNoon), false)
  assert.equal(isCollectionPeriodPast('2026-12-06', 'TARDE', beforeNoon), false)

  // 12:00 Fortaleza (15:00 UTC): MANHA today has elapsed, TARDE still open
  const atNoon = new Date('2026-12-06T15:00:00.000Z')
  assert.equal(isCollectionPeriodPast('2026-12-06', 'MANHA', atNoon), true)
  assert.equal(isCollectionPeriodPast('2026-12-06', 'TARDE', atNoon), false)

  // 17:00 Fortaleza (20:00 UTC): both shifts today have elapsed, tomorrow still open
  const atFivePm = new Date('2026-12-06T20:00:00.000Z')
  assert.equal(isCollectionPeriodPast('2026-12-06', 'MANHA', atFivePm), true)
  assert.equal(isCollectionPeriodPast('2026-12-06', 'TARDE', atFivePm), true)
  assert.equal(isCollectionPeriodPast('2026-12-06', undefined, atFivePm), true)
  assert.equal(isCollectionPeriodPast('2026-12-07', 'MANHA', atFivePm), false)
})
