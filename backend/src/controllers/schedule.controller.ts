import { isConcurrentDatabaseError } from '../utils/database-error.js'
import { buildCsv } from '../utils/csv.js'
import { IdempotencyConflictError, IdempotencyValidationError } from '../repositories/idempotency.repository.js'
import type { RequestHandler } from 'express'
import {
  exportSchedules,
  listScheduleCampaigns,
  cancelDonorSchedule,
  createSchedule,
  listSchedules,
  updateDonorSchedule,
  updateScheduleStatus,
} from '../services/schedule.service.js'

import {
  ScheduleCampaignNotFoundError,
  ScheduleConflictError,
  ScheduleUnacceptedItemError,
  ScheduleValidationError,
  ScheduleNotFoundError,
  ScheduleTransitionConflictError,
  ScheduleOwnershipError,
} from '../errors/schedule.errors.js'
import type {
  CreateScheduleInput,
  ScheduleListQuery,
  UpdateDonorScheduleInput,
  UpdateScheduleStatusInput,
} from '../types/schedule.js'

const ALLOWED_FIELDS = [
  'campanhaId',
  'dataColeta',
  'turno',
  'usarEnderecoPerfil',
  'endereco',
  'itens',
  'observacoes',
]
const ALLOWED_LIST_QUERY_FIELDS = ['status', 'campanhaId', 'busca', 'page', 'limit']
const ALLOWED_DONOR_UPDATE_FIELDS = [
  'dataColeta', 'turno', 'usarEnderecoPerfil', 'endereco', 'itens', 'observacoes', 'status',
]

type PublicScheduleSource = {
  agendamento: {
    id: string
    doacaoId: string
    status: string
    dataColeta: Date | null
    turno: string | null
    observacoes: string | null
    criadoEm: Date
    doacao: {
      campanhaId: string | null
      doadorId: string
      doador?: { id: string; nome: string; email: string; telefone: string | null }
      campanha?: { id: string; titulo: string } | null
      itens: Array<{
        itemId: string
        quantidadePrevista: unknown
        quantidadeRecebida?: unknown
        item: { nome: string; unidadeMedida: string }
      }>
    }
    endereco?: {
      logradouro: string
      numero: string | null
      complemento: string | null
      bairro: string
      cidade: string
      uf: string
      cep: string
      pontoReferencia: string | null
    } | null
  }
  endereco?: PublicScheduleSource['agendamento']['endereco']
  campanhaId?: string
  doadorId?: string
}

function toPublicSchedule(scheduleResult: PublicScheduleSource) {
  const appointment = scheduleResult.agendamento
  const address = scheduleResult.endereco ?? appointment.endereco
  return {
    id: appointment.id,
    doacaoId: appointment.doacaoId,
    campanhaId: scheduleResult.campanhaId ?? appointment.doacao.campanhaId,
    doadorId: scheduleResult.doadorId ?? appointment.doacao.doadorId,
    ...(appointment.doacao.doador ? { doador: appointment.doacao.doador } : {}),
    campanha: appointment.doacao.campanha ?? null,
    status: appointment.status,
    dataColeta: appointment.dataColeta?.toISOString().slice(0, 10) ?? null,
    turno: appointment.turno,
    observacoes: appointment.observacoes,
    endereco: address
      ? {
          rua: address.logradouro,
          numero: address.numero,
          complemento: address.complemento,
          bairro: address.bairro,
          cidade: address.cidade,
          uf: address.uf,
          cep: address.cep,
          pontoReferencia: address.pontoReferencia,
        }
      : null,
    itens: appointment.doacao.itens.map((donationItem) => ({
      itemId: donationItem.itemId,
      nome: donationItem.item.nome,
      unidadeMedida: donationItem.item.unidadeMedida,
      quantidadePrevista: String(donationItem.quantidadePrevista),
      quantidadeRecebida: String(donationItem.quantidadeRecebida ?? 0),
    })),
    criadoEm: appointment.criadoEm,
  }
}

export function createScheduleListHandler(operation = listSchedules): RequestHandler {
  return async (request, response) => {
    try {
      if (!request.user) {
        response.status(401).json({ erro: 'Autenticação obrigatória.' })
        return
      }
      const query = request.query
      if (Object.keys(query).some((field) => !ALLOWED_LIST_QUERY_FIELDS.includes(field))) {
        response.status(400).json({ erro: 'Informe somente status, campanhaId, busca, page e limit.' })
        return
      }
      const result = await operation(request.user, query as ScheduleListQuery)
      response.status(200).json({
        agendamentos: result.agendamentos.map((schedule) => toPublicSchedule({
          agendamento: schedule,
        } as unknown as PublicScheduleSource)),
        pagina: result.page,
        limite: result.limit,
        page: result.page,
        limit: result.limit,
        total: result.total,
        totalPaginas: result.totalPaginas,
      })
    } catch (error) {
      if (error instanceof ScheduleValidationError) {
        response.status(400).json({ erro: error.message })
      } else {
        response.status(500).json({ erro: 'Não foi possível listar os agendamentos.' })
      }
    }
  }
}

