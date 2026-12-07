import type { RequestHandler } from 'express'
import {
  CampaignConflictError,
  CampaignNotFoundError,
  CampaignValidationError,
  createCampaign,
  deleteCampaign,
  getCampaign,
  listAdminCampaignItems,
  listCampaigns,
  listPublicCampaignCategories,
  getPublicCampaignDetail,
  replaceCampaign,
  updateCampaign,
} from '../services/campaign.service.js'
import { CampaignGoalItemError } from '../errors/campaign.errors.js'
import {
  isCampaignStatus,
  type AdminCampaignSummary,
  type Campaign,
  type CampaignInput,
  type CampaignGoalInput,
  type CampaignReplacementInput,
} from '../types/campaign.js'

export type CampaignOperations = {
  create: typeof createCampaign
  delete: typeof deleteCampaign
  getPublicDetail: typeof getPublicCampaignDetail
  getAdminCampaign: typeof getCampaign
  list: typeof listCampaigns
  listCategories: typeof listPublicCampaignCategories
  listItems: typeof listAdminCampaignItems
  replace: typeof replaceCampaign
  update: typeof updateCampaign
}

const defaultOperations: CampaignOperations = {
  create: createCampaign,
  delete: deleteCampaign,
  getPublicDetail: getPublicCampaignDetail,
  getAdminCampaign: getCampaign,
  list: listCampaigns,
  listCategories: listPublicCampaignCategories,
  listItems: listAdminCampaignItems,
  replace: replaceCampaign,
  update: updateCampaign,
}

function toPublicCampaign(campaign: Campaign) {
  return {
    id: campaign.id,
    titulo: campaign.title,
    descricao: campaign.description,
    fotoUrl: campaign.photoUrl,
    inicioEm: campaign.startsAt.toISOString().slice(0, 10),
    encerraEm: campaign.endsAt?.toISOString().slice(0, 10) ?? null,
    status: campaign.status,
    criadoEm: campaign.createdAt,
  }
}

function toAdminCampaign(campaign: Campaign) {
  return {
    ...toPublicCampaign(campaign),
    administradorId: campaign.administratorId,
    versao: campaign.version,
    metas: campaign.goals.map((goal) => ({
      itemId: goal.itemId,
      itemNome: goal.itemName,
      unidadeMedida: goal.unit,
      quantidadeMeta: goal.targetQuantity,
    })),
  }
}

function toAdminCampaignSummary(summary: AdminCampaignSummary) {
  return {
    total: summary.total,
    ativas: summary.active,
    rascunhos: summary.draft,
    encerradas: summary.closed,
    prazosProximos: summary.urgent,
  }
}

function parseDate(value: unknown): Date | undefined | false {
  if (value === undefined) return undefined
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? date : false
}

function parseCampaignInput(value: unknown, partial: boolean): CampaignInput | Partial<CampaignInput> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  const body = value as Record<string, unknown>
  const allowedFields = new Set(['titulo', 'descricao', 'fotoUrl', 'inicioEm', 'encerraEm', 'status'])
  if (!partial) allowedFields.add('metas')
  if (Object.keys(body).some((field) => !allowedFields.has(field))) return null

  const startsAt = parseDate(body.inicioEm)
  const endsAt = body.encerraEm === null ? null : parseDate(body.encerraEm)
  if (startsAt === false || endsAt === false) return null
  if (body.fotoUrl !== undefined && body.fotoUrl !== null && typeof body.fotoUrl !== 'string') return null
  if (body.titulo !== undefined && typeof body.titulo !== 'string') return null
  if (body.descricao !== undefined && typeof body.descricao !== 'string') return null
  if (body.status !== undefined && !isCampaignStatus(body.status)) return null
  let goals: CampaignGoalInput[] | undefined
  if (body.metas !== undefined) {
    if (partial || !Array.isArray(body.metas)) return null
    goals = []
    for (const value of body.metas) {
      if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
      const goal = value as Record<string, unknown>
      if (Object.keys(goal).some((field) => !['itemId', 'quantidadeMeta'].includes(field))) return null
      if (typeof goal.itemId !== 'string' || typeof goal.quantidadeMeta !== 'string') return null
      goals.push({ itemId: goal.itemId, targetQuantity: goal.quantidadeMeta })
    }
  }
  if (!partial && (body.titulo === undefined || body.descricao === undefined || startsAt === undefined)) return null

  return {
    ...(body.titulo !== undefined ? { title: body.titulo as string } : {}),
    ...(body.descricao !== undefined ? { description: body.descricao as string } : {}),
    ...(body.fotoUrl !== undefined ? { photoUrl: body.fotoUrl as string | null } : {}),
    ...(startsAt !== undefined ? { startsAt } : {}),
    ...(endsAt !== undefined ? { endsAt } : {}),
    ...(body.status !== undefined ? { status: body.status as CampaignInput['status'] } : {}),
    ...(goals !== undefined ? { goals } : {}),
  }
}

