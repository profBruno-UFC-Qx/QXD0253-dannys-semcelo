import { prisma } from '../database/prisma.js'
import type { Campaign, CampaignInput } from '../types/campaign.js'
import { CampaignGoalItemError } from '../errors/campaign.errors.js'

function toCampaign(record: {
  id: string
  administradorId: string
  titulo: string
  descricao: string
  fotoUrl: string | null
  inicioEm: Date
  encerraEm: Date | null
  status: string
  criadoEm: Date
  metas: Array<{
    itemId: string
    quantidadeMeta: { toString(): string }
    item: { nome: string; unidadeMedida: string }
  }>
}): Campaign {
  return {
    id: record.id,
    administratorId: record.administradorId,
    title: record.titulo,
    description: record.descricao,
    photoUrl: record.fotoUrl,
    startsAt: record.inicioEm,
    endsAt: record.encerraEm,
    status: record.status as Campaign['status'],
    createdAt: record.criadoEm,
    goals: record.metas.map((goal) => ({
      itemId: goal.itemId,
      itemName: goal.item.nome,
      unit: goal.item.unidadeMedida,
      targetQuantity: goal.quantidadeMeta.toString(),
    })),
  }
}

const campaignSelection = {
  id: true,
  titulo: true,
  descricao: true,
  fotoUrl: true,
  inicioEm: true,
  encerraEm: true,
  status: true,
  criadoEm: true,
  administradorId: true,
  metas: {
    select: {
      itemId: true,
      quantidadeMeta: true,
      item: { select: { nome: true, unidadeMedida: true } },
    },
    orderBy: { item: { nome: 'asc' } },
  },
} as const

export async function createCampaign(administratorId: string, input: CampaignInput): Promise<Campaign> {
  return prisma.$transaction(async (transaction) => {
    const goals = input.goals ?? []
    if (goals.length > 0) {
      const activeItems = await transaction.item.findMany({
        where: { id: { in: goals.map((goal) => goal.itemId) }, ativo: true },
        select: { id: true },
      })
      if (activeItems.length !== goals.length) throw new CampaignGoalItemError()
    }

    const campaign = await transaction.campanha.create({
      data: {
        administradorId: administratorId,
        titulo: input.title,
        descricao: input.description,
        fotoUrl: input.photoUrl ?? null,
        inicioEm: input.startsAt,
        encerraEm: input.endsAt ?? null,
        status: input.status ?? 'RASCUNHO',
        ...(goals.length > 0 ? {
          metas: {
            create: goals.map((goal) => ({
              itemId: goal.itemId,
              quantidadeMeta: goal.targetQuantity,
            })),
          },
        } : {}),
      },
      select: campaignSelection,
    })
    return toCampaign(campaign)
  })
}

export async function findCampaignById(id: string): Promise<Campaign | null> {
  const campaign = await prisma.campanha.findUnique({
    where: { id },
    select: campaignSelection,
  })
  return campaign ? toCampaign(campaign) : null
}

export async function listCampaigns(options: {
  publicOnly: boolean
  page: number
  limit: number
  today: Date
}): Promise<{ campaigns: Campaign[]; total: number }> {
  const where = options.publicOnly
    ? {
      status: 'ATIVA',
      inicioEm: { lte: options.today },
      OR: [{ encerraEm: null }, { encerraEm: { gte: options.today } }],
    }
    : {}

  const [records, total] = await prisma.$transaction([
    prisma.campanha.findMany({
      where,
      select: campaignSelection,
      orderBy: [{ inicioEm: 'desc' }, { criadoEm: 'desc' }],
      skip: (options.page - 1) * options.limit,
      take: options.limit,
    }),
    prisma.campanha.count({ where }),
  ])

  return { campaigns: records.map(toCampaign), total }
}

export async function updateCampaign(id: string, input: Partial<CampaignInput>): Promise<Campaign | null> {
  const result = await prisma.campanha.updateMany({
    where: { id },
    data: {
      ...(input.title !== undefined ? { titulo: input.title.trim() } : {}),
      ...(input.description !== undefined ? { descricao: input.description.trim() } : {}),
      ...(input.photoUrl !== undefined ? { fotoUrl: input.photoUrl?.trim() || null } : {}),
      ...(input.startsAt !== undefined ? { inicioEm: input.startsAt } : {}),
      ...(input.endsAt !== undefined ? { encerraEm: input.endsAt } : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
    },
  })
  return result.count === 0 ? null : findCampaignById(id)
}

export async function deleteCampaign(id: string): Promise<boolean> {
  const result = await prisma.campanha.deleteMany({ where: { id } })
  return result.count > 0
}
