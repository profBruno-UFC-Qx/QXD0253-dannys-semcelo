import { prisma } from '../database/prisma.js'

const catalog = [
  { category: 'Alimentos', items: [{ name: 'Arroz', unit: 'kg' }, { name: 'Feijão', unit: 'kg' }, { name: 'Óleo de soja', unit: 'L' }] },
  { category: 'Higiene', items: [{ name: 'Sabonete', unit: 'unidade' }, { name: 'Creme dental', unit: 'unidade' }] },
  { category: 'Material escolar', items: [{ name: 'Caderno', unit: 'unidade' }, { name: 'Lápis', unit: 'unidade' }] },
] as const

function addDays(date: Date, days: number): Date {
  const result = new Date(date)
  result.setUTCDate(result.getUTCDate() + days)
  return result
}

async function seedCampaigns(): Promise<void> {
  const today = new Date()
  const startsAt = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()))
  const endsAt = addDays(startsAt, 30)

  const result = await prisma.$transaction(async (transaction) => {
    const administrator = await transaction.usuario.findFirst({
      where: { papel: 'ADMINISTRADOR', desativadoEm: null },
      orderBy: { criadoEm: 'asc' },
      select: { id: true },
    })
    if (!administrator) {
      throw new Error('Nenhum administrador ativo encontrado. Crie o administrador antes de executar o seed.')
    }

    const itemIds = new Map<string, string>()
    for (const group of catalog) {
      const category = await transaction.categoria.upsert({
        where: { nome: group.category },
        update: {},
        create: { nome: group.category },
        select: { id: true },
      })

      for (const seedItem of group.items) {
        const existingItem = await transaction.item.findFirst({
          where: { categoriaId: category.id, nome: seedItem.name },
          select: { id: true },
        })
        const item = existingItem
          ? await transaction.item.update({
            where: { id: existingItem.id },
            data: { unidadeMedida: seedItem.unit, ativo: true, aceito: true },
            select: { id: true },
          })
          : await transaction.item.create({
            data: { categoriaId: category.id, nome: seedItem.name, unidadeMedida: seedItem.unit },
            select: { id: true },
          })
        itemIds.set(seedItem.name, item.id)
      }
    }
    const itemIdFor = (name: string): string => {
      const itemId = itemIds.get(name)
      if (!itemId) throw new Error(`O item de seed "${name}" não foi encontrado no catálogo.`)
      return itemId
    }

    const campaigns = [
      {
        title: 'Cesta básica para famílias do sertão',
        description: 'Arrecadação de alimentos essenciais para apoiar famílias em situação de vulnerabilidade.',
        goals: [{ item: 'Arroz', quantity: '300' }, { item: 'Feijão', quantity: '200' }, { item: 'Óleo de soja', quantity: '100' }],
      },
      {
        title: 'Higiene e cuidado para todos',
        description: 'Itens de higiene pessoal para fortalecer o cuidado e a dignidade de pessoas atendidas pela ONG.',
        goals: [{ item: 'Sabonete', quantity: '250' }, { item: 'Creme dental', quantity: '180' }],
      },
      {
        title: 'Volta às aulas com mais oportunidades',
        description: 'Materiais escolares para crianças e adolescentes iniciarem o período letivo preparados.',
        goals: [{ item: 'Caderno', quantity: '150' }, { item: 'Lápis', quantity: '300' }],
      },
    ] as const

    for (const seedCampaign of campaigns) {
      const existing = await transaction.campanha.findFirst({
        where: { administradorId: administrator.id, titulo: seedCampaign.title },
        select: { id: true },
      })

      if (existing) {
        await transaction.campanha.update({
          where: { id: existing.id },
          data: {
            descricao: seedCampaign.description,
            inicioEm: startsAt,
            encerraEm: endsAt,
            status: 'ATIVA',
            metas: {
              deleteMany: {},
              create: seedCampaign.goals.map((goal) => ({
                itemId: itemIdFor(goal.item),
                quantidadeMeta: goal.quantity,
              })),
            },
          },
        })
      } else {
        await transaction.campanha.create({
          data: {
            administradorId: administrator.id,
            titulo: seedCampaign.title,
            descricao: seedCampaign.description,
            inicioEm: startsAt,
            encerraEm: endsAt,
            status: 'ATIVA',
            metas: {
              create: seedCampaign.goals.map((goal) => ({
                itemId: itemIdFor(goal.item),
                quantidadeMeta: goal.quantity,
              })),
            },
          },
        })
      }
    }

    return { campaigns: campaigns.length, items: catalog.reduce((count, group) => count + group.items.length, 0) }
  })

  console.log(`Seed concluído: ${result.campaigns} campanhas e ${result.items} itens de catálogo.`)
}

try {
  await seedCampaigns()
} finally {
  await prisma.$disconnect()
}
