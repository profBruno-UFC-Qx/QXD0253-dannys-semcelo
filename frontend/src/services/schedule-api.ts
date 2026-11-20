import type { CreateSchedulePayload, CreatedSchedule, ScheduleAddress, ScheduleShift } from '../types/schedule'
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
  if (!isRecord(value) || !['id', 'doacaoId', 'campanhaId', 'doadorId', 'status', 'dataColeta', 'criadoEm'].every((key) => typeof value[key] === 'string') || (value.turno !== 'MANHA' && value.turno !== 'TARDE')) return null
  if (value.observacoes !== null && typeof value.observacoes !== 'string') return null
  if (!scheduleStatuses.includes(value.status as string) || !isCivilDate(value.dataColeta)) return null
  const address = parseAddress(value.endereco)
  if (!address || !Array.isArray(value.itens)) return null
  const items = value.itens.map((item) => {
    if (!isRecord(item) || ['itemId', 'nome', 'unidadeMedida', 'quantidadePrevista', 'quantidadeRecebida'].some((key) => typeof item[key] !== 'string')) return null
    if (!isQuantity(item.quantidadePrevista, false) || !isQuantity(item.quantidadeRecebida, true)) return null
    return { itemId: item.itemId as string, name: item.nome as string, unit: item.unidadeMedida as string, expectedQuantity: item.quantidadePrevista as string, receivedQuantity: item.quantidadeRecebida as string }
  })
  if (items.some((item) => item === null)) return null
  return { id: value.id as string, donationId: value.doacaoId as string, campaignId: value.campanhaId as string, donorId: value.doadorId as string, status: value.status as string, collectionDate: value.dataColeta as string, shift: value.turno as ScheduleShift, notes: value.observacoes as string | null, address, items: items as NonNullable<(typeof items)[number]>[], createdAt: value.criadoEm as string }
}
export async function createSchedule(token: string, input: CreateSchedulePayload): Promise<CreatedSchedule> {
  const response = await fetch('/api/agendamentos', { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(input) })
  let body: unknown
  try { body = await response.json() } catch { throw new Error('Resposta inválida da API de agendamentos.') }
  if (!response.ok) {
    const record = isRecord(body) ? body : {}
    throw new ScheduleApiError(typeof record.erro === 'string' ? record.erro : 'Não foi possível criar o agendamento.', response.status, typeof record.codigo === 'string' ? record.codigo : undefined)
  }
  const schedule = isRecord(body) ? parseSchedule(body.agendamento) : null
  if (!schedule) throw new Error('Resposta inválida da API de agendamentos.')
  return schedule
}
