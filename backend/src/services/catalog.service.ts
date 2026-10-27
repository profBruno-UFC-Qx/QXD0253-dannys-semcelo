import {
  createCategory as persistCategory,
  createItem as persistItem,
  listCategories as findCategories,
  type CatalogCategory,
  type CatalogItem,
} from '../repositories/catalog.repository.js'

export class CatalogValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'CatalogValidationError'
  }
}

export class CatalogConflictError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'CatalogConflictError'
  }
}

export type CatalogRepository = {
  listCategories: typeof findCategories
  createCategory: typeof persistCategory
  createItem: typeof persistItem
}

const defaultRepository: CatalogRepository = {
  listCategories: findCategories,
  createCategory: persistCategory,
  createItem: persistItem,
}

function normalizedText(value: unknown, label: string, maxLength: number): string {
  if (typeof value !== 'string') throw new CatalogValidationError(`Informe ${label}.`)
  const normalized = value.trim()
  if (normalized.length === 0 || normalized.length > maxLength) {
    throw new CatalogValidationError(`Informe ${label} com até ${maxLength} caracteres.`)
  }
  return normalized
}

function databaseCode(error: unknown): string | undefined {
  return typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : undefined
}

export async function listCatalogCategories(repository: CatalogRepository = defaultRepository): Promise<CatalogCategory[]> {
  return repository.listCategories()
}

export async function createCatalogCategory(name: unknown, repository: CatalogRepository = defaultRepository): Promise<CatalogCategory> {
  const normalized = normalizedText(name, 'um nome de categoria', 100)
  try {
    return await repository.createCategory(normalized)
  } catch (error) {
    if (databaseCode(error) === 'P2002') throw new CatalogConflictError('Já existe uma categoria com este nome.')
    throw error
  }
}

export async function createCatalogItem(
  input: { name: unknown; unit: unknown; categoryId: unknown },
  repository: CatalogRepository = defaultRepository,
): Promise<CatalogItem> {
  const name = normalizedText(input.name, 'um nome de item', 150)
  const unit = normalizedText(input.unit, 'uma unidade de medida', 40)
  if (typeof input.categoryId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.categoryId)) {
    throw new CatalogValidationError('Selecione uma categoria válida.')
  }
  try {
    return await repository.createItem({ name, unit, categoryId: input.categoryId.toLowerCase() })
  } catch (error) {
    if (['P2003', 'P2025'].includes(databaseCode(error) ?? '')) {
      throw new CatalogValidationError('A categoria selecionada não existe mais.')
    }
    throw error
  }
}
