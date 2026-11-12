import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { InventoryRepository } from '../src/services/inventory.service.js'
import { InventoryConflictError, InventoryNotFoundError, InventoryValidationError, registerMovement } from '../src/services/inventory.service.js'

const itemId = '10000000-0000-4000-8000-000000000001'
const userId = '20000000-0000-4000-8000-000000000001'
const base: InventoryRepository = {
  createMovement: async (input) => ({ ...input, id: 'movement-1', quantityAfter: '5.000' }),
}

test('validates movement input and requires a positive decimal quantity', async () => {
  await assert.rejects(registerMovement(itemId, userId, { tipo: 'AJUSTE', quantidade: '1' }, base), InventoryValidationError)
  await assert.rejects(registerMovement(itemId, userId, { tipo: 'ENTRADA', quantidade: '0' }, base), InventoryValidationError)
  await assert.rejects(registerMovement('invalid', userId, { tipo: 'ENTRADA', quantidade: '1' }, base), InventoryValidationError)
})

test('normalizes input and records the authenticated responsible user', async () => {
  let captured: Parameters<InventoryRepository['createMovement']>[0] | undefined
  const result = await registerMovement(itemId, userId, { tipo: 'ENTRADA', quantidade: '2.5', observacao: ' recebimento ' }, {
    createMovement: async (input) => { captured = input; return { ...input, id: 'movement-1', quantityAfter: '7.500' } },
  })
  assert.equal(captured?.quantity, '2.500')
  assert.equal(captured?.responsibleId, userId)
  assert.equal(captured?.note, 'recebimento')
  assert.equal(result.quantityAfter, '7.500')
})

test('maps missing item and insufficient stock to domain errors', async () => {
  await assert.rejects(registerMovement(itemId, userId, { tipo: 'ENTRADA', quantidade: '1' }, {
    createMovement: async () => { throw new InventoryNotFoundError() },
  }), InventoryNotFoundError)
  await assert.rejects(registerMovement(itemId, userId, { tipo: 'SAIDA', quantidade: '1' }, {
    createMovement: async () => { throw new InventoryConflictError() },
  }), InventoryConflictError)
})
