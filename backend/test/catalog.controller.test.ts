import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Request, Response } from 'express'
import type { CatalogOperations } from '../src/controllers/catalog.controller.js'

process.env.JWT_SECRET ??= 'test-secret-at-least-32-bytes-long!!'
process.env.DATABASE_URL ??= 'postgresql://test:test@localhost:5432/test'

const {
  createAdminCategoriesListHandler,
  createAdminCategoryCreateHandler,
  createAdminItemCreateHandler,
  createAdminItemUpdateHandler,
  createAdminItemDeleteHandler,
} = await import('../src/controllers/catalog.controller.js')

const categoryId = '10000000-0000-4000-8000-000000000001'
const itemId = '20000000-0000-4000-8000-000000000001'
const operations: CatalogOperations = {
  listCategories: async () => [{ id: categoryId, name: 'Alimentos' }],
  createCategory: async (name) => ({ id: categoryId, name: String(name).trim() }),
  createItem: async (input) => ({
    id: 'item-1', name: String(input.name), unit: String(input.unit),
    categoryId: String(input.categoryId), categoryName: 'Alimentos',
  }),
  updateItem: async (id, input) => ({ id: String(id), name: String(input.name), unit: String(input.unit), categoryId: String(input.categoryId), categoryName: 'Alimentos' }),
  deactivateItem: async (id) => ({ id: String(id) }),
}

async function call(handler: ReturnType<typeof createAdminCategoriesListHandler>, body?: unknown, id = itemId) {
  const result: { status?: number; body?: unknown } = {}
  const response = {
    status(status: number) { result.status = status; return this },
    json(value: unknown) { result.body = value; return this },
    end() { return this },
  }
  await handler({ body, params: { id } } as unknown as Request, response as unknown as Response, () => undefined)
  return result
}

test('admin catalog handlers return created categories and items', async () => {
  assert.deepEqual(await call(createAdminCategoriesListHandler(operations)), {
    status: 200, body: { categorias: [{ id: categoryId, nome: 'Alimentos' }] },
  })
  assert.deepEqual(await call(createAdminCategoryCreateHandler(operations), { nome: 'Alimentos' }), {
    status: 201, body: { categoria: { id: categoryId, nome: 'Alimentos' } },
  })
  assert.deepEqual(await call(createAdminItemCreateHandler(operations), {
    nome: 'Arroz', unidadeMedida: 'kg', categoriaId: categoryId, quantidadeMinima: '10.000',
  }), {
    status: 201,
    body: { item: { id: 'item-1', nome: 'Arroz', unidadeMedida: 'kg', categoriaId: categoryId, categoriaNome: 'Alimentos', quantidadeMinima: null } },
  })
})

test('admin catalog handlers update and deactivate a selected item', async () => {
  let updateInput: Record<string, unknown> | undefined
  const recordingOperations = { ...operations, updateItem: async (id: unknown, input: Record<string, unknown>) => {
    updateInput = input
    return operations.updateItem(id, input as Parameters<CatalogOperations['updateItem']>[1])
  } }
  assert.deepEqual(await call(createAdminItemUpdateHandler(recordingOperations), { nome: 'Arroz', unidadeMedida: 'kg', categoriaId: categoryId, quantidadeMinima: '12.5' }), {
    status: 200,
    body: { item: { id: itemId, nome: 'Arroz', unidadeMedida: 'kg', categoriaId: categoryId, categoriaNome: 'Alimentos', quantidadeMinima: null } },
  })
  assert.equal(updateInput?.minimumQuantity, '12.5')
  assert.deepEqual(await call(createAdminItemDeleteHandler(operations)), { status: 204 })
})

test('item update returns the persisted minimum when the optional field is omitted', async () => {
  const persistedMinimumOperations: CatalogOperations = {
    ...operations,
    updateItem: async (id, input) => ({
      id: String(id),
      name: String(input.name),
      unit: String(input.unit),
      categoryId: String(input.categoryId),
      categoryName: 'Alimentos',
      minimumQuantity: '8.500',
    }),
  }
  assert.deepEqual(await call(createAdminItemUpdateHandler(persistedMinimumOperations), {
    nome: 'Arroz', unidadeMedida: 'kg', categoriaId: categoryId,
  }), {
    status: 200,
    body: { item: { id: itemId, nome: 'Arroz', unidadeMedida: 'kg', categoriaId: categoryId, categoriaNome: 'Alimentos', quantidadeMinima: '8.500' } },
  })
})

test('catalog handlers reject unknown fields and malformed bodies before writing', async () => {
  let writes = 0
  const guarded: CatalogOperations = {
    ...operations,
    createCategory: async () => { writes += 1; throw new Error('Unexpected write') },
    createItem: async () => { writes += 1; throw new Error('Unexpected write') },
  }
  assert.equal((await call(createAdminCategoryCreateHandler(guarded), { nome: 'Alimentos', id: 'forged' })).status, 400)
  assert.equal((await call(createAdminItemCreateHandler(guarded), null)).status, 400)
  assert.equal(writes, 0)
})
