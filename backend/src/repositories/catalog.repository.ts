import { prisma } from '../database/prisma.js'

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
