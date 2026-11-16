import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Request, Response } from 'express'
process.env.JWT_SECRET ??= 'test-secret-at-least-32-bytes-long!!'
process.env.DATABASE_URL ??= 'postgresql://test:test@localhost:5432/test'
const { createScheduleCreateHandler } = await import('../src/controllers/schedule.controller.js')
async function invoke(handler: ReturnType<typeof createScheduleCreateHandler>, body: unknown, user?: { id: string; role: 'DOADOR' }) {
  const result: { status?: number; body?: unknown } = {}
  const response = { status(value: number) { result.status = value; return this }, json(value: unknown) { result.body = value; return this } }
  await handler({ body, user } as Request, response as unknown as Response, (() => {}) as never)
  return result
}
test('schedule controller returns 401 without authenticated user', async () => {
  assert.equal((await invoke(createScheduleCreateHandler(), {})).status, 401)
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
    doacao: { itens: [{ itemId: 'item-id', quantidadePrevista: '3', item: { nome: 'Arroz', unidadeMedida: 'kg' } }] },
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
