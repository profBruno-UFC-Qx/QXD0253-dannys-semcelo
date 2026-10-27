import {
  campaignStatuses,
  type Campaign,
  type CampaignCategory,
  type CampaignDetail,
  type CampaignDetailItem,
  type CampaignInput,
  type CampaignPage,
  type CampaignStatus,
} from '../types/campaign'

export class CampaignApiError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'CampaignApiError'
    this.status = status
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
      return new CampaignApiError(body.erro, response.status)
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
  return {
    campaigns: parseCampaigns(value),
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
  }
}

function requireCampaign(value: unknown): Campaign {
  if (!isRecord(value)) throw new Error('Resposta inválida da API de campanhas.')
  const campaign = parseCampaign(value.campanha)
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

export async function listAdminCampaigns(token: string): Promise<Campaign[]> {
  const query = new URLSearchParams({ page: '1', limit: '100' })
  return parseCampaigns(await sendRequest(`/api/admin/campanhas?${query.toString()}`, token))
}

export async function createCampaign(token: string, input: CampaignInput): Promise<Campaign> {
  return requireCampaign(await sendRequest('/api/admin/campanhas', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(toApiInput(input)),
  }))
}

export async function updateCampaign(
  token: string,
  id: string,
  input: Partial<CampaignInput> & { status?: CampaignStatus },
): Promise<Campaign> {
  return requireCampaign(await sendRequest(`/api/admin/campanhas/${encodeURIComponent(id)}`, token, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...toApiInput(input), ...(input.status ? { status: input.status } : {}) }),
  }))
}

export async function deleteCampaign(token: string, id: string): Promise<void> {
  await sendRequest(`/api/admin/campanhas/${encodeURIComponent(id)}`, token, { method: 'DELETE' })
}
