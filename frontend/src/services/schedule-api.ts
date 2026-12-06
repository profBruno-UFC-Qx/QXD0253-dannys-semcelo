import { httpFetch as fetch } from './http-client'
import { keyForPendingOperation, completePendingOperation } from './idempotency-key'
import type { CreateSchedulePayload, CreatedSchedule, ScheduleAddress, ScheduleShift, ScheduleStatus, SchedulePage, OperationalScheduleStatus } from '../types/schedule'
import { ScheduleApiError } from '../types/schedule'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

const scheduleStatuses = ['PENDENTE', 'CONFIRMADO', 'EM_ROTA', 'COLETADO', 'CONCLUIDO', 'CANCELADO', 'RECUSADO']
const quantityPattern = /^(?:0|[1-9]\d{0,8})(?:\.\d{1,3})?$/

function isCivilDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function isQuantity(value: unknown, allowZero: boolean): value is string {
  return typeof value === 'string'
    && quantityPattern.test(value)
    && (allowZero ? Number(value) >= 0 : Number(value) > 0)
}
function parseAddress(value: unknown): ScheduleAddress | null {
  if (!isRecord(value) || ['rua', 'bairro', 'cidade', 'uf', 'cep'].some((key) => typeof value[key] !== 'string')) return null
  if (['numero', 'complemento', 'pontoReferencia'].some((key) => value[key] !== null && typeof value[key] !== 'string')) return null
  return { street: value.rua as string, number: value.numero as string | null, complement: value.complemento as string | null, district: value.bairro as string, city: value.cidade as string, state: value.uf as string, zipCode: value.cep as string, reference: value.pontoReferencia as string | null }
}
function parseSchedule(value: unknown): CreatedSchedule | null {
  if (!isRecord(value) || !['id', 'doacaoId', 'doadorId', 'status', 'criadoEm'].every((key) => typeof value[key] === 'string') || (value.turno !== null && value.turno !== 'MANHA' && value.turno !== 'TARDE')) return null
  if (value.observacoes !== null && typeof value.observacoes !== 'string') return null
  if (!scheduleStatuses.includes(value.status as string) || (value.dataColeta !== null && !isCivilDate(value.dataColeta)) || (value.campanhaId !== null && typeof value.campanhaId !== 'string')) return null
  if (value.campanha !== null && value.campanha !== undefined && (!isRecord(value.campanha) || typeof value.campanha.id !== 'string' || typeof value.campanha.titulo !== 'string')) return null
  if (value.doador != null && (!isRecord(value.doador) || typeof value.doador.id !== 'string' || typeof value.doador.nome !== 'string' || typeof value.doador.email !== 'string' || (value.doador.telefone !== null && typeof value.doador.telefone !== 'string'))) return null
  const address = parseAddress(value.endereco)
  if ((value.endereco !== null && !address) || !Array.isArray(value.itens)) return null
  const items = value.itens.map((item) => {
    if (!isRecord(item) || ['itemId', 'nome', 'unidadeMedida', 'quantidadePrevista', 'quantidadeRecebida'].some((key) => typeof item[key] !== 'string')) return null
    if (!isQuantity(item.quantidadePrevista, false) || !isQuantity(item.quantidadeRecebida, true)) return null
    return { itemId: item.itemId as string, name: item.nome as string, unit: item.unidadeMedida as string, expectedQuantity: item.quantidadePrevista as string, receivedQuantity: item.quantidadeRecebida as string }
  })
  if (items.some((item) => item === null)) return null
  return { ...(isRecord(value.doador) ? { donor: { id: value.doador.id as string, name: value.doador.nome as string, email: value.doador.email as string, phone: value.doador.telefone as string | null } } : {}), id: value.id as string, donationId: value.doacaoId as string, campaignId: value.campanhaId as string | null, campaign: isRecord(value.campanha) ? { id: value.campanha.id as string, title: value.campanha.titulo as string } : null, donorId: value.doadorId as string, status: value.status as ScheduleStatus, collectionDate: value.dataColeta as string | null, shift: value.turno as ScheduleShift | null, notes: value.observacoes as string | null, address, items: items as NonNullable<(typeof items)[number]>[], createdAt: value.criadoEm as string }
}
export async function createSchedule(token: string, input: CreateSchedulePayload): Promise<CreatedSchedule> {
  const requestBody = JSON.stringify(input)
  const [fingerprint, key] = keyForPendingOperation('schedule-create', token, requestBody)
  const response = await fetch('/api/agendamentos', { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'Idempotency-Key': key }, body: requestBody })
  let body: unknown
  if (!response.ok) {
    if (response.status < 500) completePendingOperation(fingerprint)
    try { body = await response.json() } catch { body = null }
    const record = isRecord(body) ? body : {}
    throw new ScheduleApiError(typeof record.erro === 'string' ? record.erro : 'Não foi possível criar o agendamento.', response.status, typeof record.codigo === 'string' ? record.codigo : undefined)
  }
  try { body = await response.json() } catch { throw new Error('Resposta inválida da API de agendamentos.') }
  const schedule = isRecord(body) ? parseSchedule(body.agendamento) : null
  if (!schedule || !schedule.collectionDate || !schedule.shift || !schedule.address) throw new Error('Resposta inválida da API de agendamentos.')
  completePendingOperation(fingerprint)
  return schedule
}

