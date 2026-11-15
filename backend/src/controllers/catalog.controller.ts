import type { RequestHandler } from 'express'
import {
  CatalogConflictError,
  CatalogValidationError,
  CatalogItemConflictError,
  CatalogItemNotFoundError,
  createCatalogCategory,
  createCatalogItem,
  updateCatalogItem,
  deactivateCatalogItem,
  listCatalogCategories,
} from '../services/catalog.service.js'

export type CatalogOperations = {
  listCategories: typeof listCatalogCategories
  createCategory: typeof createCatalogCategory
  createItem: typeof createCatalogItem
  updateItem: typeof updateCatalogItem
  deactivateItem: typeof deactivateCatalogItem
}

const defaultOperations: CatalogOperations = {
  listCategories: listCatalogCategories,
  createCategory: createCatalogCategory,
  createItem: createCatalogItem,
  updateItem: updateCatalogItem,
  deactivateItem: deactivateCatalogItem,
}

function hasOnlyFields(value: unknown, fields: string[]): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    && Object.keys(value).every((field) => fields.includes(field))
}

function handle(operation: (request: Parameters<RequestHandler>[0], response: Parameters<RequestHandler>[1]) => Promise<void>): RequestHandler {
  return async (request, response) => {
    try {
      await operation(request, response)
    } catch (error) {
      if (error instanceof CatalogValidationError) {
        response.status(400).json({ erro: error.message })
      } else if (error instanceof CatalogConflictError) {
        response.status(409).json({ erro: error.message, codigo: error.code })
      } else if (error instanceof CatalogItemNotFoundError) {
        response.status(404).json({ erro: 'Item não encontrado.' })
      } else if (error instanceof CatalogItemConflictError) {
        response.status(409).json({ erro: 'A unidade não pode ser alterada após o uso do item.', codigo: 'UNIDADE_EM_USO' })
      } else if (typeof error === 'object' && error !== null && 'code' in error
        && ['P2034', '40P01'].includes(String(error.code))) {
        response.status(409).json({ erro: 'Conflito de atualização. Recarregue e tente novamente.', codigo: 'EDICAO_CONCORRENTE' })
      } else {
        response.status(500).json({ erro: 'Não foi possível atualizar o catálogo.' })
      }
    }
  }
}

export function createAdminItemUpdateHandler(operations = defaultOperations): RequestHandler {
  return handle(async (request, response) => {
    if (!hasOnlyFields(request.body, ['nome', 'unidadeMedida', 'categoriaId', 'quantidadeMinima'])) {
      response.status(400).json({ erro: 'Informe somente nome, unidade de medida, categoria e quantidade mínima do item.' }); return
    }
    const item = await operations.updateItem(request.params.id, {
      name: request.body.nome, unit: request.body.unidadeMedida, categoryId: request.body.categoriaId,
      minimumQuantity: request.body.quantidadeMinima,
    })
    response.status(200).json({ item: { id: item.id, nome: item.name, unidadeMedida: item.unit, categoriaId: item.categoryId, categoriaNome: item.categoryName, quantidadeMinima: item.minimumQuantity ?? null } })
  })
}

export function createAdminItemDeleteHandler(operations = defaultOperations): RequestHandler {
  return handle(async (request, response) => {
    await operations.deactivateItem(request.params.id)
    response.status(204).end()
  })
}

export function createAdminCategoriesListHandler(operations = defaultOperations): RequestHandler {
  return handle(async (_request, response) => {
    const categories = await operations.listCategories()
    response.status(200).json({ categorias: categories.map(({ id, name }) => ({ id, nome: name })) })
  })
}

export function createAdminCategoryCreateHandler(operations = defaultOperations): RequestHandler {
  return handle(async (request, response) => {
    if (!hasOnlyFields(request.body, ['nome'])) {
      response.status(400).json({ erro: 'Informe somente o nome da categoria.' })
      return
    }
    const category = await operations.createCategory(request.body.nome)
    response.status(201).json({ categoria: { id: category.id, nome: category.name } })
  })
}

export function createAdminItemCreateHandler(operations = defaultOperations): RequestHandler {
  return handle(async (request, response) => {
    if (!hasOnlyFields(request.body, ['nome', 'unidadeMedida', 'categoriaId', 'quantidadeMinima'])) {
      response.status(400).json({ erro: 'Informe nome, unidade de medida e categoria do item.' })
      return
    }
    const item = await operations.createItem({
      name: request.body.nome,
      unit: request.body.unidadeMedida,
      categoryId: request.body.categoriaId,
      minimumQuantity: request.body.quantidadeMinima,
    })
    response.status(201).json({ item: {
      id: item.id,
      nome: item.name,
      unidadeMedida: item.unit,
      categoriaId: item.categoryId,
      categoriaNome: item.categoryName,
      quantidadeMinima: item.minimumQuantity ?? null,
    } })
  })
}