export function createScheduleStatusUpdateHandler(operation = updateScheduleStatus): RequestHandler {
  return async (request, response) => {
    try {
      if (!request.user) {
        response.status(401).json({ erro: 'Autenticação obrigatória.' })
        return
      }
      const body = request.body
      if (
        typeof body !== 'object'
        || body === null
        || Array.isArray(body)
        || Object.keys(body).some((field) => !['status', 'observacoes', 'itens'].includes(field))
        || !Object.hasOwn(body, 'status')
      ) {
        response.status(400).json({ erro: 'Informe somente status e observações para atualizar o agendamento.' })
        return
      }
      const updated = await operation(
        typeof request.params.id === 'string' ? request.params.id : '',
        request.user.id,
        body as UpdateScheduleStatusInput,
      )
      const result = {
        ...updated,
        campanhaId: updated.agendamento.doacao.campanhaId,
        doadorId: updated.agendamento.doacao.doadorId,
      } as unknown as PublicScheduleSource
      response.status(200).json({ agendamento: toPublicSchedule(result) })
    } catch (error) {
      if (error instanceof ScheduleValidationError) {
        response.status(400).json({ erro: error.message })
      } else if (error instanceof ScheduleNotFoundError) {
        response.status(404).json({ erro: error.message })
      } else if (error instanceof ScheduleTransitionConflictError) {
        response.status(409).json({ erro: error.message, codigo: error.code })
      } else if (isConcurrentDatabaseError(error)) {
        response.status(409).json({ erro: 'Conflito ao atualizar o agendamento. Tente novamente.', codigo: 'AGENDAMENTO_CONCORRENTE' })
      } else if (error instanceof Error && error.message === 'SCHEDULE_INVENTORY_CAPACITY_EXCEEDED') {
        response.status(409).json({ erro: 'Limite do saldo de estoque excedido.', codigo: 'LIMITE_ESTOQUE_EXCEDIDO' })
      } else if (error instanceof Error && error.message === 'SCHEDULE_ITEM_UNAVAILABLE') {
        response.status(409).json({ erro: 'Um item da doação não está mais ativo.', codigo: 'ITEM_INDISPONIVEL' })
      } else {
        response.status(500).json({ erro: 'Não foi possível atualizar o agendamento.' })
      }
    }
  }
}

function getPrismaErrorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('code' in error)) return undefined
  return String(error.code)
}

export function createScheduleCreateHandler(operation = createSchedule): RequestHandler {
  return async (request, response) => {
    try {
      if (!request.user) {
        response.status(401).json({ erro: 'Autenticação obrigatória.' })
        return
      }
      const body = request.body
      if (
        typeof body !== 'object'
        || body === null
        || Array.isArray(body)
        || Object.keys(body).some((field) => !ALLOWED_FIELDS.includes(field))
      ) {
        response.status(400).json({ erro: 'Informe somente os dados permitidos para o agendamento.' })
        return
      }

      const schedule = await operation(request.user.id, body as CreateScheduleInput, undefined, request.get?.('Idempotency-Key'))
      response.status(201).json({ agendamento: toPublicSchedule(schedule) })
    } catch (error) {
      if (error instanceof IdempotencyValidationError) {
        response.status(400).json({ erro: error.message, codigo: 'IDEMPOTENCIA_INVALIDA' })
      } else if (error instanceof IdempotencyConflictError) {
        response.status(409).json({ erro: error.message, codigo: 'IDEMPOTENCIA_CONFLITO' })
      } else if (error instanceof ScheduleValidationError || error instanceof ScheduleUnacceptedItemError) {
        response.status(400).json({ erro: error.message })
      } else if (error instanceof ScheduleCampaignNotFoundError) {
        response.status(404).json({ erro: error.message })
      } else if (error instanceof ScheduleConflictError) {
        response.status(409).json({ erro: error.message, codigo: error.code })
      } else if (isConcurrentDatabaseError(error)) {
        response.status(409).json({
          erro: 'Conflito ao criar o agendamento. Tente novamente.',
          codigo: 'AGENDAMENTO_CONCORRENTE',
        })
      } else if (['P2002', 'P2003', 'P2025'].includes(getPrismaErrorCode(error) ?? '')) {
        response.status(400).json({ erro: 'Os dados do agendamento não atendem às regras de integridade.' })
      } else {
        response.status(500).json({ erro: 'Não foi possível criar o agendamento.' })
      }
    }
  }
}

