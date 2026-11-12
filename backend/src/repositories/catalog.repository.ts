import { prisma } from '../database/prisma.js'
import { Prisma } from '../generated/prisma/client.ts'

export type CatalogCategory = { id: string; name: string }
export type CatalogItem = {
  id: string
  name: string
  unit: string
  categoryId: string
  categoryName: string
}

export async function listCategories(): Promise<CatalogCategory[]> {
  const categories = await prisma.categoria.findMany({ orderBy: [{ nome: 'asc' }, { id: 'asc' }] })
  return categories.map(({ id, nome }) => ({ id, name: nome }))
}

export async function createCategory(name: string): Promise<CatalogCategory> {
  const category = await prisma.categoria.create({ data: { nome: name } })
  return { id: category.id, name: category.nome }
}

export async function createItem(input: { name: string; unit: string; categoryId: string }): Promise<CatalogItem> {
  const item = await prisma.item.create({
    data: { nome: input.name, unidadeMedida: input.unit, categoriaId: input.categoryId },
    select: { id: true, nome: true, unidadeMedida: true, categoriaId: true, categoria: { select: { nome: true } } },
  })
  return {
    id: item.id,
    name: item.nome,
    unit: item.unidadeMedida,
    categoryId: item.categoriaId,
    categoryName: item.categoria.nome,
  }
}

export async function updateItem(id: string, input: { name: string; unit: string; categoryId: string }): Promise<CatalogItem> {
  return prisma.$transaction(async (transaction) => {
    await transaction.$queryRaw(Prisma.sql`SELECT id FROM item WHERE id = ${id}::uuid FOR UPDATE`)
    const current = await transaction.item.findUnique({ where: { id }, select: { unidadeMedida: true } })
    if (!current) throw new Error('CATALOG_ITEM_NOT_FOUND')
    if (current.unidadeMedida !== input.unit) {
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
      where: { id }, data: { nome: input.name, unidadeMedida: input.unit, categoriaId: input.categoryId },
      select: { id: true, nome: true, unidadeMedida: true, categoriaId: true, categoria: { select: { nome: true } } },
    })
    return { id: item.id, name: item.nome, unit: item.unidadeMedida, categoryId: item.categoriaId, categoryName: item.categoria.nome }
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
    await transaction.item.update({ where: { id }, data: { ativo: false } })
    return { id }
  })
}
