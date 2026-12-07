import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Request, Response } from 'express'
import type { RequestHandler } from 'express'
process.env.JWT_SECRET ??= 'test-secret-at-least-32-bytes-long!!'
process.env.DATABASE_URL ??= 'postgresql://test:test@localhost:5432/test'
const {
  createScheduleCreateHandler,
  createScheduleStatusUpdateHandler,
  createScheduleListHandler,
  createDonorScheduleUpdateHandler,
  createDonorScheduleCancelHandler,
} = await import('../src/controllers/schedule.controller.js')
async function invoke(handler: RequestHandler, body: unknown, user?: { id: string; role: 'DOADOR' | 'ADMINISTRADOR' | 'VOLUNTARIO' }, id = '550e8400-e29b-41d4-a716-446655440001', query = {}) {
  const result: { status?: number; body?: unknown } = {}
  const response = { status(value: number) { result.status = value; return this }, json(value: unknown) { result.body = value; return this } }
  await handler({ body, user, params: { id }, query } as unknown as Request, response as unknown as Response, (() => {}) as never)
  return result
}
test('schedule controller returns 401 without authenticated user', async () => {
  assert.equal((await invoke(createScheduleCreateHandler(), {})).status, 401)
})

test('status update controller returns 401 without authenticated user and rejects invalid request data', async () => {
  const handler = createScheduleStatusUpdateHandler()
  assert.equal((await invoke(handler, { status: 'CONFIRMADO' })).status, 401)
  const validUser = { id: '550e8400-e29b-41d4-a716-446655440002', role: 'ADMINISTRADOR' as const }
  assert.equal((await invoke(handler, { status: 'CONFIRMADO' }, validUser, 'invalid')).status, 400)
  assert.equal((await invoke(handler, { status: 'PENDENTE' }, validUser)).status, 400)
  assert.equal((await invoke(handler, { status: 'CONFIRMADO', unknown: true }, validUser)).status, 400)
})

test('status update controller maps domain errors and returns updated DTO', async () => {
  const { ScheduleNotFoundError, ScheduleTransitionConflictError } = await import('../src/errors/schedule.errors.js')
  const admin = { id: '550e8400-e29b-41d4-a716-446655440002', role: 'ADMINISTRADOR' as const }
  const notFound = await invoke(createScheduleStatusUpdateHandler(async () => { throw new ScheduleNotFoundError() }), { status: 'CONFIRMADO' }, admin)
  const conflict = await invoke(createScheduleStatusUpdateHandler(async () => { throw new ScheduleTransitionConflictError() }), { status: 'CONFIRMADO' }, admin)
  assert.equal(notFound.status, 404)
  assert.equal(conflict.status, 409)
  assert.equal((conflict.body as { codigo: string }).codigo, 'TRANSICAO_STATUS_INVALIDA')

  const appointment = {
    id: 'schedule-id', doacaoId: 'donation-id', status: 'CONFIRMADO', dataColeta: null,
    turno: null, observacoes: null, criadoEm: new Date(), endereco: null,
    doacao: {
      campanhaId: 'campaign-id', doadorId: 'donor-id', itens: [],
      doador: { id: 'donor-id', nome: 'Doador', email: 'donor@example.test', telefone: null },
      campanha: { id: 'campaign-id', titulo: 'Campanha' },
    },
  }
  const success = await invoke(createScheduleStatusUpdateHandler(async () => ({
    kind: 'updated', agendamento: appointment,
  } as never)), { status: 'CONFIRMADO' }, admin)
  assert.equal(success.status, 200)
  assert.equal((success.body as { agendamento: { status: string } }).agendamento.status, 'CONFIRMADO')
  const updatedSchedule = (success.body as { agendamento: { doador: { nome: string }; campanha: { titulo: string } } }).agendamento
  assert.equal(updatedSchedule.doador.nome, 'Doador')
  assert.equal(updatedSchedule.campanha.titulo, 'Campanha')
})
test('schedule controller rejects unknown fields before calling operation', async () => {
  let called = false
  const handler = createScheduleCreateHandler(async () => { called = true; throw new Error('unexpected') })
  const result = await invoke(handler, { campanhaId: 'x', doadorId: 'spoof' }, { id: 'user', role: 'DOADOR' })
  assert.equal(result.status, 400)
  assert.equal(called, false)
})
test('schedule controller maps validation and not found errors', async () => {
  const { ScheduleValidationError, ScheduleCampaignNotFoundError } = await import('../src/errors/schedule.errors.js')
  assert.equal((await invoke(createScheduleCreateHandler(async () => { throw new ScheduleValidationError('inválido') }), {}, { id: 'x', role: 'DOADOR' })).status, 400)
  assert.equal((await invoke(createScheduleCreateHandler(async () => { throw new ScheduleCampaignNotFoundError() }), {}, { id: 'x', role: 'DOADOR' })).status, 404)
})

