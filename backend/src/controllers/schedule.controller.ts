import type { RequestHandler } from 'express'
import { createSchedule } from '../services/schedule.service.js'
import {
  ScheduleCampaignNotFoundError,
  ScheduleConflictError,
  ScheduleUnacceptedItemError,
  ScheduleValidationError,
} from '../errors/schedule.errors.js'
import type { CreateScheduleInput } from '../types/schedule.js'

const ALLOWED_FIELDS = [
  'campanhaId',
  'dataColeta',
  'turno',
  'usarEnderecoPerfil',
  'endereco',
  'itens',
  'observacoes',
]

function toPublicSchedule(result: Awaited<ReturnType<typeof createSchedule>>) {
  const appointment = result.agendamento
  const address = result.endereco
  return {
    id: appointment.id,
    doacaoId: appointment.doacaoId,
    campanhaId: result.campanhaId,
    doadorId: result.doadorId,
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
    })),
    criadoEm: appointment.criadoEm,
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

      const schedule = await operation(request.user.id, body as CreateScheduleInput)
      response.status(201).json({ agendamento: toPublicSchedule(schedule) })
    } catch (error) {
      if (error instanceof ScheduleValidationError || error instanceof ScheduleUnacceptedItemError) {
        response.status(400).json({ erro: error.message })
      } else if (error instanceof ScheduleCampaignNotFoundError) {
        response.status(404).json({ erro: error.message })
      } else if (error instanceof ScheduleConflictError) {
        response.status(409).json({ erro: error.message, codigo: error.code })
      } else if (['P2034', '40P01'].includes(getPrismaErrorCode(error) ?? '')) {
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
