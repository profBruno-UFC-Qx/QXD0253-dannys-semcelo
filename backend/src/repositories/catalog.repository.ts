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
  const updated = await prisma.item.updateMany({ where: { id, ativo: true }, data: { ativo: false } })
  if (updated.count > 0) return { id }
  const existing = await prisma.item.findUnique({ where: { id }, select: { id: true } })
  if (!existing) throw new Error('CATALOG_ITEM_NOT_FOUND')
  return { id }
}