function parseCampaignReplacementInput(value: unknown): CampaignReplacementInput | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  const body = value as Record<string, unknown>
  const requiredFields = ['titulo', 'descricao', 'inicioEm', 'encerraEm', 'fotoUrl', 'metas']
  const allowedFields = new Set(requiredFields)
  if (Object.keys(body).some((field) => !allowedFields.has(field))) return null
  if (requiredFields.some((field) => !Object.hasOwn(body, field))) return null
  const parsed = parseCampaignInput(body, false)
  if (
    !parsed
    || typeof parsed.title !== 'string'
    || typeof parsed.description !== 'string'
    || !(parsed.startsAt instanceof Date)
    || !parsed.goals
  ) return null
  return {
    title: parsed.title,
    description: parsed.description,
    startsAt: parsed.startsAt,
    endsAt: parsed.endsAt ?? null,
    photoUrl: parsed.photoUrl ?? null,
    goals: parsed.goals,
  }
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
}

function parseIfMatch(value: string | undefined): number | null {
  if (!value) return null
  const match = /^"([1-9]\d*)"$/.exec(value)
  if (!match) return null
  const version = Number(match[1])
  return Number.isSafeInteger(version) ? version : null
}

function parsePagination(value: unknown, fallback: number): number | null {
  if (value === undefined) return fallback
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return null
  const parsed = Number(value)
  return Number.isSafeInteger(parsed) ? parsed : null
}

function routeId(request: Parameters<RequestHandler>[0]): string {
  const id = request.params.id
  return Array.isArray(id) ? (id[0] ?? '') : (id ?? '')
}

function sendCampaignError(error: unknown, response: Parameters<RequestHandler>[1]): void {
  if (error instanceof CampaignValidationError) {
    response.status(400).json({ erro: error.message })
    return
  }
  if (error instanceof CampaignNotFoundError) {
    response.status(404).json({ erro: error.message })
    return
  }
  if (error instanceof CampaignConflictError) {
    response.status(409).json({ erro: error.message, codigo: error.code })
    return
  }
  if (error instanceof CampaignGoalItemError) {
    response.status(400).json({ erro: error.message })
    return
  }
  if (typeof error === 'object' && error !== null && 'code' in error
    && String(error.code) === 'P2034') {
    response.status(409).json({
      erro: 'A campanha foi alterada por outra operação. Recarregue os dados e tente novamente.',
      codigo: 'EDICAO_CONCORRENTE',
    })
    return
  }
  if (typeof error === 'object' && error !== null && 'code' in error
    && String(error.code) === 'P2002') {
    response.status(409).json({ erro: 'A alteração conflita com um vínculo existente.', codigo: 'CONFLITO_CAMPANHA' })
    return
  }
  if (typeof error === 'object' && error !== null && 'code' in error
    && ['P2003', 'P2025'].includes(String(error.code))) {
    response.status(400).json({ erro: 'Os dados da campanha ou de suas metas não atendem às regras de integridade.' })
    return
  }
  response.status(500).json({ erro: 'Não foi possível concluir a operação da campanha.' })
}

function handleAsync(
  operation: (request: Parameters<RequestHandler>[0], response: Parameters<RequestHandler>[1]) => Promise<void>,
): RequestHandler {
  return async (request, response) => {
    try {
      await operation(request, response)
    } catch (error) {
      sendCampaignError(error, response)
    }
  }
}