test('schedule controller returns 201 with public schedule fields', async () => {
  const appointment = {
    id: 'appointment-id', doacaoId: 'donation-id', status: 'PENDENTE',
    dataColeta: new Date('2026-11-20T00:00:00.000Z'), turno: 'MANHA',
    observacoes: 'Portão azul', criadoEm: new Date('2026-11-15T12:00:00.000Z'),
    doacao: {
      itens: [{ itemId: 'item-id', quantidadePrevista: '3', item: { nome: 'Arroz', unidadeMedida: 'kg' } }],
      doador: { id: 'donor-id', nome: 'Doador', email: 'donor@example.test', telefone: null },
      campanha: { id: 'campaign-id', titulo: 'Campanha' },
    },
  }
  const handler = createScheduleCreateHandler(async () => ({
    kind: 'created', agendamento: appointment, doadorId: 'donor-id', campanhaId: 'campaign-id',
    endereco: { logradouro: 'Rua Central', numero: null, complemento: null, bairro: 'Centro', cidade: 'Quixadá', uf: 'CE', cep: '63900000', pontoReferencia: null },
  } as never))
  const result = await invoke(handler, { campanhaId: 'campaign-id' }, { id: 'donor-id', role: 'DOADOR' })
  assert.equal(result.status, 201)
  const body = result.body as { agendamento: { dataColeta: string; doadorId: string; itens: Array<{ nome: string }> } }
  assert.equal(body.agendamento.dataColeta, '2026-11-20')
  assert.equal(body.agendamento.doadorId, 'donor-id')
  assert.equal(body.agendamento.itens[0].nome, 'Arroz')
  assert.equal((result.body as { agendamento: { doador: { nome: string } } }).agendamento.doador.nome, 'Doador')
  assert.equal((result.body as { agendamento: { campanha: { titulo: string } } }).agendamento.campanha.titulo, 'Campanha')
})

test('schedule controller maps unavailable campaign and unaccepted item errors', async () => {
  const { ScheduleConflictError, ScheduleUnacceptedItemError } = await import('../src/errors/schedule.errors.js')
  const user = { id: 'donor-id', role: 'DOADOR' as const }
  const conflict = await invoke(createScheduleCreateHandler(async () => { throw new ScheduleConflictError() }), {}, user)
  const rejectedItem = await invoke(createScheduleCreateHandler(async () => { throw new ScheduleUnacceptedItemError() }), {}, user)
  assert.equal(conflict.status, 409)
  assert.equal((conflict.body as { codigo: string }).codigo, 'CAMPANHA_INDISPONIVEL')
  assert.equal(rejectedItem.status, 400)
})

