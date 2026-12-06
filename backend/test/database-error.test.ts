import assert from 'node:assert/strict'
import { test } from 'node:test'

test('nested Prisma and adapter serialization errors are retryable', async () => {
  const { isConcurrentDatabaseError } = await import('../src/utils/database-error.js')
  assert.equal(isConcurrentDatabaseError({ code: 'P2010', meta: { code: '40P01' } }), true)
  assert.equal(isConcurrentDatabaseError({ cause: { code: '40001' } }), true)
  assert.equal(isConcurrentDatabaseError({ code: 'P2002' }), false)
})