export function createPublicCampaignListHandler(operations = defaultOperations): RequestHandler {
  return handleAsync(async (request, response) => {
    const page = parsePagination(request.query.page, 1)
    const limit = parsePagination(request.query.limit, 20)
    const categoryValue = request.query.categoriaId
    const categoryId = categoryValue === undefined ? undefined : categoryValue
    if (
      page === null
      || limit === null
      || page < 1
      || limit < 1
      || limit > 100
      || !Number.isSafeInteger((page - 1) * limit)
      || (categoryId !== undefined && (typeof categoryId !== 'string' || !isUuid(categoryId)))
    ) {
      response.status(400).json({ erro: 'Informe parâmetros de paginação válidos.' })
      return
    }
    const result = await operations.list({
      publicOnly: true,
      page,
      limit,
      ...(typeof categoryId === 'string' ? { categoryId } : {}),
    })
    response.status(200).json({
      campanhas: result.campaigns.map((campaign) => ({
        ...toPublicCampaign(campaign),
        progressoMedio: result.progressById?.[campaign.id] ?? null,
      })),
      pagina: page,
      limite: limit,
      total: result.total,
      totalPaginas: Math.ceil(result.total / limit),
    })
  })
}

export function createPublicCampaignCategoriesHandler(operations = defaultOperations): RequestHandler {
  return handleAsync(async (_request, response) => {
    const categories = await operations.listCategories()
    response.status(200).json({ categorias: categories.map((category) => ({ id: category.id, nome: category.name })) })
  })
}

export function createPublicCampaignDetailHandler(operations = defaultOperations): RequestHandler {
  return handleAsync(async (request, response) => {
    const id = routeId(request)
    if (!isUuid(id)) {
      response.status(404).json({ erro: 'Campanha não encontrada.' })
      return
    }
    const detail = await operations.getPublicDetail(id)
    response.status(200).json({
      campanha: {
        ...toPublicCampaign(detail.campaign),
        itens: detail.items.map((item) => ({
          itemId: item.itemId,
          nome: item.name,
          unidadeMedida: item.unit,
          quantidadeMeta: item.targetQuantity,
          quantidadeRecebida: item.receivedQuantity,
          percentual: item.percentage,
        })),
      },
    })
  })
}

export function createAdminCampaignListHandler(operations = defaultOperations): RequestHandler {
  return handleAsync(async (request, response) => {
    if (!request.user) {
      response.status(401).json({ erro: 'Autenticação obrigatória.' })
      return
    }
    const page = parsePagination(request.query.page, 1)
    const limit = parsePagination(request.query.limit, 20)
    const rawStatus = request.query.status
    const rawSearch = request.query.busca
    if (
      page === null
      || limit === null
      || (rawStatus !== undefined && (typeof rawStatus !== 'string' || !isCampaignStatus(rawStatus)))
      || (rawSearch !== undefined && typeof rawSearch !== 'string')
    ) {
      response.status(400).json({ erro: 'Informe parâmetros de paginação válidos.' })
      return
    }
    const result = await operations.list({
      page,
      limit,
      ...(rawStatus ? { status: rawStatus } : {}),
      ...(rawSearch?.trim() ? { search: rawSearch.trim() } : {}),
    })
    const summary: AdminCampaignSummary = result.summary ?? {
      total: result.total,
      active: result.campaigns.filter((campaign) => campaign.status === 'ATIVA').length,
      draft: result.campaigns.filter((campaign) => campaign.status === 'RASCUNHO').length,
      closed: result.campaigns.filter((campaign) => campaign.status === 'ENCERRADA').length,
      urgent: 0,
    }
    response.status(200).json({
      campanhas: result.campaigns.map((campaign) => ({
        ...toAdminCampaign(campaign),
        progressoMedio: result.progressById?.[campaign.id] ?? null,
      })),
      resumo: toAdminCampaignSummary(summary),
      pagina: page,
      limite: limit,
      total: result.total,
      totalPaginas: Math.ceil(result.total / limit),
    })
  })
}

export function createAdminCampaignDetailHandler(operations = defaultOperations): RequestHandler {
  return handleAsync(async (request, response) => {
    if (!request.user) {
      response.status(401).json({ erro: 'Autenticação obrigatória.' })
      return
    }
    const id = routeId(request)
    if (!isUuid(id)) {
      response.status(404).json({ erro: 'Campanha não encontrada.' })
      return
    }
    const campaign = await operations.getAdminCampaign(id)
    response.status(200).json({ campanha: toAdminCampaign(campaign) })
  })
}

