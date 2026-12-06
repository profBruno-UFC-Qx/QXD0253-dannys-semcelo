import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { CatalogRepository } from '../src/services/catalog.service.js'

process.env.JWT_SECRET ??= 'test-secret-at-least-32-bytes-long!!'
process.env.DATABASE_URL ??= 'postgresql://test:test@localhost:5432/test'

const {
  CatalogConflictError,
  CatalogValidationError,
  createCatalogCategory,
  createCatalogItem,
  updateCatalogItem,
  deactivateCatalogItem,
  CatalogItemNotFoundError,
  CatalogItemConflictError,
} = await import('../src/services/catalog.service.js')

const categoryId = '10000000-0000-4000-8000-000000000001'
const repository: CatalogRepository = {
  listCategories: async () => [],
  createCategory: async (name) => ({ id: categoryId, name }),
  createItem: async ({ name, unit, categoryId }) => ({ id: 'item-1', name, unit, categoryId, categoryName: 'Alimentos' }),
  updateItem: async (id, input) => ({ id, name: String(input.name), unit: String(input.unit), categoryId: String(input.categoryId), categoryName: 'Alimentos' }),
  deactivateItem: async (id) => ({ id }),
}

test('catalog creation trims values and links an item to its category', async () => {
  assert.deepEqual(await createCatalogCategory(' Alimentos ', repository), { id: categoryId, name: 'Alimentos' })
  assert.deepEqual(await createCatalogItem({ name: ' Arroz ', unit: ' kg ', categoryId }, repository), {
    id: 'item-1', name: 'Arroz', unit: 'kg', categoryId, categoryName: 'Alimentos',
  })
})

test('catalog create and update validate and forward minimum stock quantities', async () => {
  let createdMinimum: string | null | undefined
  let updatedMinimum: string | null | undefined
  const recordingRepository: CatalogRepository = {
    ...repository,
    createItem: async (input) => { createdMinimum = input.minimumQuantity; return { id: 'item-1', ...input, categoryName: 'Alimentos' } },
    updateItem: async (id, input) => { updatedMinimum = input.minimumQuantity; return { id, name: String(input.name), unit: String(input.unit), categoryId: String(input.categoryId), categoryName: 'Alimentos' } },
  }
  await createCatalogItem({ name: 'Arroz', unit: 'kg', categoryId, minimumQuantity: '4.250' }, recordingRepository)
  await updateCatalogItem('30000000-0000-4000-8000-000000000001', { name: 'Arroz', unit: 'kg', categoryId, minimumQuantity: '2.5' }, recordingRepository)
  assert.equal(createdMinimum, '4.250')
  assert.equal(updatedMinimum, '2.5')
  await assert.rejects(createCatalogItem({ name: 'Arroz', unit: 'kg', categoryId, minimumQuantity: '-1' }, repository), CatalogValidationError)
})

test('catalog rejects missing names, units, and invalid category IDs before persistence', async () => {
  let wrote = false
  const guardedRepository: CatalogRepository = {
    ...repository,
    createCategory: async () => { wrote = true; throw new Error('Unexpected write') },
    createItem: async () => { wrote = true; throw new Error('Unexpected write') },
  }
  await assert.rejects(createCatalogCategory(' ', guardedRepository), CatalogValidationError)
  await assert.rejects(createCatalogItem({ name: 'Arroz', unit: '', categoryId }, guardedRepository), CatalogValidationError)
  await assert.rejects(createCatalogItem({ name: 'Arroz', unit: 'kg', categoryId: 'invalid' }, guardedRepository), CatalogValidationError)
  assert.equal(wrote, false)
})

test('catalog maps duplicate categories and removed category references to controlled errors', async () => {
  await assert.rejects(createCatalogCategory('Alimentos', {
    ...repository,
    createCategory: async () => { throw { code: 'P2002' } },
  }), CatalogConflictError)
  await assert.rejects(createCatalogItem({ name: 'Arroz', unit: 'kg', categoryId }, {
    ...repository,
    createItem: async () => { throw { code: 'P2003' } },
  }), CatalogValidationError)
})

test('updates item metadata and rejects invalid identifiers or fields before persistence', async () => {
  assert.deepEqual(await updateCatalogItem('30000000-0000-4000-8000-000000000001', {
    name: ' Arroz ', unit: ' kg ', categoryId,
  }, repository), { id: '30000000-0000-4000-8000-000000000001', name: 'Arroz', unit: 'kg', categoryId, categoryName: 'Alimentos' })
  await assert.rejects(updateCatalogItem('bad-id', { name: 'Arroz', unit: 'kg', categoryId }, repository), CatalogValidationError)
})

test('deactivates item and maps missing or unsafe operations', async () => {
  const id = '30000000-0000-4000-8000-000000000001'
  assert.deepEqual(await deactivateCatalogItem(id, repository), { id })
  await assert.rejects(deactivateCatalogItem(id, { ...repository, deactivateItem: async () => { throw new CatalogItemNotFoundError() } }), CatalogItemNotFoundError)
  await assert.rejects(updateCatalogItem(id, { name: 'Arroz', unit: 'un', categoryId }, {
    ...repository, updateItem: async () => { throw new CatalogItemConflictError() },
  }), CatalogItemConflictError)
})

test('rejects deactivation while stock remains or an active campaign uses the item', async () => {
  const id = '30000000-0000-4000-8000-000000000001'
  for (const [reason, code] of [
    ['CATALOG_STOCK_REMAINING', 'ESTOQUE_REMANESCENTE'],
    ['CATALOG_ACTIVE_CAMPAIGN', 'ITEM_EM_CAMPANHA_ATIVA'],
  ]) {
    await assert.rejects(deactivateCatalogItem(id, {
      ...repository,
      deactivateItem: async () => { throw new Error(reason) },
    }), (error: unknown) => error instanceof CatalogConflictError && error.code === code)
  }
})

test('catalog maps open schedule conflicts to an actionable business error', async () => {
  await assert.rejects(deactivateCatalogItem('30000000-0000-4000-8000-000000000001', {
    ...repository,
    deactivateItem: async () => { throw new Error('CATALOG_OPEN_SCHEDULE') },
  }), (error: unknown) => error instanceof CatalogConflictError && error.code === 'ITEM_EM_COLETA_ABERTA')
})
