import {
  createCampaign as persistCampaign,
  deleteCampaign as removeCampaign,
  findCampaignById,
  findCampaignDetail as findCampaignDetailRecord,
  listActiveCampaignCategories,
  listActiveCampaignItems,
  listCampaigns as findCampaigns,
  replaceCampaign as persistCampaignReplacement,
  updateCampaign as persistCampaignUpdate,
} from '../repositories/campaign.repository.js'
import type { AdminCampaignSummary, Campaign, CampaignInput, CampaignReplacementInput, CampaignStatus } from '../types/campaign.js'
import { isCampaignStatus } from '../types/campaign.js'
import { CampaignConflictError, CampaignNotFoundError, CampaignValidationError } from '../errors/campaign.errors.js'
import { getBusinessDate } from '../utils/business-date.js'
import { Prisma } from '../generated/prisma-client/client.ts'
import type { CampaignDetailRecord, PublicCampaignDetail } from '../types/campaign.js'
export { CampaignConflictError, CampaignNotFoundError, CampaignValidationError } from '../errors/campaign.errors.js'

export type CampaignRepository = {
  createCampaign: (administratorId: string, input: CampaignInput) => Promise<Campaign>
  deleteCampaign: (id: string, administratorId: string) => Promise<boolean>
  findCampaignById: (id: string) => Promise<Campaign | null>
  findCampaignDetail: (id: string) => Promise<CampaignDetailRecord | null>
  listCampaigns: (options: {
    publicOnly: boolean
    page: number
    limit: number
    today: Date
    categoryId?: string
    status?: CampaignStatus
    search?: string
  }) => Promise<{
    campaigns: Campaign[]
    total: number
    receivedByCampaign?: Record<string, Record<string, string>>
    summary?: AdminCampaignSummary
  }>
  listActiveCategories: () => Promise<Array<{ id: string; name: string }>>
  listActiveItems: () => Promise<Array<{ id: string; name: string; unit: string; categoryId: string; categoryName: string }>>
  updateCampaign: (id: string, input: Partial<CampaignInput>, expectedVersion: number, administratorId: string) => Promise<Campaign | null>
  replaceCampaign: (id: string, administratorId: string, expectedVersion: number, input: CampaignReplacementInput) => Promise<Campaign | null>
}

const defaultRepository: CampaignRepository = {
  createCampaign: persistCampaign,
  deleteCampaign: removeCampaign,
  findCampaignById,
  findCampaignDetail: findCampaignDetailRecord,
  listCampaigns: findCampaigns,
  listActiveCategories: listActiveCampaignCategories,
  listActiveItems: listActiveCampaignItems,
  updateCampaign: persistCampaignUpdate,
  replaceCampaign: persistCampaignReplacement,
}