function sendDonorScheduleError(error: unknown, response: Parameters<RequestHandler>[1]): void {
  if (error instanceof ScheduleValidationError || error instanceof ScheduleUnacceptedItemError) {
    response.status(400).json({ erro: error.message })
  } else if (error instanceof ScheduleNotFoundError) {
    response.status(404).json({ erro: error.message })
  } else if (error instanceof ScheduleOwnershipError) {
    response.status(403).json({ erro: error.message })
  } else if (error instanceof ScheduleTransitionConflictError) {
    response.status(409).json({ erro: error.message, codigo: error.code })
  } else if (isConcurrentDatabaseError(error)) {
    response.status(409).json({ erro: 'Conflito ao atualizar o agendamento. Tente novamente.', codigo: 'AGENDAMENTO_CONCORRENTE' })
  } else if (['P2002', 'P2003', 'P2025'].includes(getPrismaErrorCode(error) ?? '')) {
    response.status(400).json({ erro: 'Os dados do agendamento não atendem às regras de integridade.' })
  } else {
    response.status(500).json({ erro: 'Não foi possível atualizar o agendamento.' })
  }
}

export function createDonorScheduleUpdateHandler(operation = updateDonorSchedule): RequestHandler {
  return async (request, response) => {
    try {
      if (!request.user) {
        response.status(401).json({ erro: 'Autenticação obrigatória.' })
        return
      }
      const body = request.body
      if (
        typeof body !== 'object'
        || body === null
        || Array.isArray(body)
        || Object.keys(body).length === 0
        || Object.keys(body).some((field) => !ALLOWED_DONOR_UPDATE_FIELDS.includes(field))
      ) {
        response.status(400).json({ erro: 'Informe os campos permitidos para atualizar o agendamento.' })
        return
      }
      const updated = await operation(
        typeof request.params.id === 'string' ? request.params.id : '',
        request.user.id,
        body as UpdateDonorScheduleInput,
      )
      response.status(200).json({ agendamento: toPublicSchedule(updated as unknown as PublicScheduleSource) })
    } catch (error) {
      sendDonorScheduleError(error, response)
    }
  }
}

export function createDonorScheduleCancelHandler(operation = cancelDonorSchedule): RequestHandler {
  return async (request, response) => {
    try {
      if (!request.user) {
        response.status(401).json({ erro: 'Autenticação obrigatória.' })
        return
      }
      const cancelled = await operation(
        typeof request.params.id === 'string' ? request.params.id : '',
        request.user.id,
      )
      response.status(200).json({ agendamento: toPublicSchedule(cancelled as unknown as PublicScheduleSource) })
    } catch (error) {
      sendDonorScheduleError(error, response)
    }
  }
}

export function createScheduleCampaignListHandler(operation = listScheduleCampaigns): RequestHandler {
  return async (request, response) => {
    try {
      if (!request.user) { response.status(401).json({ erro: 'Autenticação obrigatória.' }); return }
      if (Object.keys(request.query).some((field) => !['page', 'limit'].includes(field))) {
        throw new ScheduleValidationError('Informe somente page e limit.')
      }
      const result = await operation(request.query)
      response.status(200).json({ campanhas: result.campaigns, pagina: result.page, limite: result.limit, total: result.total, totalPaginas: result.totalPages })
    } catch (error) {
      if (error instanceof ScheduleValidationError) response.status(400).json({ erro: error.message })
      else response.status(500).json({ erro: 'Não foi possível listar as campanhas dos agendamentos.' })
    }
  }
}

export function createScheduleExportHandler(operation = exportSchedules): RequestHandler {
  return async (request, response, next) => {
    try {
      if (!request.user) { response.status(401).json({ erro: 'Autenticação obrigatória.' }); return }
      if (Object.keys(request.query).some((field) => !['status', 'campanhaId', 'busca'].includes(field))) {
        throw new ScheduleValidationError('Informe somente status, campanhaId e busca para exportar.')
      }
      const schedules = await operation(request.user, request.query as ScheduleListQuery)
      const rows = schedules.map((record) => {
        const item = toPublicSchedule({ agendamento: record })
        return [item.id, item.dataColeta ?? '', item.turno ?? '', item.doador?.nome ?? '',
          item.doador?.telefone ?? item.doador?.email ?? '',
          item.endereco ? `${item.endereco.rua}, ${item.endereco.bairro}, ${item.endereco.cidade}/${item.endereco.uf}` : '',
          item.campanha?.titulo ?? 'Doação Geral',
          item.itens.map((entry) => `${item.status === 'CONCLUIDO' ? entry.quantidadeRecebida : entry.quantidadePrevista} ${entry.unidadeMedida} de ${entry.nome}`).join(', '),
          item.status]
      })
      response.setHeader('Cache-Control', 'no-store')
      response.setHeader('Content-Disposition', 'attachment; filename="agendamentos.csv"')
      response.type('text/csv').send(buildCsv([
        ['ID', 'Data da coleta', 'Turno', 'Doador', 'Contato', 'Endereço', 'Campanha', 'Itens', 'Status'],
        ...rows,
      ]))
    } catch (error) {
      if (error instanceof ScheduleValidationError) response.status(400).json({ erro: error.message })
      else next(error)
    }
  }
}
