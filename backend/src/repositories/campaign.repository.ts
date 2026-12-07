import { prisma } from '../database/prisma.js'
import { Prisma } from '../generated/prisma-client/client.ts'
import type { AdminCampaignSummary, Campaign, CampaignInput, CampaignReplacementInput, CampaignStatus } from '../types/campaign.js'
import { CampaignConflictError, CampaignGoalItemError } from '../errors/campaign.errors.js'

const URGENT_DEADLINE_DAYS = 5
const DAY_IN_MS = 86_400_000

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
  versao: number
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
    version: record.versao,
    goals: record.metas.map((goal) => ({
      itemId: goal.itemId,
      itemName: goal.item.nome,
      unit: goal.item.unidadeMedida,
      targetQuantity: goal.quantidadeMeta.toString(),
    })),
  }
}

function toCampaignAuditSnapshot(record: {
  titulo: string
  descricao: string
  fotoUrl: string | null
  inicioEm: Date
  encerraEm: Date | null
  status: string
}) {
  return {
    titulo: record.titulo,
    descricao: record.descricao,
    fotoUrl: record.fotoUrl,
    inicioEm: record.inicioEm.toISOString(),
    encerraEm: record.encerraEm?.toISOString() ?? null,
    status: record.status,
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
  versao: true,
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
      const activeItems = await transaction.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        SELECT id FROM item WHERE id IN (${Prisma.join(goals.map((goal) => Prisma.sql`${goal.itemId}::uuid`))}) AND ativo = true ORDER BY id ASC FOR UPDATE
      `)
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

export async function findCampaignDetail(id: string) {
  return prisma.$transaction(async (transaction) => {
    const record = await transaction.campanha.findUnique({
      where: { id },
      select: campaignSelection,
    })
    if (!record) return null

    const receivedItems = await transaction.doacaoItem.groupBy({
      by: ['itemId'],
      where: {
        quantidadeRecebida: { gt: 0 },
        doacao: { campanhaId: id, efetivadaEm: { not: null } },
      },
      _sum: { quantidadeRecebida: true },
    })

    return {
      campaign: toCampaign(record),
      receivedByItem: Object.fromEntries(receivedItems.map((item) => [
        item.itemId,
        item._sum.quantidadeRecebida?.toString() ?? '0',
      ])),
    }
  }, { isolationLevel: 'RepeatableRead' })
}

export async function listCampaigns(options: {
  publicOnly: boolean
  page: number
  limit: number
  today: Date
  categoryId?: string
  status?: CampaignStatus
  search?: string
}): Promise<{
  campaigns: Campaign[]
  total: number
  receivedByCampaign: Record<string, Record<string, string>>
  summary?: AdminCampaignSummary
}> {
  const trimmedSearch = options.search?.trim()
  const where: Prisma.CampanhaWhereInput = options.publicOnly
    ? {
      status: 'ATIVA',
      inicioEm: { lte: options.today },
      OR: [{ encerraEm: null }, { encerraEm: { gte: options.today } }],
      ...(options.categoryId ? {
        metas: { some: { item: { categoriaId: options.categoryId } } },
      } : {}),
    }
    : {
      ...(options.status ? { status: options.status } : {}),
      ...(trimmedSearch ? {
        OR: [
          { titulo: { contains: trimmedSearch, mode: 'insensitive' } },
          { descricao: { contains: trimmedSearch, mode: 'insensitive' } },
          { metas: { some: { item: { nome: { contains: trimmedSearch, mode: 'insensitive' } } } } },
          { metas: { some: { item: { categoria: { nome: { contains: trimmedSearch, mode: 'insensitive' } } } } } },
        ],
      } : {}),
    }

  return prisma.$transaction(async (transaction) => {
    const records = await transaction.campanha.findMany({
      where,
      select: campaignSelection,
      orderBy: options.publicOnly
        ? [{ inicioEm: 'desc' }, { criadoEm: 'desc' }, { id: 'desc' }]
        : [{ criadoEm: 'desc' }, { id: 'desc' }],
      skip: (options.page - 1) * options.limit,
      take: options.limit,
    })
    const total = await transaction.campanha.count({ where })
    let summary: AdminCampaignSummary | undefined
    if (!options.publicOnly) {
      const statusRows = await transaction.campanha.groupBy({
        by: ['status'],
        _count: { _all: true },
      })
      const urgentLimitDate = new Date(options.today.getTime() + URGENT_DEADLINE_DAYS * DAY_IN_MS)
      const urgent = await transaction.campanha.count({
        where: {
          status: 'ATIVA',
          encerraEm: {
            gte: options.today,
            lte: urgentLimitDate,
          },
        },
      })
      const countsByStatus = new Map(statusRows.map((row) => [row.status, row._count._all]))
      const active = countsByStatus.get('ATIVA') ?? 0
      const draft = countsByStatus.get('RASCUNHO') ?? 0
      const closed = countsByStatus.get('ENCERRADA') ?? 0
      summary = {
        total: active + draft + closed,
        active,
        draft,
        closed,
        urgent,
      }
    }
    const receivedByCampaign: Record<string, Record<string, string>> = {}
    if (records.length > 0) {
      const received = await transaction.$queryRaw<Array<{ campaignId: string; itemId: string; quantity: Prisma.Decimal }>>(Prisma.sql`
        SELECT d.campanha_id AS "campaignId", di.item_id AS "itemId", SUM(di.quantidade_recebida) AS quantity
        FROM doacao_item di
        JOIN doacao d ON d.id = di.doacao_id
        WHERE d.campanha_id IN (${Prisma.join(records.map((record) => Prisma.sql`${record.id}::uuid`))})
          AND d.efetivada_em IS NOT NULL
          AND di.quantidade_recebida > 0
        GROUP BY d.campanha_id, di.item_id
      `)
      for (const row of received) {
        receivedByCampaign[row.campaignId] ??= {}
        receivedByCampaign[row.campaignId]![row.itemId] = row.quantity.toString()
      }
    }

    return {
      campaigns: records.map(toCampaign),
      total,
      receivedByCampaign,
      ...(summary ? { summary } : {}),
    }
  }, { isolationLevel: 'RepeatableRead' })
}

export async function listActiveCampaignCategories(): Promise<Array<{ id: string; name: string }>> {
  const categories = await prisma.categoria.findMany({
    where: { itens: { some: { ativo: true } } },
    select: { id: true, nome: true },
    orderBy: { nome: 'asc' },
  })
  return categories.map((category) => ({ id: category.id, name: category.nome }))
}

export async function listActiveCampaignItems(): Promise<Array<{ id: string; name: string; unit: string; categoryId: string; categoryName: string }>> {
  const items = await prisma.item.findMany({
    where: { ativo: true },
    select: { id: true, nome: true, unidadeMedida: true, categoriaId: true, categoria: { select: { nome: true } } },
    orderBy: [{ categoria: { nome: 'asc' } }, { nome: 'asc' }, { id: 'asc' }],
  })
  return items.map((item) => ({ id: item.id, name: item.nome, unit: item.unidadeMedida, categoryId: item.categoriaId, categoryName: item.categoria.nome }))
}

export async function updateCampaign(id: string, input: Partial<CampaignInput>, expectedVersion: number, administratorId: string): Promise<Campaign | null> {
  return prisma.$transaction(async (transaction) => {
    const existing = await transaction.campanha.findUnique({
      where: { id },
      select: { status: true, versao: true, titulo: true, descricao: true, fotoUrl: true, inicioEm: true, encerraEm: true, metas: { select: { itemId: true } } },
    })
    if (!existing) return null
    if (existing.status === 'ENCERRADA') {
      throw new CampaignConflictError('Campanhas encerradas não podem ser editadas.', 'CAMPANHA_ENCERRADA')
    }
    if (existing.versao !== expectedVersion) {
      throw new CampaignConflictError('A campanha foi alterada desde a última leitura. Recarregue os dados e tente novamente.', 'EDICAO_CONCORRENTE')
    }
    if (existing.status === 'RASCUNHO' && input.status === 'ATIVA' && existing.metas.length === 0) {
      throw new CampaignConflictError('Inclua ao menos um item antes de publicar a campanha.', 'METAS_OBRIGATORIAS')
    }
    if (existing.status === 'RASCUNHO' && input.status === 'ATIVA') {
      const activeItems = await transaction.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        SELECT id FROM item WHERE id IN (${Prisma.join(existing.metas.map((goal) => Prisma.sql`${goal.itemId}::uuid`))}) AND ativo = true ORDER BY id ASC FOR UPDATE
      `)
      if (activeItems.length !== existing.metas.length) throw new CampaignGoalItemError()
    }

    const updatedCount = await transaction.campanha.updateMany({
      where: { id, versao: expectedVersion },
      data: {
        ...(input.title !== undefined ? { titulo: input.title.trim() } : {}),
        ...(input.description !== undefined ? { descricao: input.description.trim() } : {}),
        ...(input.photoUrl !== undefined ? { fotoUrl: input.photoUrl?.trim() || null } : {}),
        ...(input.startsAt !== undefined ? { inicioEm: input.startsAt } : {}),
        ...(input.endsAt !== undefined ? { encerraEm: input.endsAt } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        versao: { increment: 1 },
      },
    })
    if (updatedCount.count === 0) {
      throw new CampaignConflictError('A campanha foi alterada por outra operação. Recarregue os dados e tente novamente.', 'EDICAO_CONCORRENTE')
    }
    const updated = await transaction.campanha.findUniqueOrThrow({ where: { id }, select: campaignSelection })
    await transaction.auditoriaCampanha.create({
      data: {
        administradorId: administratorId,
        campanhaIdSnapshot: id,
        acao: 'EDICAO',
        resultado: 'SUCESSO',
        detalhes: {
          campos: Object.keys(input),
          antes: toCampaignAuditSnapshot(existing),
          depois: toCampaignAuditSnapshot(updated),
          versaoAnterior: existing.versao,
          versaoNova: updated.versao,
        },
      },
    })
    return toCampaign(updated)
  }, { isolationLevel: 'Serializable' })
}