function validateCampaignInput(input: Partial<CampaignInput>, partial: boolean): void {
  if (!partial || input.title !== undefined) {
    if (typeof input.title !== 'string' || input.title.trim().length === 0 || input.title.trim().length > 255) {
      throw new CampaignValidationError('Informe um título com até 255 caracteres.')
    }
  }

  if (!partial || input.description !== undefined) {
    if (typeof input.description !== 'string' || input.description.trim().length === 0 || input.description.trim().length > 10_000) {
      throw new CampaignValidationError('Informe uma descrição com até 10.000 caracteres.')
    }
  }

  if (input.photoUrl !== undefined && input.photoUrl !== null) {
    if (typeof input.photoUrl !== 'string' || input.photoUrl.length > 2048) {
      throw new CampaignValidationError('Informe uma URL de imagem válida com até 2048 caracteres.')
    }
    try {
      const url = new URL(input.photoUrl)
      if (url.protocol !== 'https:' && url.protocol !== 'http:') {
        throw new Error('Protocolo inválido')
      }
    } catch {
      throw new CampaignValidationError('Informe uma URL de imagem HTTP ou HTTPS válida.')
    }
  }

  if ((!partial || input.startsAt !== undefined) && !(input.startsAt instanceof Date && Number.isFinite(input.startsAt.getTime()))) {
    throw new CampaignValidationError('Informe uma data de início válida.')
  }
  if (input.endsAt !== undefined && input.endsAt !== null && !(input.endsAt instanceof Date && Number.isFinite(input.endsAt.getTime()))) {
    throw new CampaignValidationError('Informe uma data de encerramento válida.')
  }

  if (input.status !== undefined && !isCampaignStatus(input.status)) {
    throw new CampaignValidationError('Informe um status de campanha válido.')
  }

  if (input.goals !== undefined) {
    if (!Array.isArray(input.goals)) {
      throw new CampaignValidationError('Informe uma lista válida de metas.')
    }
    const itemIds = new Set<string>()
    for (const goal of input.goals) {
      if (!goal || typeof goal.itemId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(goal.itemId)) {
        throw new CampaignValidationError('Cada meta deve informar um item válido.')
      }
      const normalizedItemId = goal.itemId.toLowerCase()
      if (itemIds.has(normalizedItemId)) {
        throw new CampaignValidationError('Não é permitido repetir o mesmo item nas metas.')
      }
      itemIds.add(normalizedItemId)
      if (typeof goal.targetQuantity !== 'string' || !/^(?:0|[1-9]\d{0,8})(?:\.\d{1,3})?$/.test(goal.targetQuantity)) {
        throw new CampaignValidationError('A quantidade da meta deve ser positiva, com até 9 dígitos inteiros e 3 decimais.')
      }
      if (!/[1-9]/.test(goal.targetQuantity)) {
        throw new CampaignValidationError('A quantidade da meta deve ser maior que zero.')
      }
    }
  }

  if (input.startsAt instanceof Date && input.endsAt instanceof Date && input.endsAt < input.startsAt) {
    throw new CampaignValidationError('A data de encerramento deve ser igual ou posterior à data de início.')
  }
}

function normalizeInput(input: CampaignInput): CampaignInput {
  return {
    ...input,
    title: input.title.trim(),
    description: input.description.trim(),
    photoUrl: input.photoUrl?.trim() || null,
    status: input.status ?? 'RASCUNHO',
    goals: input.goals?.map((goal) => ({
      itemId: goal.itemId.toLowerCase(),
      targetQuantity: goal.targetQuantity.trim(),
    })) ?? [],
  }
}

export async function createCampaign(
  administratorId: string,
  input: CampaignInput,
  repository: CampaignRepository = defaultRepository,
): Promise<Campaign> {
  validateCampaignInput(input, false)
  if (input.status !== undefined && input.status !== 'RASCUNHO') {
    throw new CampaignValidationError('Uma campanha deve ser criada como rascunho.')
  }
  const normalized = normalizeInput(input)
  return repository.createCampaign(administratorId, normalized)
}

