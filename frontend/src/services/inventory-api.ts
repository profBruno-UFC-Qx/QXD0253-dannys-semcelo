export type InventoryItem = {
  id: string
  name: string
  unit: string
  category: { id: string; name: string }
  currentQuantity: string
  minimumQuantity: string | null
}

export type InventoryPage = { items: InventoryItem[]; page: number; limit: number; total: number; totalPages: number }

export class InventoryApiError extends Error {
  readonly status: number
  constructor(message: string, status: number) { super(message); this.name = 'InventoryApiError'; this.status = status }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parsePage(value: unknown): InventoryPage {
  if (!isRecord(value) || !Array.isArray(value.itens)) throw new Error('Resposta inválida do inventário.')
  const items = value.itens.map((raw): InventoryItem | null => {
    if (!isRecord(raw) || !isRecord(raw.categoria) || typeof raw.id !== 'string' || typeof raw.nome !== 'string'
      || typeof raw.unidadeMedida !== 'string' || typeof raw.quantidadeAtual !== 'string'
      || !(raw.quantidadeMinima === null || typeof raw.quantidadeMinima === 'string')
      || typeof raw.categoria.id !== 'string' || typeof raw.categoria.nome !== 'string') return null
    return { id: raw.id, name: raw.nome, unit: raw.unidadeMedida, category: { id: raw.categoria.id, name: raw.categoria.nome }, currentQuantity: raw.quantidadeAtual, minimumQuantity: raw.quantidadeMinima }
  })
  if (items.some((item) => item === null) || !Number.isSafeInteger(value.page) || !Number.isSafeInteger(value.limit)
    || !Number.isSafeInteger(value.total) || !Number.isSafeInteger(value.totalPaginas)) throw new Error('Resposta inválida do inventário.')
  return { items: items as InventoryItem[], page: value.page as number, limit: value.limit as number, total: value.total as number, totalPages: value.totalPaginas as number }
}

export async function listInventory(token: string, options: { search?: string; categoryId?: string; page?: number; limit?: number } = {}): Promise<InventoryPage> {
  const query = new URLSearchParams({ page: String(options.page ?? 1), limit: String(options.limit ?? 20) })
  if (options.search?.trim()) query.set('busca', options.search.trim())
  if (options.categoryId) query.set('categoria', options.categoryId)
  const response = await fetch(`/api/itens?${query}`, { headers: { Authorization: `Bearer ${token}` } })
  if (!response.ok) {
    let message = 'Não foi possível carregar o inventário.'
    try { const body: unknown = await response.json(); if (isRecord(body) && typeof body.erro === 'string') message = body.erro } catch { /* fallback */ }
    throw new InventoryApiError(message, response.status)
  }
  return parsePage(await response.json())
}
