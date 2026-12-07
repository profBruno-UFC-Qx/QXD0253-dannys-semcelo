import { httpFetch as fetch } from './http-client'
import {
  campaignStatuses,
  type Campaign,
  type AdminCampaign,
  type AdminCampaignItem,
  type AdminCampaignPage,
  type AdminCampaignSummary,
  type CampaignCategory,
  type CampaignDetail,
  type CampaignDetailItem,
  type CampaignInput,
  type CampaignPage,
  type CampaignStatus,
} from '../types/campaign'

export class CampaignApiError extends Error {
  readonly status: number
  readonly code?: string

  constructor(message: string, status: number, code?: string) {
    super(message)
    this.name = 'CampaignApiError'
    this.status = status
    this.code = code
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isCampaignStatus(value: unknown): value is CampaignStatus {
  return typeof value === 'string' && campaignStatuses.some((status) => status === value)
}

function parseCampaign(value: unknown): Campaign | null {
  if (!isRecord(value)) return null
  if (
    typeof value.id !== 'string'
    || typeof value.titulo !== 'string'
    || typeof value.descricao !== 'string'
    || !(typeof value.fotoUrl === 'string' || value.fotoUrl === null)
    || typeof value.inicioEm !== 'string'
    || !(typeof value.encerraEm === 'string' || value.encerraEm === null)
    || !isCampaignStatus(value.status)
    || typeof value.criadoEm !== 'string'
  ) {
    return null
  }

  return {
    id: value.id,
    title: value.titulo,
    description: value.descricao,
    photoUrl: value.fotoUrl,
    startsAt: value.inicioEm,
    endsAt: value.encerraEm,
    status: value.status,
    createdAt: value.criadoEm,
  }
}

async function readError(response: Response): Promise<CampaignApiError> {
  try {
    const body: unknown = await response.json()
    if (isRecord(body) && typeof body.erro === 'string') {
      return new CampaignApiError(body.erro, response.status, typeof body.codigo === 'string' ? body.codigo : undefined)
    }
  } catch {
    // Keep a safe fallback when the API response is not JSON.
  }
  return new CampaignApiError('Não foi possível concluir a operação da campanha.', response.status)
}

async function sendRequest(path: string, token?: string, init: RequestInit = {}): Promise<unknown> {
  if (token !== undefined && token.length === 0) {
    throw new Error('Sessão administrativa inválida.')
  }
  const requestInit = { ...init }
  if (token !== undefined || init.headers !== undefined) {
    const headers = { ...(init.headers as Record<string, string> | undefined) }
    if (token !== undefined) headers.Authorization = `Bearer ${token}`
    requestInit.headers = headers
  }
  const response = Object.keys(requestInit).length === 0
    ? await fetch(path)
    : await fetch(path, requestInit)
  if (!response.ok) throw await readError(response)
  if (response.status === 204) return null
  try {
    return await response.json()
  } catch {
    throw new Error('Resposta inválida da API de campanhas.')
  }
}

function parseCampaigns(value: unknown): Campaign[] {
  if (!isRecord(value) || !Array.isArray(value.campanhas)) {
    throw new Error('Resposta inválida da API de campanhas.')
  }
  const campaigns = value.campanhas.map(parseCampaign)
  if (campaigns.some((campaign) => campaign === null)) {
    throw new Error('Resposta inválida da API de campanhas.')
  }
  return campaigns as Campaign[]
}

function parseCampaignPage(value: unknown): CampaignPage {
  if (
    !isRecord(value)
    || !Array.isArray(value.campanhas)
    || !Number.isSafeInteger(value.pagina)
    || !Number.isSafeInteger(value.limite)
    || !Number.isSafeInteger(value.total)
    || !Number.isSafeInteger(value.totalPaginas)
    || (value.pagina as number) < 1
    || (value.limite as number) < 1
    || (value.limite as number) > 100
    || (value.total as number) < 0
    || (value.totalPaginas as number) !== Math.ceil((value.total as number) / (value.limite as number))
    || value.campanhas.length > (value.limite as number)
  ) {
    throw new Error('Resposta inválida da API de campanhas.')
  }
  const progressById: Record<string, number | null> = {}
  for (const record of value.campanhas) {
    if (!isRecord(record) || typeof record.id !== 'string'
      || !(record.progressoMedio === null || (typeof record.progressoMedio === 'number'
        && Number.isInteger(record.progressoMedio) && record.progressoMedio >= 0 && record.progressoMedio <= 100))) {
      throw new Error('Resposta inválida da API de campanhas.')
    }
    progressById[record.id] = record.progressoMedio
  }
  return {
    campaigns: parseCampaigns(value),
    progressById,
    page: value.pagina as number,
    limit: value.limite as number,
    total: value.total as number,
    totalPages: value.totalPaginas as number,
  }
}

function parseCampaignCategories(value: unknown): CampaignCategory[] {
  if (!isRecord(value) || !Array.isArray(value.categorias)) {
    throw new Error('Resposta inválida do catálogo de categorias.')
  }
  const categories = value.categorias.map((category): CampaignCategory | null => {
    if (!isRecord(category) || typeof category.id !== 'string' || typeof category.nome !== 'string') return null
    return { id: category.id, name: category.nome }
  })
  if (categories.some((category) => category === null)) throw new Error('Resposta inválida do catálogo de categorias.')
  return categories as CampaignCategory[]
}

function parseAdminCampaign(value: unknown): AdminCampaign | null {
  if (!isRecord(value)) return null
  const campaign = parseCampaign(value)
  if (!campaign || typeof value.administradorId !== 'string' || !Number.isSafeInteger(value.versao) || (value.versao as number) < 1 || !Array.isArray(value.metas)) return null
  const goals = value.metas.map((goal): AdminCampaign['goals'][number] | null => {
    if (!isRecord(goal) || typeof goal.itemId !== 'string' || typeof goal.itemNome !== 'string' || typeof goal.unidadeMedida !== 'string' || typeof goal.quantidadeMeta !== 'string' || !/^(?:0|[1-9]\d{0,8})(?:\.\d{1,3})?$/.test(goal.quantidadeMeta) || Number(goal.quantidadeMeta) <= 0) return null
    return { itemId: goal.itemId, itemName: goal.itemNome, unit: goal.unidadeMedida, targetQuantity: goal.quantidadeMeta }
  })
  if (goals.some((goal) => goal === null) || new Set(goals.map((goal) => goal?.itemId)).size !== goals.length) return null
  return { ...campaign, administratorId: value.administradorId, version: value.versao as number, goals: goals as AdminCampaign['goals'] }
}

function isNonNegativeSafeInteger(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0
}

function parseAdminSummary(value: unknown): AdminCampaignSummary | null {
  if (!isRecord(value)) return null
  if (
    !isNonNegativeSafeInteger(value.total)
    || !isNonNegativeSafeInteger(value.ativas)
    || !isNonNegativeSafeInteger(value.rascunhos)
    || !isNonNegativeSafeInteger(value.encerradas)
    || !isNonNegativeSafeInteger(value.prazosProximos)
  ) {
    return null
  }
  return {
    total: value.total,
    active: value.ativas,
    draft: value.rascunhos,
    closed: value.encerradas,
    urgent: value.prazosProximos,
  }
}

function parseAdminPage(value: unknown): AdminCampaignPage {
  if (!isRecord(value) || !Array.isArray(value.campanhas) || !Number.isSafeInteger(value.pagina) || !Number.isSafeInteger(value.limite) || !Number.isSafeInteger(value.total) || (value.pagina as number) < 1 || (value.limite as number) < 1 || (value.limite as number) > 100 || (value.total as number) < 0 || value.campanhas.length > (value.limite as number)) throw new Error('Resposta inválida da API de campanhas.')
  const summary = parseAdminSummary(value.resumo)
  if (!summary) throw new Error('Resposta inválida da API de campanhas.')
  const campaigns = value.campanhas.map(parseAdminCampaign)
  if (campaigns.some((campaign) => campaign === null)) throw new Error('Resposta inválida da API de campanhas.')
  const progressById: Record<string, number | null> = {}
  for (const record of value.campanhas) {
    if (!isRecord(record) || !(record.progressoMedio === null || (Number.isInteger(record.progressoMedio) && (record.progressoMedio as number) >= 0 && (record.progressoMedio as number) <= 100))) {
      throw new Error('Resposta inválida da API de campanhas.')
    }
    progressById[record.id as string] = record.progressoMedio as number | null
  }
  return {
    campaigns: campaigns as AdminCampaign[],
    summary,
    progressById,
    page: value.pagina as number,
    limit: value.limite as number,
    total: value.total as number,
    totalPages: Math.ceil((value.total as number) / (value.limite as number)),
  }
}

function parseAdminItems(value: unknown): AdminCampaignItem[] {
  if (!isRecord(value) || !Array.isArray(value.itens)) throw new Error('Resposta inválida do catálogo de itens.')
  const items = value.itens.map((item): AdminCampaignItem | null => {
    if (!isRecord(item) || ['id', 'nome', 'unidadeMedida', 'categoriaId', 'categoriaNome'].some((field) => typeof item[field] !== 'string')) return null
    if (item.quantidadeMinima !== undefined && item.quantidadeMinima !== null && typeof item.quantidadeMinima !== 'string') return null
    return { id: item.id as string, name: item.nome as string, unit: item.unidadeMedida as string, categoryId: item.categoriaId as string, categoryName: item.categoriaNome as string, ...(item.quantidadeMinima !== undefined ? { minimumQuantity: item.quantidadeMinima as string | null } : {}) }
  })
  if (items.some((item) => item === null)) throw new Error('Resposta inválida do catálogo de itens.')
  return items as AdminCampaignItem[]
}

function parseCampaignDetail(value: unknown): CampaignDetail | null {
  if (!isRecord(value)) return null
  const campaignRecord = value.campanha
  if (!isRecord(campaignRecord)) return null
  const campaign = parseCampaign(campaignRecord)
  if (!campaign || !Array.isArray(campaignRecord.itens)) return null
  const items = campaignRecord.itens.map((item): CampaignDetailItem | null => {
    if (
      !isRecord(item)
      || typeof item.itemId !== 'string' || item.itemId.trim().length === 0
      || typeof item.nome !== 'string' || item.nome.trim().length === 0
      || typeof item.unidadeMedida !== 'string' || item.unidadeMedida.trim().length === 0
      || typeof item.quantidadeMeta !== 'string'
      || !/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(item.quantidadeMeta)
      || !Number.isFinite(Number(item.quantidadeMeta)) || Number(item.quantidadeMeta) <= 0
      || typeof item.quantidadeRecebida !== 'string'
      || !/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(item.quantidadeRecebida)
      || !Number.isFinite(Number(item.quantidadeRecebida)) || Number(item.quantidadeRecebida) < 0
      || typeof item.percentual !== 'number'
      || !Number.isFinite(item.percentual) || item.percentual < 0
    ) return null
    return {
      itemId: item.itemId,
      name: item.nome,
      unit: item.unidadeMedida,
      targetQuantity: item.quantidadeMeta,
      receivedQuantity: item.quantidadeRecebida,
      percentage: item.percentual,
    }
  })
  if (items.some((item) => item === null)) return null
  return { ...campaign, items: items as CampaignDetailItem[] }
}

function toApiInput(input: Partial<CampaignInput>): Record<string, unknown> {
  return {
    ...(input.title !== undefined ? { titulo: input.title } : {}),
    ...(input.description !== undefined ? { descricao: input.description } : {}),
    ...(input.photoUrl !== undefined ? { fotoUrl: input.photoUrl } : {}),
    ...(input.startsAt !== undefined ? { inicioEm: input.startsAt } : {}),
    ...(input.endsAt !== undefined ? { encerraEm: input.endsAt } : {}),
    ...(input.goals !== undefined ? { metas: input.goals.map((goal) => ({ itemId: goal.itemId, quantidadeMeta: goal.targetQuantity })) } : {}),
  }
}

function requireCampaign(value: unknown): Campaign {
  if (!isRecord(value)) throw new Error('Resposta inválida da API de campanhas.')
  const campaign = parseCampaign(value.campanha)
  if (!campaign) throw new Error('Resposta inválida da API de campanhas.')
  return campaign
}

function requireAdminCampaign(value: unknown): AdminCampaign {
  if (!isRecord(value)) throw new Error('Resposta inválida da API de campanhas.')
  const campaign = parseAdminCampaign(value.campanha)
  if (!campaign) throw new Error('Resposta inválida da API de campanhas.')
  return campaign
}

export async function listPublicCampaigns(page = 1, limit = 20, categoryId?: string): Promise<CampaignPage> {
  const query = new URLSearchParams({ page: String(page), limit: String(limit) })
  if (categoryId) query.set('categoriaId', categoryId)
  return parseCampaignPage(await sendRequest(`/api/campanhas?${query.toString()}`))
}

export async function listPublicCampaignCategories(): Promise<CampaignCategory[]> {
  return parseCampaignCategories(await sendRequest('/api/categorias'))
}

export async function getPublicCampaignDetail(id: string): Promise<CampaignDetail> {
  const detail = parseCampaignDetail(await sendRequest(`/api/campanhas/${encodeURIComponent(id)}`))
  if (!detail) throw new Error('Resposta inválida da API de campanhas.')
  return detail
}

export async function listAdminCampaigns(
  token: string,
  page = 1,
  limit = 20,
  filters?: { status?: CampaignStatus; search?: string },
): Promise<AdminCampaignPage> {
  const query = new URLSearchParams({ page: String(page), limit: String(limit) })
  if (filters?.status) query.set('status', filters.status)
  if (filters?.search?.trim()) query.set('busca', filters.search.trim())
  return parseAdminPage(await sendRequest(`/api/admin/campanhas?${query.toString()}`, token))
}

export async function getAdminCampaign(token: string, id: string): Promise<AdminCampaign> {
  return requireAdminCampaign(await sendRequest(`/api/admin/campanhas/${encodeURIComponent(id)}`, token))
}

export async function listAdminItems(token: string): Promise<AdminCampaignItem[]> {
  return parseAdminItems(await sendRequest('/api/admin/itens', token))
}

export async function listAdminCategories(token: string): Promise<CampaignCategory[]> {
  return parseCampaignCategories(await sendRequest('/api/admin/categorias', token))
}

export async function createAdminCategory(token: string, name: string): Promise<CampaignCategory> {
  const response = await sendRequest('/api/admin/categorias', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ nome: name }),
  })
  if (!isRecord(response) || !isRecord(response.categoria)) throw new Error('Resposta inválida do catálogo de categorias.')
  return parseCampaignCategories({ categorias: [response.categoria] })[0]!
}

