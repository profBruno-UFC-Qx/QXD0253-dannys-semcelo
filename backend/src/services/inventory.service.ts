import { createInventoryMovement, type InventoryMovement } from '../repositories/inventory.repository.js'

export class InventoryValidationError extends Error {}
export class InventoryNotFoundError extends Error {}
export class InventoryConflictError extends Error {}

export type InventoryRepository = {
  createMovement: typeof createInventoryMovement
}

const defaultRepository: InventoryRepository = { createMovement: createInventoryMovement }
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export async function registerMovement(
  itemId: string,
  responsibleId: string,
  body: { tipo?: unknown; quantidade?: unknown; ocorridaEm?: unknown; observacao?: unknown },
  repository: InventoryRepository = defaultRepository,
): Promise<InventoryMovement> {
  if (!uuidPattern.test(itemId) || !uuidPattern.test(responsibleId)) throw new InventoryValidationError('Identificador inválido.')
  if (body.tipo !== 'ENTRADA' && body.tipo !== 'SAIDA') throw new InventoryValidationError('Tipo deve ser ENTRADA ou SAIDA.')
  if (typeof body.quantidade !== 'string' && typeof body.quantidade !== 'number') throw new InventoryValidationError('Informe uma quantidade válida.')
  const quantity = String(body.quantidade)
  if (!/^(?:0|[1-9]\d{0,8})(?:\.\d{1,3})?$/.test(quantity) || Number(quantity) <= 0) throw new InventoryValidationError('Quantidade deve ser positiva e ter até três casas decimais.')
  const occurredAt = body.ocorridaEm === undefined ? new Date() : new Date(String(body.ocorridaEm))
  if (Number.isNaN(occurredAt.getTime())) throw new InventoryValidationError('Informe uma data válida.')
  if (body.observacao !== undefined && (typeof body.observacao !== 'string' || body.observacao.trim().length > 1000)) {
    throw new InventoryValidationError('Observação deve ter até 1000 caracteres.')
  }
  try {
    return await repository.createMovement({
      itemId, responsibleId, type: body.tipo, quantity: Number(quantity).toFixed(3), occurredAt,
      note: typeof body.observacao === 'string' && body.observacao.trim() ? body.observacao.trim() : null,
    })
  } catch (error) {
    if (error instanceof Error && error.message === 'INVENTORY_ITEM_NOT_FOUND') throw new InventoryNotFoundError()
    if (error instanceof Error && error.message === 'INVENTORY_INSUFFICIENT_STOCK') throw new InventoryConflictError()
    throw error
  }
}
