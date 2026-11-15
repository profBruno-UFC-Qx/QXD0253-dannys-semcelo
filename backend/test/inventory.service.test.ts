import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { InventoryRepository } from '../src/services/inventory.service.js'
import { InventoryCapacityError, InventoryConflictError, InventoryNotFoundError, InventoryValidationError, registerMovement } from '../src/services/inventory.service.js'
import { Prisma } from '../src/generated/prisma-client/client.ts'
import { exceedsInventoryCapacity } from '../src/repositories/inventory.repository.js'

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

test('rejects impossible dates and accepts valid ISO dates and timestamps', async () => {
  for (const date of ['2026-02-30', '2026-13-01', '2026-11-12T25:00:00Z', '11/12/2026']) {
    await assert.rejects(registerMovement(itemId, userId, { tipo: 'ENTRADA', quantidade: '1', ocorridaEm: date }, base), InventoryValidationError)
  }
  const dateOnly = await registerMovement(itemId, userId, { tipo: 'ENTRADA', quantidade: '1', ocorridaEm: '2024-02-29' }, base)
  assert.equal(dateOnly.occurredAt.toISOString(), '2024-02-29T00:00:00.000Z')
  const withOffset = await registerMovement(itemId, userId, { tipo: 'ENTRADA', quantidade: '1', ocorridaEm: '2026-11-12T10:30:00-03:00' }, base)
  assert.equal(withOffset.occurredAt.toISOString(), '2026-11-12T13:30:00.000Z')
})

test('allows the maximum stock balance and rejects an entry above it', () => {
  assert.equal(exceedsInventoryCapacity(new Prisma.Decimal('999999999.998'), new Prisma.Decimal('0.001')), false)
  assert.equal(exceedsInventoryCapacity(new Prisma.Decimal('999999999.999'), new Prisma.Decimal('0.001')), true)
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
  await assert.rejects(registerMovement(itemId, userId, { tipo: 'ENTRADA', quantidade: '1' }, {
    createMovement: async () => { throw new Error('INVENTORY_CAPACITY_EXCEEDED') },
  }), InventoryCapacityError)
})