export function createAdminCampaignItemsHandler(operations = defaultOperations): RequestHandler {
  return handleAsync(async (request, response) => {
    if (!request.user) {
      response.status(401).json({ erro: 'Autenticação obrigatória.' })
      return
    }
    const items = await operations.listItems()
    response.status(200).json({ itens: items.map((item) => ({
      id: item.id, nome: item.name, unidadeMedida: item.unit, categoriaId: item.categoryId, categoriaNome: item.categoryName,
    })) })
  })
}

export function createAdminCampaignCreateHandler(operations = defaultOperations): RequestHandler {
  return handleAsync(async (request, response) => {
    if (!request.user) {
      response.status(401).json({ erro: 'Autenticação obrigatória.' })
      return
    }
    const input = parseCampaignInput(request.body, false)
    if (!input) {
      const hasGoals = typeof request.body === 'object'
        && request.body !== null
        && !Array.isArray(request.body)
        && 'metas' in request.body
      response.status(400).json({
        erro: hasGoals
          ? 'Metas deve ser uma lista de objetos com itemId e quantidadeMeta válidos.'
          : 'Informe título, descrição e data de início válidos, sem campos não permitidos.',
      })
      return
    }
    const campaign = await operations.create(request.user.id, input as CampaignInput)
    response.set('ETag', `"${campaign.version}"`)
    response.status(201).json({ campanha: toAdminCampaign(campaign) })
  })
}

export function createAdminCampaignUpdateHandler(operations = defaultOperations): RequestHandler {
  return handleAsync(async (request, response) => {
    const id = routeId(request)
    if (!isUuid(id)) {
      response.status(400).json({ erro: 'Informe um UUID válido para a campanha.' })
      return
    }
    const expectedVersion = parseIfMatch(request.get('If-Match'))
    if (expectedVersion === null) {
      response.status(400).json({ erro: 'Informe a versão atual da campanha no cabeçalho If-Match.' })
      return
    }
    const input = parseCampaignInput(request.body, true)
    if (!input) {
      response.status(400).json({ erro: 'Informe campos válidos para atualizar a campanha.' })
      return
    }
    if (!request.user) {
      response.status(401).json({ erro: 'Autenticação obrigatória.' })
      return
    }
    const campaign = await operations.update(id, input, expectedVersion, undefined, request.user.id)
    response.set('ETag', `"${campaign.version}"`)
    response.status(200).json({ campanha: toAdminCampaign(campaign) })
  })
}

export function createAdminCampaignReplaceHandler(operations = defaultOperations): RequestHandler {
  return handleAsync(async (request, response) => {
    if (!request.user) {
      response.status(401).json({ erro: 'Autenticação obrigatória.' })
      return
    }
    const id = routeId(request)
    if (!isUuid(id)) {
      response.status(400).json({ erro: 'Informe um UUID válido para a campanha.' })
      return
    }
    const input = parseCampaignReplacementInput(request.body)
    if (!input) {
      response.status(400).json({ erro: 'Envie todos os campos editáveis da campanha e uma lista válida de metas.' })
      return
    }
    const expectedVersion = parseIfMatch(request.get('If-Match'))
    if (expectedVersion === null) {
      response.status(400).json({ erro: 'Informe a versão atual da campanha no cabeçalho If-Match.' })
      return
    }
    const campaign = await operations.replace(id, request.user.id, expectedVersion, input)
    response.set('ETag', `"${campaign.version}"`)
    response.status(200).json({ campanha: toAdminCampaign(campaign) })
  })
}

export function createAdminCampaignDeleteHandler(operations = defaultOperations): RequestHandler {
  return handleAsync(async (request, response) => {
    if (!request.user) {
      response.status(401).json({ erro: 'Autenticação obrigatória.' })
      return
    }
    const id = routeId(request)
    if (!isUuid(id)) {
      response.status(400).json({ erro: 'Informe um UUID válido para a campanha.' })
      return
    }
    await operations.delete(id, request.user.id)
    response.status(204).end()
  })
}
