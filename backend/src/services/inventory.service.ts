import { createInventoryMovement, type InventoryMovement } from '../repositories/inventory.repository.js'
import { Prisma } from '../generated/prisma-client/client.ts'

export class InventoryValidationError extends Error {}
export class InventoryNotFoundError extends Error {}
export class InventoryConflictError extends Error {}
export class InventoryCapacityError extends Error {}

export type InventoryRepository = {
  createMovement: typeof createInventoryMovement
}

const defaultRepository: InventoryRepository = { createMovement: createInventoryMovement }
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const datePattern = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(Z|[+-]\d{2}:\d{2}))?$/

function parseMovementDate(value: unknown): Date {
  if (value === undefined) return new Date()
  if (typeof value !== 'string') throw new InventoryValidationError('Informe uma data ISO válida.')
  const match = datePattern.exec(value)
  if (!match) throw new InventoryValidationError('Informe uma data ISO válida.')
  const [, year, month, day, hour, minute, second, zone] = match
  const calendarDate = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)))
  if (calendarDate.getUTCFullYear() !== Number(year) || calendarDate.getUTCMonth() + 1 !== Number(month)
    || calendarDate.getUTCDate() !== Number(day)) throw new InventoryValidationError('Informe uma data existente.')
  if (hour !== undefined && (Number(hour) > 23 || Number(minute) > 59 || Number(second) > 59)) {
    throw new InventoryValidationError('Informe uma hora válida.')
  }
  if (zone && zone !== 'Z' && (Number(zone.slice(1, 3)) > 23 || Number(zone.slice(4, 6)) > 59)) {
    throw new InventoryValidationError('Informe um fuso horário válido.')
  }
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) throw new InventoryValidationError('Informe uma data ISO válida.')
  return parsed
}

export async function registerMovement(
  itemId: string,
  responsibleId: string,
  body: { tipo?: unknown; quantidade?: unknown; ocorridaEm?: unknown; observacao?: unknown },
  repository: InventoryRepository = defaultRepository,
  idempotencyKey?: string,
): Promise<InventoryMovement> {
  if (!uuidPattern.test(itemId) || !uuidPattern.test(responsibleId)) throw new InventoryValidationError('Identificador inválido.')
  if (body.tipo !== 'ENTRADA' && body.tipo !== 'SAIDA') throw new InventoryValidationError('Tipo deve ser ENTRADA ou SAIDA.')
  if (typeof body.quantidade !== 'string' && typeof body.quantidade !== 'number') throw new InventoryValidationError('Informe uma quantidade válida.')
  const quantity = String(body.quantidade)
  if (!/^(?:0|[1-9]\d{0,8})(?:\.\d{1,3})?$/.test(quantity) || Number(quantity) <= 0) throw new InventoryValidationError('Quantidade deve ser positiva e ter até três casas decimais.')
  const occurredAt = parseMovementDate(body.ocorridaEm)
  if (body.observacao !== undefined && (typeof body.observacao !== 'string' || body.observacao.trim().length > 1000)) {
    throw new InventoryValidationError('Observação deve ter até 1000 caracteres.')
  }
  try {
    return await repository.createMovement({
      itemId, responsibleId, type: body.tipo, quantity: new Prisma.Decimal(quantity).toFixed(3), occurredAt,
      note: typeof body.observacao === 'string' && body.observacao.trim() ? body.observacao.trim() : null,
      idempotencyPayload: { itemId, type: body.tipo, quantity, occurredAt: body.ocorridaEm ?? null, note: body.observacao ?? null },
    }, idempotencyKey)
  } catch (error) {
    if (error instanceof Error && error.message === 'INVENTORY_ITEM_NOT_FOUND') throw new InventoryNotFoundError()
    if (error instanceof Error && error.message === 'INVENTORY_INSUFFICIENT_STOCK') throw new InventoryConflictError()
    if (error instanceof Error && error.message === 'INVENTORY_CAPACITY_EXCEEDED') throw new InventoryCapacityError()
    throw error
  }
}
