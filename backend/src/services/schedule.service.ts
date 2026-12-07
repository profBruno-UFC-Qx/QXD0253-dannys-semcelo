import {
  exportSchedules as persistScheduleExport,
  listScheduleCampaigns as findScheduleCampaigns,
  createSchedule as persistSchedule,
  updateScheduleStatus as persistScheduleStatus,
  listSchedules as persistScheduleListing,
  updateDonorSchedule as persistDonorScheduleUpdate,
  cancelDonorSchedule as persistDonorScheduleCancellation,
} from '../repositories/schedule.repository.js'

import {
  ScheduleCampaignNotFoundError,
  ScheduleConflictError,
  ScheduleUnacceptedItemError,
  ScheduleValidationError,
  ScheduleNotFoundError,
  ScheduleTransitionConflictError,
  ScheduleOwnershipError,
} from '../errors/schedule.errors.js'
import { getBusinessDate, isCollectionPeriodPast } from '../utils/business-date.js'
import type {
  CreateScheduleInput,
  ValidatedCreateScheduleInput,
  ScheduleAddress,
  ScheduleItemInput,
  UpdateScheduleStatusInput,
  ScheduleListFilters,
  ScheduleListQuery,
  UpdateDonorScheduleInput,
} from '../types/schedule.js'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const QUANTITY_PATTERN = /^(?:0|[1-9]\d{0,8})(?:\.\d{1,3})?$/
const ADDRESS_FIELDS = ['rua', 'numero', 'complemento', 'bairro', 'cidade', 'uf', 'cep', 'pontoReferencia']

export type ScheduleRepository = {
  createSchedule: typeof persistSchedule
  updateScheduleStatus: typeof persistScheduleStatus
  listSchedules: typeof persistScheduleListing
  updateDonorSchedule: typeof persistDonorScheduleUpdate
  cancelDonorSchedule: typeof persistDonorScheduleCancellation
}
const defaultRepository: ScheduleRepository = {
  createSchedule: persistSchedule,
  updateScheduleStatus: persistScheduleStatus,
  listSchedules: persistScheduleListing,
  updateDonorSchedule: persistDonorScheduleUpdate,
  cancelDonorSchedule: persistDonorScheduleCancellation,
}

function validateItems(items: unknown): ScheduleItemInput[] | undefined {
  if (items === undefined) return undefined
  if (!Array.isArray(items) || items.length === 0) {
    throw new ScheduleValidationError('Informe ao menos um item da doação.')
  }

  const seenIds = new Set<string>()
  return items.map((item: unknown) => {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      throw new ScheduleValidationError('Informe itens válidos sem repetição.')
    }
    const record = item as Record<string, unknown>
    if (Object.keys(record).some((key) => !['itemId', 'quantidadePrevista'].includes(key))) {
      throw new ScheduleValidationError('Informe somente itemId e quantidadePrevista para cada item.')
    }
    if (typeof record.itemId !== 'string' || !UUID_PATTERN.test(record.itemId)) {
      throw new ScheduleValidationError('Informe um identificador de item válido.')
    }
    const normalizedId = record.itemId.toLowerCase()
    if (seenIds.has(normalizedId)) throw new ScheduleValidationError('Não é permitido repetir o mesmo item.')
    seenIds.add(normalizedId)
    if (typeof record.quantidadePrevista !== 'string' && typeof record.quantidadePrevista !== 'number') {
      throw new ScheduleValidationError('Informe uma quantidade válida.')
    }
    const quantityValue = String(record.quantidadePrevista)
    if (!QUANTITY_PATTERN.test(quantityValue) || Number(quantityValue) <= 0) {
      throw new ScheduleValidationError('A quantidade deve ser positiva, com até 9 dígitos inteiros e 3 decimais.')
    }
    return { itemId: normalizedId, quantidadePrevista: quantityValue }
  })
}

function parseCollectionDate(value: unknown): string | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new ScheduleValidationError('Informe uma data de coleta válida, a partir de hoje.')
  }
  const date = new Date(`${value}T00:00:00.000Z`)
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value || date < getBusinessDate()) {
    throw new ScheduleValidationError('Informe uma data de coleta válida, a partir de hoje.')
  }
  return value
}

function optionalString(value: unknown, field: string, maximum: number): string | null {
  if (value === undefined || value === null) return null
  if (typeof value !== 'string' || value.trim().length > maximum) {
    throw new ScheduleValidationError(`Informe ${field} com até ${maximum} caracteres.`)
  }
  return value.trim() || null
}