export async function createAdminItem(
  token: string,
  input: { name: string; unit: string; categoryId: string; minimumQuantity?: string },
): Promise<AdminCampaignItem> {
  const response = await sendRequest('/api/admin/itens', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ nome: input.name, unidadeMedida: input.unit, categoriaId: input.categoryId, ...(input.minimumQuantity ? { quantidadeMinima: input.minimumQuantity } : {}) }),
  })
  if (!isRecord(response) || !isRecord(response.item)) throw new Error('Resposta inválida do catálogo de itens.')
  return parseAdminItems({ itens: [response.item] })[0]!
}

export async function createLinkedCampaignItem(token: string, expectedVersion: number, input: { campaignId: string; categoryId: string; name: string; unit: string; targetQuantity: string }): Promise<{ item: { id: string; campaignId: string; campaignItemId: string; name: string; unit: string; categoryId: string; targetQuantity: string }; campaignVersion: number }> {
  const response = await sendRequest('/api/itens', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'If-Match': `"${expectedVersion}"` },
    body: JSON.stringify({ campanhaId: input.campaignId, categoriaId: input.categoryId, nome: input.name, unidadeMedida: input.unit, quantidadeMeta: input.targetQuantity }),
  })
  if (!isRecord(response) || !isRecord(response.item) || !Number.isSafeInteger(response.versaoCampanha)) throw new Error('Resposta inválida do cadastro de item da campanha.')
  const item = response.item
  if (['id', 'campanhaId', 'campanhaItemId', 'nome', 'unidadeMedida', 'categoriaId', 'quantidadeMeta'].some((key) => typeof item[key] !== 'string') || typeof item.quantidadeMeta !== 'string' || !/^(?:0|[1-9]\d{0,8})(?:\.\d{1,3})?$/.test(item.quantidadeMeta)) throw new Error('Resposta inválida do cadastro de item da campanha.')
  return { item: { id: item.id as string, campaignId: item.campanhaId as string, campaignItemId: item.campanhaItemId as string, name: item.nome as string, unit: item.unidadeMedida as string, categoryId: item.categoriaId as string, targetQuantity: item.quantidadeMeta }, campaignVersion: response.versaoCampanha as number }
}

