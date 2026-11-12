import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { InventoryListRepository } from '../src/services/inventory-list.service.js'

process.env.JWT_SECRET ??= 'test-secret-at-least-32-bytes-long!!'
process.env.DATABASE_URL ??= 'postgresql://test:test@localhost:5432/test'

const { listInventoryItems, InventoryListValidationError } = await import('../src/services/inventory-list.service.js')
const categoryId = '10000000-0000-4000-8000-000000000001'
const campaignId = '20000000-0000-4000-8000-000000000001'

test('normalizes combined filters and computes pagination metadata', async () => {
  let received: Parameters<InventoryListRepository['listItems']>[0] | undefined
  const repository: InventoryListRepository = { listItems: async (filters) => {
    received = filters
    return { items: [], total: 21 }
  } }
  const result = await listInventoryItems({ categoria: categoryId.toUpperCase(), campanhaId: campaignId, page: '2', limit: '10' }, repository)
  assert.deepEqual(received, { categoryId, campaignId, page: 2, limit: 10 })
  assert.deepEqual(result, { items: [], page: 2, limit: 10, total: 21, totalPages: 3 })
})

test('rejects malformed filters before querying the repository', async () => {
  let queried = false
  const repository: InventoryListRepository = { listItems: async () => { queried = true; throw new Error('unexpected') } }
  for (const query of [{ categoria: 'bad' }, { campanhaId: 'bad' }, { page: '0' }, { limit: '101' }, { page: ['1', '2'] }]) {
    await assert.rejects(listInventoryItems(query, repository), InventoryListValidationError)
  }
  assert.equal(queried, false)
})
