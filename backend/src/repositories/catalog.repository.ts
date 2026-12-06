import { openScheduleStatuses } from '../domain/schedule-policy.js'
import { prisma } from '../database/prisma.js'
import { Prisma } from '../generated/prisma-client/client.ts'

export type CatalogCategory = { id: string; name: string }
export type CatalogItem = {
  id: string
  name: string
  unit: string
  categoryId: string
  categoryName: string
  minimumQuantity?: string | null
}

export async function listCategories(): Promise<CatalogCategory[]> {
  const categories = await prisma.categoria.findMany({ orderBy: [{ nome: 'asc' }, { id: 'asc' }] })
  return categories.map(({ id, nome }) => ({ id, name: nome }))
}

export async function createCategory(name: string): Promise<CatalogCategory> {
  const category = await prisma.categoria.create({ data: { nome: name } })
  return { id: category.id, name: category.nome }
}

export async function createItem(input: { name: string; unit: string; categoryId: string; minimumQuantity?: string | null }): Promise<CatalogItem> {
  const item = await prisma.$transaction(async (transaction) => {
    const created = await transaction.item.create({
      data: { nome: input.name, unidadeMedida: input.unit, categoriaId: input.categoryId, quantidadeMinima: input.minimumQuantity ? new Prisma.Decimal(input.minimumQuantity) : null },
      select: { id: true, nome: true, unidadeMedida: true, categoriaId: true, categoria: { select: { nome: true } } },
    })
    return created
  })
  return {
    id: item.id,
    name: item.nome,
    unit: item.unidadeMedida,
    categoryId: item.categoriaId,
    categoryName: item.categoria.nome,
    minimumQuantity: input.minimumQuantity ?? null,
  }
}

export async function updateItem(id: string, input: { name: string; unit: string; categoryId: string; minimumQuantity?: string | null }): Promise<CatalogItem> {
  return prisma.$transaction(async (transaction) => {
    const [current] = await transaction.$queryRaw<Array<{ unidade_medida: string }>>(Prisma.sql`
      SELECT unidade_medida FROM item WHERE id = ${id}::uuid AND ativo = true FOR UPDATE
    `)
    if (!current) throw new Error('CATALOG_ITEM_NOT_FOUND')
    if (current.unidade_medida !== input.unit) {
      const usages = await transaction.$queryRaw<Array<{ used: boolean }>>(Prisma.sql`
        SELECT EXISTS (
          SELECT 1 FROM doacao_item WHERE item_id = ${id}::uuid
          UNION ALL SELECT 1 FROM campanha_item WHERE item_id = ${id}::uuid
          UNION ALL SELECT 1 FROM movimentacao_estoque WHERE item_id = ${id}::uuid
        ) AS used
      `)
      if (usages[0]?.used) throw new Error('CATALOG_UNIT_IN_USE')
    }
    const item = await transaction.item.update({
      where: { id }, data: { nome: input.name, unidadeMedida: input.unit, categoriaId: input.categoryId, ...(input.minimumQuantity !== undefined ? { quantidadeMinima: input.minimumQuantity === null ? null : new Prisma.Decimal(input.minimumQuantity) } : {}) },
      select: { id: true, nome: true, unidadeMedida: true, categoriaId: true, quantidadeMinima: true, categoria: { select: { nome: true } } },
    })
    return {
      id: item.id,
      name: item.nome,
      unit: item.unidadeMedida,
      categoryId: item.categoriaId,
      categoryName: item.categoria.nome,
      minimumQuantity: item.quantidadeMinima?.toFixed(3) ?? null,
    }
  })
}

export async function deactivateItem(id: string): Promise<{ id: string }> {
  return prisma.$transaction(async (transaction) => {
    const items = await transaction.$queryRaw<Array<{ ativo: boolean; quantidade_atual: Prisma.Decimal }>>(Prisma.sql`
      SELECT ativo, quantidade_atual FROM item WHERE id = ${id}::uuid FOR UPDATE
    `)
    const item = items[0]
    if (!item) throw new Error('CATALOG_ITEM_NOT_FOUND')
    if (!item.ativo) return { id }
    if (item.quantidade_atual.greaterThan(0)) throw new Error('CATALOG_STOCK_REMAINING')
    const activeCampaign = await transaction.campanhaItem.findFirst({
      where: { itemId: id, campanha: { status: 'ATIVA' } }, select: { id: true },
    })
    if (activeCampaign) throw new Error('CATALOG_ACTIVE_CAMPAIGN')
    const openDonation = await transaction.doacaoItem.findFirst({
      where: { itemId: id, doacao: { agendamento: { is: { status: { in: openScheduleStatuses } } } } },
      select: { id: true },
    })
    if (openDonation) throw new Error('CATALOG_OPEN_SCHEDULE')
    await transaction.item.update({ where: { id }, data: { ativo: false } })
    return { id }
  })
}