export async function listCampaigns(
  options: {
    publicOnly?: boolean
    page?: number
    limit?: number
    today?: Date
    categoryId?: string
    status?: CampaignStatus
    search?: string
  } = {},
  repository: CampaignRepository = defaultRepository,
): Promise<{
  campaigns: Campaign[]
  total: number
  progressById?: Record<string, number | null>
  summary?: AdminCampaignSummary
}> {
  const page = options.page ?? 1
  const limit = options.limit ?? 20
  if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new CampaignValidationError('A paginação deve usar página positiva e limite entre 1 e 100.')
  }
  if (!Number.isSafeInteger((page - 1) * limit)) {
    throw new CampaignValidationError('A página solicitada excede o limite suportado.')
  }
  if (options.search !== undefined && options.search.trim().length > 120) {
    throw new CampaignValidationError('O termo de busca deve ter no máximo 120 caracteres.')
  }

  const result = await repository.listCampaigns({
    publicOnly: options.publicOnly ?? false,
    page,
    limit,
    today: options.today ?? getBusinessDate(),
    ...(options.publicOnly && options.categoryId ? { categoryId: options.categoryId } : {}),
    ...(!options.publicOnly && options.status ? { status: options.status } : {}),
    ...(!options.publicOnly && options.search?.trim() ? { search: options.search.trim() } : {}),
  })
  const progressById = Object.fromEntries(result.campaigns.map((campaign) => {
    if (campaign.goals.length === 0) return [campaign.id, null]
    const received = result.receivedByCampaign?.[campaign.id] ?? {}
    const totalPercentage = campaign.goals.reduce((sum, goal) => {
      const target = new Prisma.Decimal(goal.targetQuantity)
      const quantity = new Prisma.Decimal(received[goal.itemId] ?? '0')
      if (!target.isFinite() || !target.gt(0) || !quantity.isFinite() || quantity.lt(0)) {
        throw new Error('Os dados de progresso da campanha são inválidos.')
      }
      return sum + Math.min(100, quantity.div(target).mul(100).toDecimalPlaces(2).toNumber())
    }, 0)
    return [campaign.id, Math.round(totalPercentage / campaign.goals.length)]
  })) as Record<string, number | null>
  return { ...result, progressById }
}

export async function listPublicCampaignCategories(
  repository: Pick<CampaignRepository, 'listActiveCategories'> = defaultRepository,
): Promise<Array<{ id: string; name: string }>> {
  return repository.listActiveCategories()
}

export async function listAdminCampaignItems(
  repository: Pick<CampaignRepository, 'listActiveItems'> = defaultRepository,
) {
  return repository.listActiveItems()
}

export async function getCampaign(
  id: string,
  publicOnly = false,
  repository: CampaignRepository = defaultRepository,
): Promise<Campaign> {
  const campaign = await repository.findCampaignById(id)
  const today = getBusinessDate()
  if (
    !campaign
    || (publicOnly && (
      campaign.status !== 'ATIVA'
      || campaign.startsAt > today
      || (campaign.endsAt !== null && campaign.endsAt < today)
    ))
  ) {
    throw new CampaignNotFoundError()
  }
  return campaign
}

export async function getPublicCampaignDetail(
  id: string,
  repository: CampaignRepository = defaultRepository,
): Promise<PublicCampaignDetail> {
  const detail = await repository.findCampaignDetail(id)
  const today = getBusinessDate()
  const campaign = detail?.campaign
  if (
    !campaign
    || campaign.status !== 'ATIVA'
    || campaign.startsAt > today
    || (campaign.endsAt !== null && campaign.endsAt < today)
  ) {
    throw new CampaignNotFoundError()
  }

  const items = campaign.goals.map((goal) => {
    const target = new Prisma.Decimal(goal.targetQuantity)
    const receivedQuantity = detail.receivedByItem[goal.itemId] ?? '0'
    const received = new Prisma.Decimal(receivedQuantity)
    if (!target.isFinite() || !target.gt(0) || !received.isFinite() || received.lt(0)) {
      throw new Error('Os dados de progresso da campanha são inválidos.')
    }
    const percentage = received.div(target).mul(100).toDecimalPlaces(2).toNumber()
    if (!Number.isFinite(percentage) || percentage < 0) {
      throw new Error('O percentual de progresso da campanha é inválido.')
    }
    return {
      itemId: goal.itemId,
      name: goal.itemName,
      unit: goal.unit,
      targetQuantity: goal.targetQuantity,
      receivedQuantity,
      percentage,
    }
  })
  return { campaign, items }
}

