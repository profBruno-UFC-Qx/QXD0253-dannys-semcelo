import { Prisma } from '../generated/prisma-client/client.ts'
import { prisma } from '../database/prisma.js'

export type InventoryListFilters = { categoryId?: string; campaignId?: string; search?: string; page: number; limit: number }
export type InventoryListItem = {
  id: string; name: string; unit: string; categoryId: string; categoryName: string
  currentQuantity: string; minimumQuantity: string | null; targetQuantity?: string
}

export async function listInventoryItems(filters: InventoryListFilters): Promise<{ items: InventoryListItem[]; total: number }> {
  return prisma.$transaction(async (transaction) => {
    if (filters.campaignId) {
      const campaign = await transaction.campanha.findUnique({ where: { id: filters.campaignId }, select: { id: true } })
      if (!campaign) throw new Error('INVENTORY_CAMPAIGN_NOT_FOUND')
    }
    const categoryId = filters.categoryId ?? null
    const campaignId = filters.campaignId ?? null
    const search = filters.search ? `%${filters.search.replace(/[\\%_]/g, '\\$&')}%` : null
    const conditions = Prisma.sql`
      FROM item i
      JOIN categoria c ON c.id = i.categoria_id
      LEFT JOIN campanha_item ci ON ci.item_id = i.id AND ci.campanha_id = ${campaignId}::uuid
      WHERE i.ativo = true
        AND (${categoryId}::uuid IS NULL OR i.categoria_id = ${categoryId}::uuid)
        AND (${campaignId}::uuid IS NULL OR ci.id IS NOT NULL)
        AND (${search}::text IS NULL OR i.nome ILIKE ${search} ESCAPE '\\' OR c.nome ILIKE ${search} ESCAPE '\\' OR i.id::text ILIKE ${search} ESCAPE '\\')
    `
    const counts = await transaction.$queryRaw<Array<{ total: bigint }>>(Prisma.sql`SELECT COUNT(*) AS total ${conditions}`)
    const rows = await transaction.$queryRaw<Array<{
      id: string; nome: string; unidade_medida: string; categoria_id: string; categoria_nome: string
      quantidade_atual: Prisma.Decimal; quantidade_minima: Prisma.Decimal | null; quantidade_meta: Prisma.Decimal | null
    }>>(Prisma.sql`
      SELECT i.id, i.nome, i.unidade_medida, i.categoria_id, c.nome AS categoria_nome,
        i.quantidade_atual, i.quantidade_minima, ci.quantidade_meta
      ${conditions}
      ORDER BY i.nome ASC, i.id ASC
      LIMIT ${filters.limit} OFFSET ${(filters.page - 1) * filters.limit}
    `)
    return { total: Number(counts[0]?.total ?? 0), items: rows.map((row) => ({
      id: row.id, name: row.nome, unit: row.unidade_medida, categoryId: row.categoria_id,
      categoryName: row.categoria_nome, currentQuantity: row.quantidade_atual.toFixed(3),
      minimumQuantity: row.quantidade_minima?.toFixed(3) ?? null,
      ...(row.quantidade_meta ? { targetQuantity: row.quantidade_meta.toFixed(3) } : {}),
    })) }
  }, { isolationLevel: 'RepeatableRead' })
}
