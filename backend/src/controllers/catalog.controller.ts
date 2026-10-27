import type { RequestHandler } from 'express'
import {
  CatalogConflictError,
  CatalogValidationError,
  createCatalogCategory,
  createCatalogItem,
  listCatalogCategories,
} from '../services/catalog.service.js'

export type CatalogOperations = {
  listCategories: typeof listCatalogCategories
  createCategory: typeof createCatalogCategory
  createItem: typeof createCatalogItem
}

const defaultOperations: CatalogOperations = {
  listCategories: listCatalogCategories,
  createCategory: createCatalogCategory,
  createItem: createCatalogItem,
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
        response.status(409).json({ erro: error.message, codigo: 'CATEGORIA_DUPLICADA' })
      } else {
        response.status(500).json({ erro: 'Não foi possível atualizar o catálogo.' })
      }
    }
  }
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
    if (!hasOnlyFields(request.body, ['nome', 'unidadeMedida', 'categoriaId'])) {
      response.status(400).json({ erro: 'Informe nome, unidade de medida e categoria do item.' })
      return
    }
    const item = await operations.createItem({
      name: request.body.nome,
      unit: request.body.unidadeMedida,
      categoryId: request.body.categoriaId,
    })
    response.status(201).json({ item: {
      id: item.id,
      nome: item.name,
      unidadeMedida: item.unit,
      categoriaId: item.categoryId,
      categoriaNome: item.categoryName,
    } })
  })
}
