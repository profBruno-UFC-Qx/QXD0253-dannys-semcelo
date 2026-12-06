import {
  createCategory as persistCategory,
  createItem as persistItem,
  listCategories as findCategories,
  type CatalogCategory,
  type CatalogItem,
  updateItem as persistItemUpdate,
  deactivateItem as persistItemDeactivation,
} from '../repositories/catalog.repository.js'

export class CatalogValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'CatalogValidationError'
  }
}

export class CatalogConflictError extends Error {
  constructor(message: string, readonly code = 'CATEGORIA_DUPLICADA') {
    super(message)
    this.name = 'CatalogConflictError'
  }
}
export class CatalogItemNotFoundError extends Error {}
export class CatalogItemConflictError extends Error {}

export type CatalogRepository = {
  listCategories: typeof findCategories
  createCategory: typeof persistCategory
  createItem: typeof persistItem
  updateItem: typeof persistItemUpdate
  deactivateItem: typeof persistItemDeactivation
}

const defaultRepository: CatalogRepository = {
  listCategories: findCategories,
  createCategory: persistCategory,
  createItem: persistItem,
  updateItem: persistItemUpdate,
  deactivateItem: persistItemDeactivation,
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
  input: { name: unknown; unit: unknown; categoryId: unknown; minimumQuantity?: unknown },
  repository: CatalogRepository = defaultRepository,
): Promise<CatalogItem> {
  const name = normalizedText(input.name, 'um nome de item', 150)
  const unit = normalizedText(input.unit, 'uma unidade de medida', 40)
  const minimumQuantity = decimalQuantity(input.minimumQuantity)
  if (typeof input.categoryId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.categoryId)) {
    throw new CatalogValidationError('Selecione uma categoria válida.')
  }
  try {
    return await repository.createItem({ name, unit, categoryId: input.categoryId.toLowerCase(), minimumQuantity })
  } catch (error) {
    if (['P2003', 'P2025'].includes(databaseCode(error) ?? '')) {
      throw new CatalogValidationError('A categoria selecionada não existe mais.')
    }
    throw error
  }
}

function decimalQuantity(value: unknown): string | null {
  if (value === undefined || value === null || value === '') return null
  const raw = typeof value === 'number' ? String(value) : value
  if (typeof raw !== 'string' || !/^(?:0|[1-9]\d{0,8})(?:\.\d{1,3})?$/.test(raw)) {
    throw new CatalogValidationError('Quantidade mínima inválida; use um valor não negativo com até três casas decimais.')
  }
  return raw
}

export async function updateCatalogItem(
  id: unknown,
  input: { name: unknown; unit: unknown; categoryId: unknown; minimumQuantity?: unknown },
  repository: CatalogRepository = defaultRepository,
): Promise<CatalogItem> {
  if (typeof id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    throw new CatalogValidationError('Identificador de item inválido.')
  }
  const name = normalizedText(input.name, 'um nome de item', 150)
  const unit = normalizedText(input.unit, 'uma unidade de medida', 40)
  const minimumQuantity = input.minimumQuantity === undefined ? undefined : decimalQuantity(input.minimumQuantity)
  if (typeof input.categoryId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.categoryId)) {
    throw new CatalogValidationError('Selecione uma categoria válida.')
  }
  try {
    return await repository.updateItem(id.toLowerCase(), { name, unit, categoryId: input.categoryId.toLowerCase(), minimumQuantity })
  } catch (error) {
    if (error instanceof Error && error.message === 'CATALOG_ITEM_NOT_FOUND') throw new CatalogItemNotFoundError()
    if (error instanceof Error && error.message === 'CATALOG_UNIT_IN_USE') throw new CatalogItemConflictError()
    if (['P2003', 'P2025'].includes(databaseCode(error) ?? '')) throw new CatalogValidationError('A categoria selecionada não existe mais.')
    throw error
  }
}

export async function deactivateCatalogItem(id: unknown, repository: CatalogRepository = defaultRepository): Promise<{ id: string }> {
  if (typeof id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    throw new CatalogValidationError('Identificador de item inválido.')
  }
  try {
    return await repository.deactivateItem(id.toLowerCase())
  } catch (error) {
    if (error instanceof Error && error.message === 'CATALOG_ITEM_NOT_FOUND') throw new CatalogItemNotFoundError()
    if (error instanceof Error && error.message === 'CATALOG_STOCK_REMAINING') {
      throw new CatalogConflictError('O item ainda possui saldo em estoque.', 'ESTOQUE_REMANESCENTE')
    }
    if (error instanceof Error && error.message === 'CATALOG_OPEN_SCHEDULE') throw new CatalogConflictError('O item possui coletas em andamento e não pode ser desativado.', 'ITEM_EM_COLETA_ABERTA')
    if (error instanceof Error && error.message === 'CATALOG_ACTIVE_CAMPAIGN') {
      throw new CatalogConflictError('O item pertence a uma campanha ativa.', 'ITEM_EM_CAMPANHA_ATIVA')
    }
    throw error
  }
}