async function scheduleRequest(token: string, path: string, method: string, input?: unknown): Promise<unknown> {
  const response = await fetch(path, { method, headers: { Authorization: `Bearer ${token}`, ...(input !== undefined ? { 'Content-Type': 'application/json' } : {}) }, ...(input !== undefined ? { body: JSON.stringify(input) } : {}) })
  let body: unknown
  if (!response.ok) {
    try { body = await response.json() } catch { body = null }
    const record = isRecord(body) ? body : {}
    throw new ScheduleApiError(typeof record.erro === 'string' ? record.erro : 'Não foi possível concluir a operação.', response.status, typeof record.codigo === 'string' ? record.codigo : undefined)
  }
  try { body = await response.json() } catch { throw new ScheduleApiError('Resposta inválida da API de agendamentos.', response.status) }
  return body
}
export async function listSchedules(token: string, options: { status?: ScheduleStatus; campaignId?: string; search?: string; page?: number; limit?: number } = {}): Promise<SchedulePage> {
  const params = new URLSearchParams({ page: String(options.page ?? 1), limit: String(options.limit ?? 20) })
  if (options.status) params.set('status', options.status)
  if (options.campaignId) params.set('campanhaId', options.campaignId)
  if (options.search?.trim()) params.set('busca', options.search.trim())
  const body = await scheduleRequest(token, `/api/agendamentos?${params}`, 'GET')
  if (!isRecord(body) || !Array.isArray(body.agendamentos) || !Number.isSafeInteger(body.pagina) || !Number.isSafeInteger(body.limite) || !Number.isSafeInteger(body.total) || !Number.isSafeInteger(body.totalPaginas)) throw new Error('Resposta inválida da API de agendamentos.')
  const schedules = body.agendamentos.map(parseSchedule)
  if (schedules.some((schedule) => !schedule)) throw new Error('Resposta inválida da API de agendamentos.')
  return { schedules: schedules as CreatedSchedule[], page: body.pagina as number, limit: body.limite as number, total: body.total as number, totalPages: body.totalPaginas as number }
}
export async function cancelSchedule(token: string, scheduleId: string): Promise<CreatedSchedule> {
  const body = await scheduleRequest(token, `/api/agendamentos/${encodeURIComponent(scheduleId)}`, 'DELETE')
  const schedule = isRecord(body) ? parseSchedule(body.agendamento) : null
  if (!schedule || schedule.status !== 'CANCELADO') throw new Error('Resposta inválida da API de agendamentos.')
  return schedule
}

export async function listScheduleCampaignOptions(token: string): Promise<Array<{ id: string; title: string }>> {
  const campaigns: Array<{ id: string; title: string }> = []
  let page = 1
  let totalPages = 1
  do {
    const body = await scheduleRequest(token, `/api/agendamentos/campanhas?page=${page}&limit=100`, 'GET')
    if (!isRecord(body) || !Array.isArray(body.campanhas) || body.pagina !== page
      || !Number.isSafeInteger(body.totalPaginas) || (body.totalPaginas as number) < 0) {
      throw new Error('Resposta inválida das campanhas de agendamentos.')
    }
    for (const campaign of body.campanhas) {
      if (!isRecord(campaign) || typeof campaign.id !== 'string' || typeof campaign.titulo !== 'string') {
        throw new Error('Resposta inválida das campanhas de agendamentos.')
      }
      campaigns.push({ id: campaign.id, title: campaign.titulo })
    }
    totalPages = body.totalPaginas as number
    page += 1
  } while (page <= totalPages)
  return campaigns
}

export async function updateScheduleStatus(token: string, scheduleId: string, input: { status: OperationalScheduleStatus; itens?: Array<{ itemId: string; quantidadeRecebida: string }>; observacoes?: string | null }): Promise<CreatedSchedule> {
  const body = await scheduleRequest(token, `/api/agendamentos/${encodeURIComponent(scheduleId)}/status`, 'PATCH', input)
  const schedule = isRecord(body) ? parseSchedule(body.agendamento) : null
  if (!schedule) throw new Error('Resposta inválida da API de agendamentos.')
  return schedule
}

export async function exportScheduleReport(token: string, options: { status?: ScheduleStatus; campaignId?: string; search?: string }): Promise<Blob> {
  const params = new URLSearchParams()
  if (options.status) params.set('status', options.status)
  if (options.campaignId) params.set('campanhaId', options.campaignId)
  if (options.search?.trim()) params.set('busca', options.search.trim())
  const response = await fetch(`/api/agendamentos/relatorio?${params}`, { headers: { Authorization: `Bearer ${token}` } })
  if (!response.ok) throw new ScheduleApiError('Não foi possível exportar o relatório. Tente novamente.', response.status)
  return response.blob()
}