function parseScheduleAddress(value: unknown, useProfileAddress: boolean | undefined): ScheduleAddress | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new ScheduleValidationError('Informe um endereço de coleta válido.')
  }
  const raw = value as Record<string, unknown>
  if (Object.keys(raw).some((key) => !ADDRESS_FIELDS.includes(key)) || useProfileAddress) {
    throw new ScheduleValidationError('Informe um endereço de coleta válido.')
  }

  const street = optionalString(raw.rua, 'a rua', 255)
  const district = optionalString(raw.bairro, 'o bairro', 100)
  const city = optionalString(raw.cidade, 'a cidade', 100)
  if (!street || !district || !city || typeof raw.uf !== 'string' || typeof raw.cep !== 'string') {
    throw new ScheduleValidationError('Revise os campos obrigatórios do endereço.')
  }
  const state = raw.uf.trim().toUpperCase()
  const zipCode = raw.cep.replace(/\D/g, '')
  const number = optionalString(raw.numero, 'o número', 20)
  const complement = optionalString(raw.complemento, 'o complemento', 255)
  const reference = optionalString(raw.pontoReferencia, 'o ponto de referência', 255)
  if (!/^[A-Z]{2}$/.test(state) || !/^\d{8}$/.test(zipCode)) {
    throw new ScheduleValidationError('Informe UF e CEP válidos.')
  }
  return {
    rua: street,
    numero: number,
    complemento: complement,
    bairro: district,
    cidade: city,
    uf: state,
    cep: zipCode,
    pontoReferencia: reference,
  }
}

export async function createSchedule(
  donorId: string,
  input: CreateScheduleInput,
  repository: ScheduleRepository = defaultRepository,
  idempotencyKey?: string,
) {
  if (!UUID_PATTERN.test(donorId) || !input || typeof input.campanhaId !== 'string' || !UUID_PATTERN.test(input.campanhaId)) {
    throw new ScheduleValidationError('Informe uma campanha válida.')
  }
  if (input.usarEnderecoPerfil !== undefined && typeof input.usarEnderecoPerfil !== 'boolean') {
    throw new ScheduleValidationError('Informe uma opção válida para o endereço do perfil.')
  }
  if (input.turno !== undefined && input.turno !== 'MANHA' && input.turno !== 'TARDE') {
    throw new ScheduleValidationError('Informe um turno válido.')
  }

  const items = validateItems(input.itens)
  const collectionDate = parseCollectionDate(input.dataColeta)
  if (collectionDate && isCollectionPeriodPast(collectionDate, input.turno)) {
    throw new ScheduleValidationError('O período selecionado para esta data já passou. Escolha outro turno ou uma data futura.')
  }
  const address = parseScheduleAddress(input.endereco, input.usarEnderecoPerfil)
  const notes = optionalString(input.observacoes, 'as observações', 1000)
  if (!items?.length) throw new ScheduleValidationError('Informe ao menos um item da doação.')
  if (!collectionDate) throw new ScheduleValidationError('Informe a data da coleta.')
  if (!input.turno) throw new ScheduleValidationError('Informe o turno da coleta.')
  if (!input.usarEnderecoPerfil && !address) {
    throw new ScheduleValidationError('Cadastre um endereço no perfil ou informe um endereço de coleta.')
  }
  const normalizedInput: ValidatedCreateScheduleInput = {
    ...input,
    dataColeta: collectionDate,
    turno: input.turno,
    itens: items,
    endereco: address,
    observacoes: notes,
  }

  const result = await repository.createSchedule(donorId, normalizedInput, idempotencyKey)
  if (result.kind === 'missing') throw new ScheduleCampaignNotFoundError()
  if (result.kind === 'inactive') throw new ScheduleConflictError()
  if (result.kind === 'date-after-campaign') {
    throw new ScheduleValidationError('A data da coleta não pode ultrapassar o encerramento da campanha.')
  }
  if (result.kind === 'bad-items') throw new ScheduleUnacceptedItemError()
  if (result.kind === 'no-address') {
    throw new ScheduleValidationError('Cadastre um endereço no perfil ou informe um endereço de coleta.')
  }
  return result
}

const OPERATIONAL_STATUSES = [
  'CONFIRMADO',
  'EM_ROTA',
  'COLETADO',
  'CONCLUIDO',
  'CANCELADO',
  'RECUSADO',
]

