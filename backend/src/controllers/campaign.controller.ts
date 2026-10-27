import type { RequestHandler } from 'express'
import {
  CampaignNotFoundError,
  CampaignValidationError,
  createCampaign,
  deleteCampaign,
  getCampaign,
  listCampaigns,
  updateCampaign,
} from '../services/campaign.service.js'
import { CampaignGoalItemError } from '../errors/campaign.errors.js'
import { isCampaignStatus, type Campaign, type CampaignInput, type CampaignGoalInput } from '../types/campaign.js'

export type CampaignOperations = {
  create: typeof createCampaign
  delete: typeof deleteCampaign
  get: typeof getCampaign
  list: typeof listCampaigns
  update: typeof updateCampaign
}

const defaultOperations: CampaignOperations = {
  create: createCampaign,
  delete: deleteCampaign,
  get: getCampaign,
  list: listCampaigns,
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
    metas: campaign.goals.map((goal) => ({
      itemId: goal.itemId,
      itemNome: goal.itemName,
      unidadeMedida: goal.unit,
      quantidadeMeta: goal.targetQuantity,
    })),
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
  if (error instanceof CampaignGoalItemError) {
    response.status(400).json({ erro: error.message })
    return
  }
  if (typeof error === 'object' && error !== null && 'code' in error
    && ['P2002', 'P2003', 'P2025'].includes(String(error.code))) {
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
    if (page === null || limit === null) {
      response.status(400).json({ erro: 'Informe parâmetros de paginação válidos.' })
      return
    }
    const result = await operations.list({ publicOnly: true, page, limit })
    response.status(200).json({
      campanhas: result.campaigns.map(toPublicCampaign),
      pagina: page,
      limite: limit,
      total: result.total,
    })
  })
}

export function createPublicCampaignDetailHandler(operations = defaultOperations): RequestHandler {
  return handleAsync(async (request, response) => {
    const campaign = await operations.get(routeId(request), true)
    response.status(200).json({ campanha: toPublicCampaign(campaign) })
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
    if (page === null || limit === null) {
      response.status(400).json({ erro: 'Informe parâmetros de paginação válidos.' })
      return
    }
    const result = await operations.list({ page, limit })
    response.status(200).json({
      campanhas: result.campaigns.map(toPublicCampaign),
      pagina: page,
      limite: limit,
      total: result.total,
    })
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
    response.status(201).json({ campanha: toAdminCampaign(campaign) })
  })
}

export function createAdminCampaignUpdateHandler(operations = defaultOperations): RequestHandler {
  return handleAsync(async (request, response) => {
    const input = parseCampaignInput(request.body, true)
    if (!input) {
      response.status(400).json({ erro: 'Informe campos válidos para atualizar a campanha.' })
      return
    }
    const campaign = await operations.update(routeId(request), input)
    response.status(200).json({ campanha: toPublicCampaign(campaign) })
  })
}

export function createAdminCampaignDeleteHandler(operations = defaultOperations): RequestHandler {
  return handleAsync(async (request, response) => {
    await operations.delete(routeId(request))
    response.status(204).end()
  })
}
