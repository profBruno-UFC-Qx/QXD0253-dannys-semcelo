import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { CampaignItemRepository } from '../src/services/campaign-item.service.js'

process.env.JWT_SECRET ??= 'test-secret-at-least-32-bytes-long!!'
process.env.DATABASE_URL ??= 'postgresql://test:test@localhost:5432/test'

const { registerCampaignItem, CampaignItemValidationError } = await import('../src/services/campaign-item.service.js')
const { CampaignNotFoundError, CampaignConflictError } = await import('../src/errors/campaign.errors.js')
const campaignId = '10000000-0000-4000-8000-000000000001'
const categoryId = '20000000-0000-4000-8000-000000000001'
const adminId = '30000000-0000-4000-8000-000000000001'
const input = { campanhaId: campaignId, categoriaId: categoryId, nome: ' Arroz ', unidadeMedida: ' kg ', quantidadeMeta: '10.500' }

test('normalizes and forwards a campaign item with its authenticated administrator', async () => {
  let received: Parameters<CampaignItemRepository['createLinkedItem']>[0] | undefined
  const repository: CampaignItemRepository = { createLinkedItem: async (value) => {
    received = value
    return { itemId: 'item-id', campaignItemId: 'link-id', campaignVersion: 2,
      campaignId: value.campaignId, categoryId: value.categoryId, name: value.name,
      unit: value.unit, targetQuantity: value.targetQuantity }
  } }
  const result = await registerCampaignItem(input, adminId, 1, repository)
  assert.deepEqual(result, { itemId: 'item-id', campaignItemId: 'link-id', campaignVersion: 2,
    campaignId, categoryId, name: 'Arroz', unit: 'kg', targetQuantity: '10.500' })
  assert.equal(received?.name, 'Arroz')
  assert.equal(received?.unit, 'kg')
  assert.equal(received?.administratorId, adminId)
  assert.equal(received?.targetQuantity, '10.500')
})

test('rejects invalid campaign, category and target before a database write', async () => {
  let wrote = false
  const repository: CampaignItemRepository = { createLinkedItem: async () => { wrote = true; throw new Error('unexpected write') } }
  for (const invalid of [
    { ...input, campanhaId: 'invalid' },
    { ...input, categoriaId: 'invalid' },
    { ...input, quantidadeMeta: '0' },
    { ...input, quantidadeMeta: '1.0001' },
  ]) await assert.rejects(registerCampaignItem(invalid, adminId, 1, repository), CampaignItemValidationError)
  assert.equal(wrote, false)
})

test('maps missing campaign, closed campaign and concurrent edits to controlled errors', async () => {
  for (const [reason, expected] of [
    ['CAMPAIGN_NOT_FOUND', CampaignNotFoundError],
    ['CAMPAIGN_CLOSED', CampaignConflictError],
    ['CAMPAIGN_VERSION_CONFLICT', CampaignConflictError],
    ['CATEGORY_NOT_FOUND', CampaignItemValidationError],
  ] as const) {
    await assert.rejects(registerCampaignItem(input, adminId, 1, {
      createLinkedItem: async () => { throw new Error(reason) },
    }), expected)
  }
})