export async function updateScheduleStatus(
  scheduleId: string,
  actorId: string,
  input: UpdateScheduleStatusInput,
  repository: ScheduleRepository = defaultRepository,
) {
  if (!UUID_PATTERN.test(scheduleId) || !UUID_PATTERN.test(actorId)) {
    throw new ScheduleValidationError('Informe identificadores válidos para o agendamento e responsável.')
  }
  if (
    !input
    || typeof input !== 'object'
    || typeof input.status !== 'string'
    || !OPERATIONAL_STATUSES.includes(input.status)
  ) {
    throw new ScheduleValidationError('Informe um status operacional válido.')
  }

  const updateInput: UpdateScheduleStatusInput = {
    status: input.status as UpdateScheduleStatusInput['status'],
  }
  if (input.observacoes !== undefined) {
    if (input.observacoes !== null && typeof input.observacoes !== 'string') {
      throw new ScheduleValidationError('As observações devem ser um texto de até 1000 caracteres.')
    }
    if (typeof input.observacoes === 'string' && input.observacoes.trim().length > 1000) {
      throw new ScheduleValidationError('As observações devem ser um texto de até 1000 caracteres.')
    }
    updateInput.observacoes = typeof input.observacoes === 'string'
      ? input.observacoes.trim()
      : null
  }

  if (input.status === 'CONCLUIDO') {
    if (!Array.isArray(input.itens) || input.itens.length === 0) {
      throw new ScheduleValidationError('Informe as quantidades conferidas de todos os itens.')
    }
    const ids = new Set<string>()
    updateInput.itens = input.itens.map((item) => {
      if (!item || typeof item.itemId !== 'string' || !UUID_PATTERN.test(item.itemId)
        || typeof item.quantidadeRecebida !== 'string' || !QUANTITY_PATTERN.test(item.quantidadeRecebida)
        || ids.has(item.itemId.toLowerCase())) {
        throw new ScheduleValidationError('Informe itens únicos e quantidades recebidas não negativas com até três decimais.')
      }
      ids.add(item.itemId.toLowerCase())
      return { itemId: item.itemId.toLowerCase(), quantidadeRecebida: item.quantidadeRecebida }
    })
  } else if (input.itens !== undefined) {
    throw new ScheduleValidationError('A conferência só pode ser enviada na conclusão.')
  }

  const result = await repository.updateScheduleStatus(scheduleId, actorId, updateInput)
  if (result.kind === 'not-found') throw new ScheduleNotFoundError()
  if (result.kind === 'invalid-transition') throw new ScheduleTransitionConflictError()
  return result
}

function parsePositiveInteger(value: unknown, field: string, fallback: number): number {
  if (value === undefined) return fallback
  if (typeof value !== 'string' && typeof value !== 'number') {
    throw new ScheduleValidationError(`Informe ${field} como um inteiro positivo válido.`)
  }
  if (typeof value === 'string' && !/^[1-9]\d*$/.test(value)) {
    throw new ScheduleValidationError(`Informe ${field} como um inteiro positivo válido.`)
  }
  const parsedValue = typeof value === 'number' ? value : Number(value)
  if (!Number.isSafeInteger(parsedValue) || parsedValue <= 0) {
    throw new ScheduleValidationError(`Informe ${field} como um inteiro positivo válido.`)
  }
  return parsedValue
}

function parseScheduleListFilters(
  actor: { id: string; role: string },
  query: ScheduleListQuery,
) : ScheduleListFilters {
  if (!UUID_PATTERN.test(actor.id)) throw new ScheduleValidationError('Informe um usuário válido.')
  const validStatuses = [
    'PENDENTE', 'CONFIRMADO', 'EM_ROTA', 'COLETADO', 'CONCLUIDO', 'CANCELADO', 'RECUSADO',
  ]
  let status: ScheduleListFilters['status']
  if (query.status !== undefined) {
    if (typeof query.status !== 'string' || !validStatuses.includes(query.status)) {
      throw new ScheduleValidationError('Informe um status de agendamento válido.')
    }
    status = query.status as ScheduleListFilters['status']
  }

  let campaignId: string | undefined
  if (query.campanhaId !== undefined) {
    if (typeof query.campanhaId !== 'string' || !UUID_PATTERN.test(query.campanhaId)) {
      throw new ScheduleValidationError('Informe um identificador de campanha válido.')
    }
    campaignId = query.campanhaId.toLowerCase()
  }

  let search: string | undefined
  if (query.busca !== undefined) {
    if (typeof query.busca !== 'string' || query.busca.trim().length > 100) {
      throw new ScheduleValidationError('A busca deve conter até 100 caracteres.')
    }
    search = query.busca.trim() || undefined
  }

  const page = parsePositiveInteger(query.page, 'page', 1)
  const limit = parsePositiveInteger(query.limit, 'limit', 20)
  if (limit > 100 || !Number.isSafeInteger((page - 1) * limit)) {
    throw new ScheduleValidationError('Informe uma paginação válida (limit máximo: 100).')
  }

  const filters: ScheduleListFilters = {
    donorId: actor.role === 'DOADOR' ? actor.id : undefined,
    status,
    campaignId,
    search,
    page,
    limit,
  }
  return filters
}

export async function listSchedules(
  actor: { id: string; role: string },
  query: ScheduleListQuery,
  repository: ScheduleRepository = defaultRepository,
) {
  const filters = parseScheduleListFilters(actor, query)
  const result = await repository.listSchedules(filters)
  return { ...result, page: filters.page, limit: filters.limit, totalPaginas: Math.ceil(result.total / filters.limit) }
}