test('schedule list controller validates query and returns DTOs with pagination metadata', async () => {
  const handler = createScheduleListHandler(async () => { throw new Error('must not run') })
  assert.equal((await invoke(handler, {}, undefined)).status, 401)
  const staff = { id: '550e8400-e29b-41d4-a716-446655440002', role: 'ADMINISTRADOR' as const }
  assert.equal((await invoke(handler, {}, staff, undefined, { extra: 'x' })).status, 400)

  const schedule = {
    id: 'schedule-id', doacaoId: 'donation-id', status: 'PENDENTE', dataColeta: null,
    turno: null, observacoes: null, criadoEm: new Date(),
    endereco: { logradouro: 'Rua Central', numero: null, complemento: null, bairro: 'Centro', cidade: 'Quixadá', uf: 'CE', cep: '63900000', pontoReferencia: null },
    doacao: {
      campanhaId: 'campaign-id', doadorId: 'donor-id',
      doador: { id: 'donor-id', nome: 'Doador', email: 'doador@example.test', telefone: null },
      campanha: { id: 'campaign-id', titulo: 'Campanha' },
      itens: [{ itemId: 'item-id', quantidadePrevista: '2', quantidadeRecebida: '1', item: { nome: 'Arroz', unidadeMedida: 'kg' } }],
    },
  }
  const listHandler = createScheduleListHandler(async () => ({
    agendamentos: [schedule], total: 21, page: 1, limit: 20, totalPaginas: 2,
  } as never))
  const result = await invoke(listHandler, {}, staff, undefined, {})
  assert.equal(result.status, 200)
  const body = result.body as { agendamentos: Array<{ doador: { nome: string }; campanha: { titulo: string }; itens: Array<{ quantidadeRecebida: string }> }>; pagina: number; limite: number; total: number; totalPaginas: number }
  assert.equal(body.agendamentos[0].doador.nome, 'Doador')
  assert.equal(body.agendamentos[0].campanha.titulo, 'Campanha')
  assert.equal(body.agendamentos[0].itens[0].quantidadeRecebida, '1')
  assert.equal(body.pagina, 1)
  assert.equal(body.limite, 20)
  assert.equal(body.total, 21)
  assert.equal(body.totalPaginas, 2)
})

test('donor update and cancel handlers validate requests and map ownership/domain errors', async () => {
  const donor = { id: '550e8400-e29b-41d4-a716-446655440002', role: 'DOADOR' as const }
  const invalidHandler = createDonorScheduleUpdateHandler()
  assert.equal((await invoke(invalidHandler, { turno: 'MANHA' })).status, 401)
  assert.equal((await invoke(invalidHandler, {}, donor)).status, 400)
  assert.equal((await invoke(invalidHandler, { turno: 'MANHA', doadorId: 'spoof' }, donor)).status, 400)
  assert.equal((await invoke(invalidHandler, { turno: 'MANHA' }, donor, 'invalid')).status, 400)

  const { ScheduleOwnershipError, ScheduleNotFoundError, ScheduleTransitionConflictError } = await import('../src/errors/schedule.errors.js')
  const ownership = await invoke(createDonorScheduleUpdateHandler(async () => { throw new ScheduleOwnershipError() }), { turno: 'MANHA' }, donor)
  const notFound = await invoke(createDonorScheduleCancelHandler(async () => { throw new ScheduleNotFoundError() }), {}, donor)
  const conflict = await invoke(createDonorScheduleCancelHandler(async () => { throw new ScheduleTransitionConflictError() }), {}, donor)
  assert.equal(ownership.status, 403)
  assert.equal(notFound.status, 404)
  assert.equal(conflict.status, 409)

  const scheduleDto = {
    kind: 'updated',
    agendamento: {
      id: 'schedule-id', doacaoId: 'donation-id', status: 'CANCELADO', dataColeta: null,
      turno: 'MANHA', observacoes: 'Alterado', criadoEm: new Date(), endereco: null,
      doacao: { campanhaId: 'campaign-id', doadorId: donor.id, doador: { id: donor.id, nome: 'Doador', email: 'd@example.test', telefone: null }, campanha: null, itens: [] },
    },
  }
  const updated = await invoke(createDonorScheduleUpdateHandler(async () => scheduleDto as never), { status: 'CANCELADO' }, donor)
  const cancelled = await invoke(createDonorScheduleCancelHandler(async () => scheduleDto as never), {}, donor)
  assert.equal(updated.status, 200)
  assert.equal(cancelled.status, 200)
  assert.equal((updated.body as { agendamento: { status: string } }).agendamento.status, 'CANCELADO')
})
