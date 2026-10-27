import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getBusinessDate } from '../src/utils/business-date.js'

test('business date follows the Fortaleza civil date around UTC midnight', () => {
  assert.equal(getBusinessDate(new Date('2026-10-27T02:59:59.999Z')).toISOString(), '2026-10-26T00:00:00.000Z')
  assert.equal(getBusinessDate(new Date('2026-10-27T03:00:00.000Z')).toISOString(), '2026-10-27T00:00:00.000Z')
})