export async function exportSchedules(
  actor: { id: string; role: string },
  query: ScheduleListQuery,
  repository = { exportSchedules: persistScheduleExport },
) {
  return repository.exportSchedules(parseScheduleListFilters(actor, query))
}

function mapDonorScheduleResult(result: { kind: string }): void {
  if (result.kind === 'not-found') throw new ScheduleNotFoundError()
  if (result.kind === 'forbidden') throw new ScheduleOwnershipError()
  if (result.kind === 'invalid-transition') throw new ScheduleTransitionConflictError()
  if (result.kind === 'bad-items') throw new ScheduleUnacceptedItemError()
  if (result.kind === 'no-address') {
    throw new ScheduleValidationError('Cadastre um endereço no perfil ou informe um endereço de coleta.')
  }
  if (result.kind === 'date-after-campaign') {
    throw new ScheduleValidationError('A data da coleta não pode ultrapassar o encerramento da campanha.')
  }
  if (result.kind === 'past-period') {
    throw new ScheduleValidationError('O período selecionado para esta data já passou. Escolha outro turno ou uma data futura.')
  }
}

export async function updateDonorSchedule(
  scheduleId: string,
  donorId: string,
  input: UpdateDonorScheduleInput,
  repository: ScheduleRepository = defaultRepository,
) {
  if (!UUID_PATTERN.test(scheduleId) || !UUID_PATTERN.test(donorId)) {
    throw new ScheduleValidationError('Informe identificadores válidos para o agendamento e doador.')
  }
  if (
    !input
    || typeof input !== 'object'
    || Array.isArray(input)
    || Object.keys(input).length === 0
  ) {
    throw new ScheduleValidationError('Informe ao menos um campo para atualizar o agendamento.')
  }
  if (input.status !== undefined && input.status !== 'CANCELADO') {
    throw new ScheduleValidationError('O doador só pode cancelar o agendamento.')
  }
  if (input.turno !== undefined && input.turno !== 'MANHA' && input.turno !== 'TARDE') {
    throw new ScheduleValidationError('Informe um turno válido.')
  }
  if (input.usarEnderecoPerfil !== undefined && typeof input.usarEnderecoPerfil !== 'boolean') {
    throw new ScheduleValidationError('Informe uma opção válida para o endereço do perfil.')
  }

  const updateInput: UpdateDonorScheduleInput = { ...input }
  if (input.dataColeta !== undefined) updateInput.dataColeta = parseCollectionDate(input.dataColeta)
  if (updateInput.dataColeta && isCollectionPeriodPast(updateInput.dataColeta, input.turno)) {
    throw new ScheduleValidationError('O período selecionado para esta data já passou. Escolha outro turno ou uma data futura.')
  }
  if (input.itens !== undefined) updateInput.itens = validateItems(input.itens)
  if (input.endereco !== undefined) {
    updateInput.endereco = parseScheduleAddress(input.endereco, input.usarEnderecoPerfil)
  } else if (input.usarEnderecoPerfil === true) {
    updateInput.endereco = undefined
  }
  if (input.observacoes !== undefined) {
    if (input.observacoes !== null && typeof input.observacoes !== 'string') {
      throw new ScheduleValidationError('As observações devem ser um texto de até 1000 caracteres.')
    }
    if (typeof input.observacoes === 'string' && input.observacoes.trim().length > 1000) {
      throw new ScheduleValidationError('As observações devem ser um texto de até 1000 caracteres.')
    }
    updateInput.observacoes = typeof input.observacoes === 'string'
      ? input.observacoes.trim()
      : null
  }

  const result = await repository.updateDonorSchedule(scheduleId, donorId, updateInput)
  mapDonorScheduleResult(result)
  return result
}

export async function cancelDonorSchedule(
  scheduleId: string,
  donorId: string,
  repository: ScheduleRepository = defaultRepository,
) {
  if (!UUID_PATTERN.test(scheduleId) || !UUID_PATTERN.test(donorId)) {
    throw new ScheduleValidationError('Informe identificadores válidos para o agendamento e doador.')
  }
  const result = await repository.cancelDonorSchedule(scheduleId, donorId)
  mapDonorScheduleResult(result)
  return result
}

export async function listScheduleCampaigns(query: { page?: unknown; limit?: unknown }, repository = { listScheduleCampaigns: findScheduleCampaigns }) {
  const page = parsePositiveInteger(query.page, 'page', 1)
  const limit = parsePositiveInteger(query.limit, 'limit', 100)
  if (limit > 100 || !Number.isSafeInteger((page - 1) * limit)) {
    throw new ScheduleValidationError('Informe uma paginação válida (limit máximo: 100).')
  }
  const result = await repository.listScheduleCampaigns(page, limit)
  return { ...result, page, limit, totalPages: Math.ceil(result.total / limit) }
}