export async function replaceCampaign(
  id: string,
  administratorId: string,
  expectedVersion: number,
  input: CampaignReplacementInput,
): Promise<Campaign | null> {
  return prisma.$transaction(async (transaction) => {
    const existing = await transaction.campanha.findUnique({ where: { id }, select: campaignSelection })
    if (!existing) return null
    if (existing.versao !== expectedVersion) {
      throw new CampaignConflictError('A campanha foi alterada desde a última leitura. Recarregue os dados e tente novamente.', 'EDICAO_CONCORRENTE')
    }
    if (existing.status === 'ENCERRADA') {
      throw new CampaignConflictError('Campanhas encerradas não podem ser editadas.', 'CAMPANHA_ENCERRADA')
    }
    if (existing.status === 'ATIVA' && input.goals.length === 0) {
      throw new CampaignConflictError('Campanhas ativas precisam manter ao menos uma meta.', 'METAS_OBRIGATORIAS')
    }

    const activeItems = input.goals.length > 0
      ? await transaction.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        SELECT id FROM item WHERE id IN (${Prisma.join(input.goals.map((goal) => Prisma.sql`${goal.itemId}::uuid`))}) AND ativo = true ORDER BY id ASC FOR UPDATE
      `)
      : []
    if (activeItems.length !== input.goals.length) throw new CampaignGoalItemError()

    const receivedItems = await transaction.doacaoItem.findMany({
      where: {
        doacao: { campanhaId: id, efetivadaEm: { not: null } },
        quantidadeRecebida: { gt: 0 },
      },
      select: { itemId: true },
      distinct: ['itemId'],
    })
    const requestedItemIds = new Set(input.goals.map((goal) => goal.itemId))
    if (receivedItems.some((received) => !requestedItemIds.has(received.itemId))) {
      throw new CampaignConflictError(
        'Metas com recebimentos confirmados não podem ser removidas ou substituídas.',
        'META_VINCULADA',
      )
    }

    const update = await transaction.campanha.updateMany({
      where: { id, versao: expectedVersion },
      data: {
        titulo: input.title,
        descricao: input.description,
        fotoUrl: input.photoUrl,
        inicioEm: input.startsAt,
        encerraEm: input.endsAt,
        versao: { increment: 1 },
      },
    })
    if (update.count === 0) {
      throw new CampaignConflictError('A campanha foi alterada por outra operação. Recarregue os dados e tente novamente.', 'EDICAO_CONCORRENTE')
    }

    if (input.goals.length === 0) {
      await transaction.campanhaItem.deleteMany({ where: { campanhaId: id } })
    } else {
      await transaction.campanhaItem.deleteMany({
        where: { campanhaId: id, itemId: { notIn: input.goals.map((goal) => goal.itemId) } },
      })
      for (const goal of input.goals) {
        await transaction.campanhaItem.upsert({
          where: { campanhaId_itemId: { campanhaId: id, itemId: goal.itemId } },
          update: { quantidadeMeta: goal.targetQuantity },
          create: { campanhaId: id, itemId: goal.itemId, quantidadeMeta: goal.targetQuantity },
        })
      }
    }

    await transaction.auditoriaCampanha.create({
      data: {
        administradorId: administratorId,
        campanhaIdSnapshot: id,
        acao: 'EDICAO',
        resultado: 'SUCESSO',
        detalhes: {
          antes: {
            titulo: existing.titulo,
            descricao: existing.descricao,
            inicioEm: existing.inicioEm.toISOString().slice(0, 10),
            encerraEm: existing.encerraEm?.toISOString().slice(0, 10) ?? null,
            fotoUrl: existing.fotoUrl,
            metas: existing.metas.map((goal) => ({ itemId: goal.itemId, quantidadeMeta: goal.quantidadeMeta.toString() })),
          },
          depois: {
            titulo: input.title,
            descricao: input.description,
            inicioEm: input.startsAt.toISOString().slice(0, 10),
            encerraEm: input.endsAt?.toISOString().slice(0, 10) ?? null,
            fotoUrl: input.photoUrl,
            metas: input.goals,
          },
        },
      },
    })

    const updated = await transaction.campanha.findUnique({ where: { id }, select: campaignSelection })
    return updated ? toCampaign(updated) : null
  }, { isolationLevel: 'Serializable' })
}

export async function deleteCampaign(id: string, administratorId: string): Promise<boolean> {
  try {
    return await prisma.$transaction(async (transaction) => {
      const existing = await transaction.campanha.findUnique({
        where: { id },
        select: { id: true, titulo: true, versao: true },
      })
      if (!existing) return false

      if (await transaction.doacao.count({ where: { campanhaId: id } }) > 0) {
        throw new CampaignConflictError(
          'A campanha possui doações ou agendamentos vinculados e não pode ser excluída.',
          'CAMPANHA_VINCULADA',
        )
      }

      await transaction.auditoriaCampanha.create({
        data: {
          administradorId: administratorId,
          campanhaIdSnapshot: id,
          acao: 'EXCLUSAO',
          resultado: 'SUCESSO',
          detalhes: { titulo: existing.titulo },
        },
      })
      const result = await transaction.campanha.deleteMany({ where: { id, versao: existing.versao } })
      if (result.count === 0) {
        throw new CampaignConflictError(
          'A campanha foi alterada por outra operação. Recarregue os dados e tente novamente.',
          'EDICAO_CONCORRENTE',
        )
      }
      return true
    }, { isolationLevel: 'Serializable' })
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && String(error.code) === 'P2003') {
      throw new CampaignConflictError(
        'A campanha possui doações ou agendamentos vinculados e não pode ser excluída.',
        'CAMPANHA_VINCULADA',
      )
    }
    if (typeof error === 'object' && error !== null && 'code' in error && String(error.code) === 'P2034') {
      throw new CampaignConflictError(
        'A campanha mudou durante a exclusão. Recarregue os dados e tente novamente.',
        'EDICAO_CONCORRENTE',
      )
    }
    throw error
  }
}
