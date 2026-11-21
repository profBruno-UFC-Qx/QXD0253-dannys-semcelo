import { withIdempotency } from './idempotency.repository.js'
import { randomUUID } from 'node:crypto'
import { Prisma } from '../generated/prisma-client/client.ts'

export type InventoryMovement = {
  id: string; itemId: string; responsibleId: string; type: string; quantity: string
  occurredAt: Date; note: string | null; idempotencyPayload?: unknown; quantityAfter: string
}
export type MovementInput = {
  itemId: string; responsibleId: string; type: 'ENTRADA' | 'SAIDA'; quantity: string; occurredAt: Date; note: string | null; idempotencyPayload?: unknown
}

export function exceedsInventoryCapacity(current: Prisma.Decimal, increase: Prisma.Decimal): boolean {
  return current.plus(increase).greaterThan('999999999.999')
}

export async function createInventoryMovement(input: MovementInput, key?: string): Promise<InventoryMovement> {
  return withIdempotency(input.responsibleId, 'inventory-movement', key, input.idempotencyPayload ?? input, async (transaction) => {
    const items = await transaction.$queryRaw<Array<{ ativo: boolean; quantidade_atual: Prisma.Decimal }>>(Prisma.sql`SELECT ativo, quantidade_atual FROM item WHERE id = ${input.itemId}::uuid FOR UPDATE`)
    const item = items[0]
    if (!item || !item.ativo) throw new Error('INVENTORY_ITEM_NOT_FOUND')
    const delta = new Prisma.Decimal(input.quantity)
    if (input.type === 'ENTRADA' && exceedsInventoryCapacity(item.quantidade_atual, delta)) {
      throw new Error('INVENTORY_CAPACITY_EXCEEDED')
    }
    const adjustment = input.type === 'ENTRADA'
      ? Prisma.sql`quantidade_atual + ${delta}`
      : Prisma.sql`quantidade_atual - ${delta}`
    const updated = await transaction.$queryRaw<Array<{ quantidade_atual: Prisma.Decimal }>>(Prisma.sql`
      UPDATE item SET quantidade_atual = ${adjustment}
      WHERE id = ${input.itemId}::uuid AND ativo = true
      ${input.type === 'SAIDA' ? Prisma.sql`AND quantidade_atual >= ${delta}` : Prisma.empty}
      RETURNING quantidade_atual
    `)
    if (!updated.length) throw new Error('INVENTORY_INSUFFICIENT_STOCK')
    const movement = await transaction.$queryRaw<Array<{ id: string }>>(Prisma.sql`
      INSERT INTO movimentacao_estoque (id, item_id, responsavel_id, tipo, quantidade, ocorrida_em, observacao)
      VALUES (${randomUUID()}::uuid, ${input.itemId}::uuid, ${input.responsibleId}::uuid, ${input.type}, ${delta}, ${input.occurredAt}, ${input.note})
      RETURNING id
    `)
    return { id: movement[0].id, itemId: input.itemId, responsibleId: input.responsibleId, type: input.type,
      quantity: delta.toFixed(3), occurredAt: input.occurredAt, note: input.note,
      quantityAfter: updated[0].quantidade_atual.toFixed(3) }
  })
}