export async function createCampaign(token: string, input: CampaignInput): Promise<Campaign> {
  return requireCampaign(await sendRequest('/api/admin/campanhas', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(toApiInput(input)),
  }))
}

export async function replaceCampaign(token: string, id: string, version: number, input: CampaignInput & { photoUrl: string | null; endsAt: string | null; goals: NonNullable<CampaignInput['goals']> }): Promise<AdminCampaign> {
  return requireAdminCampaign(await sendRequest(`/api/admin/campanhas/${encodeURIComponent(id)}`, token, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'If-Match': `"${version}"` },
    body: JSON.stringify(toApiInput(input)),
  }))
}

export async function updateCampaign(
  token: string,
  id: string,
  version: number,
  input: Partial<CampaignInput> & { status?: CampaignStatus },
): Promise<Campaign> {
  return requireCampaign(await sendRequest(`/api/admin/campanhas/${encodeURIComponent(id)}`, token, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', 'If-Match': `"${version}"` },
    body: JSON.stringify({ ...toApiInput(input), ...(input.status ? { status: input.status } : {}) }),
  }))
}

export async function deleteCampaign(token: string, id: string): Promise<void> {
  await sendRequest(`/api/admin/campanhas/${encodeURIComponent(id)}`, token, { method: 'DELETE' })
}
