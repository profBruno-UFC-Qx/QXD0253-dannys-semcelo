import { httpFetch as fetch, readJson } from './http-client'
import { keyForPendingOperation, completePendingOperation } from './idempotency-key'
export type InventoryItem = {
  id: string
  name: string
  unit: string
  category: { id: string; name: string }
  currentQuantity: string
  minimumQuantity: string | null
  targetQuantity?: string
}

export type InventoryPage = { items: InventoryItem[]; page: number; limit: number; total: number; totalPages: number }
export type InventoryMovementResult = { id: string; itemId: string; type: 'ENTRADA' | 'SAIDA'; quantity: string; currentQuantity: string }

export class InventoryApiError extends Error {
  readonly status: number
  constructor(message: string, status: number) { super(message); this.name = 'InventoryApiError'; this.status = status }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

const quantityPattern = /^(?:0|[1-9]\d{0,8})(?:\.\d{1,3})?$/

function parsePage(value: unknown): InventoryPage {
  if (!isRecord(value) || !Array.isArray(value.itens)) throw new Error('Resposta inválida do inventário.')
  const items = value.itens.map((raw): InventoryItem | null => {
    if (!isRecord(raw) || !isRecord(raw.categoria) || typeof raw.id !== 'string' || typeof raw.nome !== 'string'
      || typeof raw.unidadeMedida !== 'string' || typeof raw.quantidadeAtual !== 'string' || !quantityPattern.test(raw.quantidadeAtual)
      || (raw.quantidadeMeta !== undefined && (typeof raw.quantidadeMeta !== 'string' || !quantityPattern.test(raw.quantidadeMeta)))
      || !(raw.quantidadeMinima === null || typeof raw.quantidadeMinima === 'string' && quantityPattern.test(raw.quantidadeMinima))
      || typeof raw.categoria.id !== 'string' || typeof raw.categoria.nome !== 'string') return null
    return { id: raw.id, name: raw.nome, unit: raw.unidadeMedida, category: { id: raw.categoria.id, name: raw.categoria.nome }, currentQuantity: raw.quantidadeAtual, minimumQuantity: raw.quantidadeMinima, ...(raw.quantidadeMeta !== undefined ? { targetQuantity: raw.quantidadeMeta as string } : {}) }
  })
  if (items.some((item) => item === null) || !Number.isSafeInteger(value.page) || !Number.isSafeInteger(value.limit)
    || !Number.isSafeInteger(value.total) || !Number.isSafeInteger(value.totalPaginas)) throw new Error('Resposta inválida do inventário.')
  return { items: items as InventoryItem[], page: value.page as number, limit: value.limit as number, total: value.total as number, totalPages: value.totalPaginas as number }
}

export async function listInventory(token: string, options: { search?: string; categoryId?: string; campaignId?: string; page?: number; limit?: number } = {}): Promise<InventoryPage> {
  const query = new URLSearchParams({ page: String(options.page ?? 1), limit: String(options.limit ?? 20) })
  if (options.search?.trim()) query.set('busca', options.search.trim())
  if (options.categoryId) query.set('categoria', options.categoryId)
  if (options.campaignId) query.set('campanhaId', options.campaignId)
  const response = await fetch(`/api/itens?${query}`, { headers: { Authorization: `Bearer ${token}` } })
  if (!response.ok) {
    let message = 'Não foi possível carregar o inventário.'
    try { const body: unknown = await response.json(); if (isRecord(body) && typeof body.erro === 'string') message = body.erro } catch { /* fallback */ }
    throw new InventoryApiError(message, response.status)
  }
  return parsePage(await readJson(response))
}

export async function listAllInventoryItems(token: string): Promise<InventoryItem[]> {
  const first = await listInventory(token, { page: 1, limit: 100 })
  const pages = await Promise.all(Array.from({ length: Math.max(0, first.totalPages - 1) }, (_, index) =>
    listInventory(token, { page: index + 2, limit: 100 })))
  return [...first.items, ...pages.flatMap((result) => result.items)]
}

async function mutateInventory(path: string, token: string, method: string, body?: Record<string, unknown>): Promise<void> {
  const response = await fetch(path, { method, headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) })
  if (response.ok) return
  let message = 'Não foi possível concluir a operação.'
  try { const payload: unknown = await response.json(); if (isRecord(payload) && typeof payload.erro === 'string') message = payload.erro } catch { /* fallback */ }
  throw new InventoryApiError(message, response.status)
}

export async function registerMovement(token: string, id: string, input: { type: 'ENTRADA' | 'SAIDA'; quantity: string; date: string; note: string }): Promise<InventoryMovementResult> {
  const requestBody = JSON.stringify({ tipo: input.type, quantidade: input.quantity.trim(), ocorridaEm: input.date, observacao: input.note.trim() })
  const [fingerprint, key] = keyForPendingOperation(`inventory-movement:${id}`, token, requestBody)
  const response = await fetch(`/api/itens/${encodeURIComponent(id)}/movimentacao`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'Idempotency-Key': key }, body: requestBody })
  let payload: unknown
  try { payload = await response.json() } catch { payload = null }
  if (!response.ok) {
    if (response.status < 500) completePendingOperation(fingerprint)
    const message = isRecord(payload) && typeof payload.erro === 'string' ? payload.erro : 'Não foi possível registrar a movimentação.'
    throw new InventoryApiError(message, response.status)
  }
  if (!isRecord(payload) || !isRecord(payload.movimentacao)) throw new Error('Resposta inválida da movimentação.')
  const movement = payload.movimentacao
  if (typeof movement.id !== 'string' || typeof movement.itemId !== 'string' || movement.tipo !== input.type
    || typeof movement.quantidade !== 'string' || !quantityPattern.test(movement.quantidade)
    || typeof movement.quantidadeAtual !== 'string' || !quantityPattern.test(movement.quantidadeAtual)) {
    throw new Error('Resposta inválida da movimentação.')
  }
  completePendingOperation(fingerprint)
  return { id: movement.id, itemId: movement.itemId, type: input.type, quantity: movement.quantidade, currentQuantity: movement.quantidadeAtual }
}

export function updateInventoryItem(token: string, id: string, input: { name: string; unit: string; categoryId: string; minimumQuantity: string | null }): Promise<void> {
  return mutateInventory(`/api/itens/${encodeURIComponent(id)}`, token, 'PUT', {
    nome: input.name, unidadeMedida: input.unit, categoriaId: input.categoryId, quantidadeMinima: input.minimumQuantity,
  })
}

export function deactivateInventoryItem(token: string, id: string): Promise<void> {
  return mutateInventory(`/api/itens/${encodeURIComponent(id)}`, token, 'DELETE')
}