export async function updateCampaign(
  id: string,
  input: Partial<CampaignInput>,
  expectedVersion: number,
  repository: CampaignRepository = defaultRepository,
  administratorId = '',
): Promise<Campaign> {
  if (Object.keys(input).length === 0) {
    throw new CampaignValidationError('Informe ao menos um campo para atualizar.')
  }
  if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1) {
    throw new CampaignValidationError('Informe a versão atual da campanha no cabeçalho If-Match.')
  }
  const existing = await repository.findCampaignById(id)
  if (!existing) {
    throw new CampaignNotFoundError()
  }
  if (existing.status === 'ENCERRADA') {
    throw new CampaignConflictError('Campanhas encerradas não podem ser editadas.', 'CAMPANHA_ENCERRADA')
  }
  if (existing.version !== expectedVersion) {
    throw new CampaignConflictError('A campanha foi alterada desde a última leitura. Recarregue os dados e tente novamente.', 'EDICAO_CONCORRENTE')
  }
  const merged: CampaignInput = {
    title: input.title ?? existing.title,
    description: input.description ?? existing.description,
    photoUrl: input.photoUrl !== undefined ? input.photoUrl : existing.photoUrl,
    startsAt: input.startsAt ?? existing.startsAt,
    endsAt: input.endsAt !== undefined ? input.endsAt : existing.endsAt,
    status: input.status ?? existing.status,
  }
  validateCampaignInput(merged, false)
  if (
    input.status !== undefined
    && input.status !== existing.status
    && !(existing.status === 'RASCUNHO' && ['ATIVA', 'ENCERRADA'].includes(input.status))
    && !(existing.status === 'ATIVA' && input.status === 'ENCERRADA')
  ) {
    throw new CampaignValidationError('A transição de status da campanha não é permitida.')
  }
  if (existing.status === 'RASCUNHO' && input.status === 'ATIVA' && existing.goals.length === 0) {
    throw new CampaignConflictError('Inclua ao menos um item antes de publicar a campanha.', 'METAS_OBRIGATORIAS')
  }
  const normalizedUpdate: Partial<CampaignInput> = {
    ...input,
    ...(input.title !== undefined ? { title: input.title.trim() } : {}),
    ...(input.description !== undefined ? { description: input.description.trim() } : {}),
    ...(input.photoUrl !== undefined ? { photoUrl: input.photoUrl?.trim() || null } : {}),
  }
  const campaign = await repository.updateCampaign(id, normalizedUpdate, expectedVersion, administratorId)
  if (!campaign) {
    throw new CampaignNotFoundError()
  }
  return campaign
}

export async function replaceCampaign(
  id: string,
  administratorId: string,
  expectedVersion: number,
  input: CampaignReplacementInput,
  repository: CampaignRepository = defaultRepository,
): Promise<Campaign> {
  validateCampaignInput(input, false)
  const existing = await repository.findCampaignById(id)
  if (!existing) throw new CampaignNotFoundError()
  if (existing.status === 'ENCERRADA') {
    throw new CampaignConflictError('Campanhas encerradas não podem ser editadas.', 'CAMPANHA_ENCERRADA')
  }
  if (existing.status === 'ATIVA' && input.goals.length === 0) {
    throw new CampaignConflictError('Campanhas ativas precisam manter ao menos uma meta.', 'METAS_OBRIGATORIAS')
  }

  const normalized: CampaignReplacementInput = {
    ...input,
    title: input.title.trim(),
    description: input.description.trim(),
    photoUrl: input.photoUrl?.trim() || null,
    goals: input.goals.map((goal) => ({
      itemId: goal.itemId.toLowerCase(),
      targetQuantity: goal.targetQuantity.trim(),
    })),
  }
  if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1) {
    throw new CampaignValidationError('Informe a versão atual da campanha no cabeçalho If-Match.')
  }
  const campaign = await repository.replaceCampaign(id, administratorId, expectedVersion, normalized)
  if (!campaign) throw new CampaignNotFoundError()
  return campaign
}

export async function deleteCampaign(
  id: string,
  administratorId: string,
  repository: CampaignRepository = defaultRepository,
): Promise<void> {
  if (!await repository.deleteCampaign(id, administratorId)) {
    throw new CampaignNotFoundError()
  }
}
