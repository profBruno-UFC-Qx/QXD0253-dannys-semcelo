import { listInventoryItems as findItems, type InventoryListFilters, type InventoryListItem } from '../repositories/inventory-list.repository.js'

export class InventoryListValidationError extends Error {}
export class InventoryCampaignNotFoundError extends Error {}
export type InventoryListRepository = { listItems: typeof findItems }
const defaultRepository: InventoryListRepository = { listItems: findItems }
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function optionalUuid(value: unknown, name: string): string | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'string' || !uuidPattern.test(value)) throw new InventoryListValidationError(`${name} deve ser um UUID válido.`)
  return value.toLowerCase()
}

function paginationValue(value: unknown, fallback: number, maximum: number, name: string): number {
  if (value === undefined) return fallback
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) throw new InventoryListValidationError(`${name} inválido.`)
  const parsed = Number(value)
  if (!Number.isSafeInteger(parsed) || parsed > maximum) throw new InventoryListValidationError(`${name} inválido.`)
  return parsed
}

export async function listInventoryItems(
  query: { categoria?: unknown; campanhaId?: unknown; busca?: unknown; page?: unknown; limit?: unknown },
  repository: InventoryListRepository = defaultRepository,
): Promise<{ items: InventoryListItem[]; page: number; limit: number; total: number; totalPages: number }> {
  const filters: InventoryListFilters = {
    categoryId: optionalUuid(query.categoria, 'categoria'), campaignId: optionalUuid(query.campanhaId, 'campanhaId'),
    search: searchValue(query.busca),
    page: paginationValue(query.page, 1, Math.floor(Number.MAX_SAFE_INTEGER / 100), 'page'),
    limit: paginationValue(query.limit, 20, 100, 'limit'),
  }
  try {
    const result = await repository.listItems(filters)
    return { ...result, page: filters.page, limit: filters.limit, totalPages: Math.ceil(result.total / filters.limit) }
  } catch (error) {
    if (error instanceof Error && error.message === 'INVENTORY_CAMPAIGN_NOT_FOUND') throw new InventoryCampaignNotFoundError()
    throw error
  }
}

function searchValue(value: unknown): string | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'string' || value.trim().length > 100) throw new InventoryListValidationError('busca inválida.')
  return value.trim() || undefined
}
