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
} = await import('../src/services/catalog.service.js')

const categoryId = '10000000-0000-4000-8000-000000000001'
const repository: CatalogRepository = {
  listCategories: async () => [],
  createCategory: async (name) => ({ id: categoryId, name }),
  createItem: async ({ name, unit, categoryId }) => ({ id: 'item-1', name, unit, categoryId, categoryName: 'Alimentos' }),
}

test('catalog creation trims values and links an item to its category', async () => {
  assert.deepEqual(await createCatalogCategory(' Alimentos ', repository), { id: categoryId, name: 'Alimentos' })
  assert.deepEqual(await createCatalogItem({ name: ' Arroz ', unit: ' kg ', categoryId }, repository), {
    id: 'item-1', name: 'Arroz', unit: 'kg', categoryId, categoryName: 'Alimentos',
  })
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
