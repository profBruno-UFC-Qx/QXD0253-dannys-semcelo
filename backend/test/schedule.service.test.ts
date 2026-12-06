import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getBusinessDate } from '../src/utils/business-date.js'
import type { CreateScheduleInput } from '../src/types/schedule.js'
import {
  ScheduleCampaignNotFoundError,
  ScheduleConflictError,
  ScheduleUnacceptedItemError,
  ScheduleValidationError,
  ScheduleNotFoundError,
  ScheduleTransitionConflictError,
  ScheduleOwnershipError,
} from '../src/errors/schedule.errors.js'
process.env.JWT_SECRET ??= 'test-secret-at-least-32-bytes-long!!'
process.env.DATABASE_URL ??= 'postgresql://test:test@localhost:5432/test'
const {
  createSchedule,
  listSchedules,
  updateScheduleStatus,
  updateDonorSchedule,
  cancelDonorSchedule,
} = await import('../src/services/schedule.service.js')
const donorId = '550e8400-e29b-41d4-a716-446655440000'
const campaignId = '550e8400-e29b-41d4-a716-446655440001'
const itemId = '550e8400-e29b-41d4-a716-446655440002'
const tomorrow = new Date(getBusinessDate().getTime() + 86400000).toISOString().slice(0, 10)
const completeInput: CreateScheduleInput = { campanhaId: campaignId, dataColeta: tomorrow, turno: 'MANHA', usarEnderecoPerfil: true, itens: [{ itemId, quantidadePrevista: '1' }] }
const validAddress = { rua: ' Rua Central ', bairro: ' Centro ', cidade: ' Quixadá ', uf: 'ce', cep: '63900-000' }
const fakeRepository = (kind: string, capture?: (input: CreateScheduleInput) => void) => ({
  createSchedule: async (_donorId: string, input: CreateScheduleInput) => {
    capture?.(input)
    return { kind } as never
  },
  updateScheduleStatus: async () => ({ kind: 'not-found' }) as never,
  listSchedules: async () => ({ agendamentos: [], total: 0 }),
  updateDonorSchedule: async () => ({ kind: 'not-found' }) as never,
  cancelDonorSchedule: async () => ({ kind: 'not-found' }) as never,
})

const fakeStatusRepository = (kind: string, capture?: (status: string, notes?: string | null) => void) => ({
  createSchedule: async () => ({ kind: 'missing' }) as never,
  updateScheduleStatus: async (_scheduleId: string, _actorId: string, input: { status: string; observacoes?: string | null }) => {
    capture?.(input.status, input.observacoes)
    return { kind, agendamento: {} } as never
  },
  listSchedules: async () => ({ agendamentos: [], total: 0 }),
  updateDonorSchedule: async () => ({ kind: 'not-found' }) as never,
  cancelDonorSchedule: async () => ({ kind: 'not-found' }) as never,
})

const listingRepository = (capture: (filters: Record<string, unknown>) => void) => ({
  createSchedule: async () => ({ kind: 'missing' }) as never,
  updateScheduleStatus: async () => ({ kind: 'not-found' }) as never,
  listSchedules: async (filters: Record<string, unknown>) => {
    capture(filters)
    return { agendamentos: [], total: 43 }
  },
  updateDonorSchedule: async () => ({ kind: 'not-found' }) as never,
  cancelDonorSchedule: async () => ({ kind: 'not-found' }) as never,
})

const donorRepository = (
  resultKind: string,
  capture: (input?: Record<string, unknown>, cancellation?: boolean) => void = () => {},
) => ({
  createSchedule: async () => ({ kind: 'missing' }) as never,
  updateScheduleStatus: async () => ({ kind: 'not-found' }) as never,
  listSchedules: async () => ({ agendamentos: [], total: 0 }),
  updateDonorSchedule: async (_scheduleId: string, _donorId: string, input: Record<string, unknown>) => {
    capture(input)
    return { kind: resultKind, agendamento: {} } as never
  },
  cancelDonorSchedule: async () => {
    capture(undefined, true)
    return { kind: resultKind, agendamento: {} } as never
  },
})

test('rejects malformed campaign UUID and malformed item shapes', async () => {
  await assert.rejects(() => createSchedule(donorId, { campanhaId: 'bad' }), ScheduleValidationError)
  await assert.rejects(() => createSchedule(donorId, { campanhaId: campaignId, itens: [null] } as never), ScheduleValidationError)
  await assert.rejects(() => createSchedule(donorId, { campanhaId: campaignId, itens: [{ itemId: 12, quantidadePrevista: 2 }] } as never), ScheduleValidationError)
  await assert.rejects(() => createSchedule(donorId, { campanhaId: campaignId, itens: [{ itemId, quantidadePrevista: '1', extra: true }] } as never), ScheduleValidationError)
})

test('rejects empty, duplicate, zero and invalid item quantities', async () => {
  await assert.rejects(() => createSchedule(donorId, { campanhaId: campaignId, itens: [] }), /ao menos um item/)
  await assert.rejects(() => createSchedule(donorId, { campanhaId: campaignId, itens: [{ itemId, quantidadePrevista: '1' }, { itemId, quantidadePrevista: 2 }] }), /repetir/)
  await assert.rejects(() => createSchedule(donorId, { campanhaId: campaignId, itens: [{ itemId, quantidadePrevista: 0 }] }), /positiva/)
  await assert.rejects(() => createSchedule(donorId, { campanhaId: campaignId, itens: [{ itemId, quantidadePrevista: '1.2345' }] }), /positiva/)
})

test('validates dates, shift and primitive address field types', async () => {
  await assert.rejects(() => createSchedule(donorId, { campanhaId: campaignId, dataColeta: '2026-02-30' }), /data de coleta válida/)
  await assert.rejects(() => createSchedule(donorId, { campanhaId: campaignId, turno: 'NOITE' as never }), /turno válido/)
  await assert.rejects(() => createSchedule(donorId, { campanhaId: campaignId, endereco: { ...validAddress, cep: 63900000 } } as never), ScheduleValidationError)
  await assert.rejects(() => createSchedule(donorId, { campanhaId: campaignId, endereco: { ...validAddress, numero: 123 } } as never), ScheduleValidationError)
})

test('normalizes input and creates schedule for active campaign', async () => {
  const date = new Date(getBusinessDate().getTime() + 86400000).toISOString().slice(0, 10)
  let captured: CreateScheduleInput | undefined
  const result = await createSchedule(donorId, {
    campanhaId: campaignId, dataColeta: date, turno: 'MANHA', endereco: validAddress,
    itens: [{ itemId: itemId.toUpperCase(), quantidadePrevista: '2.500' }], observacoes: ' cuidado ',
  }, fakeRepository('created', (input) => { captured = input }))
  assert.equal(result.kind, 'created')
  assert.equal(captured?.endereco?.rua, 'Rua Central')
  assert.equal(captured?.endereco?.uf, 'CE')
  assert.equal(captured?.endereco?.cep, '63900000')
  assert.equal(captured?.itens?.[0].itemId, itemId)
  assert.equal(captured?.observacoes, 'cuidado')
})

test('maps campaign, conflict, item and missing profile address outcomes', async () => {
  await assert.rejects(() => createSchedule(donorId, completeInput, fakeRepository('missing')), ScheduleCampaignNotFoundError)
  await assert.rejects(() => createSchedule(donorId, completeInput, fakeRepository('inactive')), ScheduleConflictError)
  await assert.rejects(() => createSchedule(donorId, completeInput, fakeRepository('bad-items')), ScheduleUnacceptedItemError)
  await assert.rejects(() => createSchedule(donorId, completeInput, fakeRepository('no-address')), /Cadastre um endereço/)
  await assert.rejects(() => createSchedule(donorId, { campanhaId: campaignId, usarEnderecoPerfil: true, endereco: validAddress }), ScheduleValidationError)
})

test('rejects collection date after campaign closing date', async () => {
  const date = new Date(getBusinessDate().getTime() + 86400000).toISOString().slice(0, 10)
  await assert.rejects(() => createSchedule(donorId, { ...completeInput, dataColeta: date }, fakeRepository('date-after-campaign')), /ultrapassar o encerramento/)
})

test('rejects past period on donor schedule update when repository reports past-period', async () => {
  await assert.rejects(
    () => updateDonorSchedule(campaignId, donorId, { turno: 'MANHA' }, donorRepository('past-period')),
    /período selecionado para esta data já passou/,
  )
})

test('validates schedule status identifiers and operational values', async () => {
  await assert.rejects(() => updateScheduleStatus('invalid', donorId, { status: 'CONFIRMADO' }), ScheduleValidationError)
  await assert.rejects(() => updateScheduleStatus(campaignId, 'invalid', { status: 'CONFIRMADO' }), ScheduleValidationError)
  for (const status of ['PENDENTE', 'INVALIDO', '', 12, null]) {
    await assert.rejects(() => updateScheduleStatus(campaignId, donorId, { status } as never), ScheduleValidationError)
  }
})

test('maps missing schedules and invalid transitions to domain errors', async () => {
  await assert.rejects(
    () => updateScheduleStatus(campaignId, donorId, { status: 'CONFIRMADO' }, fakeStatusRepository('not-found')),
    ScheduleNotFoundError,
  )
  await assert.rejects(
    () => updateScheduleStatus(campaignId, donorId, { status: 'CONFIRMADO' }, fakeStatusRepository('invalid-transition')),
    ScheduleTransitionConflictError,
  )
})

test('updates operational status and trims provided observations', async () => {
  for (const status of ['CONFIRMADO', 'EM_ROTA', 'COLETADO'] as const) {
    let capturedStatus = ''
    let capturedNotes: string | null | undefined
    await updateScheduleStatus(campaignId, donorId, { status, observacoes: ' recebido ' }, fakeStatusRepository('updated', (nextStatus, notes) => {
      capturedStatus = nextStatus
      capturedNotes = notes
    }))
    assert.equal(capturedStatus, status)
    assert.equal(capturedNotes, 'recebido')
  }
  await assert.rejects(
    () => updateScheduleStatus(campaignId, donorId, { status: 'CONFIRMADO', observacoes: 42 } as never, fakeStatusRepository('updated')),
    ScheduleValidationError,
  )
})

test('normalizes listing filters and leaves staff listings unrestricted by donor', async () => {
  const campaignIdUppercase = '550E8400-E29B-41D4-A716-446655440001'
  for (const role of ['ADMINISTRADOR', 'VOLUNTARIO']) {
    let filters: Record<string, unknown> = {}
    const result = await listSchedules(
      { id: donorId, role },
      { status: 'COLETADO', campanhaId: campaignIdUppercase, busca: '  Centro  ', page: '2', limit: '10' },
      listingRepository((captured) => { filters = captured }),
    )
    assert.equal(filters.donorId, undefined)
    assert.equal(filters.campaignId, campaignId)
    assert.equal(filters.search, 'Centro')
    assert.equal(filters.page, 2)
    assert.equal(filters.limit, 10)
    assert.equal(result.totalPaginas, 5)
  }
})

test('forces donor listing scope to authenticated actor', async () => {
  let filters: Record<string, unknown> = {}
  await listSchedules(
    { id: donorId, role: 'DOADOR' },
    {},
    listingRepository((captured) => { filters = captured }),
  )
  assert.equal(filters.donorId, donorId)
})

test('rejects invalid listing filters and pagination values', async () => {
  const actor = { id: donorId, role: 'ADMINISTRADOR' }
  const invalidQueries = [
    { status: 'DESCONHECIDO' },
    { campanhaId: 'bad-uuid' },
    { page: '0' }, { page: '-1' }, { page: ['1'] }, { page: '9007199254740991' },
    { limit: '0' }, { limit: '-1' }, { limit: '101' }, { limit: ['20'] },
    { busca: 'x'.repeat(101) }, { busca: ['texto'] },
  ]
  for (const query of invalidQueries) {
    await assert.rejects(
      () => listSchedules(actor, query, listingRepository(() => {})),
      ScheduleValidationError,
    )
  }
})

test('donor schedule update validates ownership identifiers, payload and donor-cancel status', async () => {
  await assert.rejects(() => updateDonorSchedule('invalid', donorId, { turno: 'MANHA' }), ScheduleValidationError)
  await assert.rejects(() => updateDonorSchedule(campaignId, 'invalid', { turno: 'MANHA' }), ScheduleValidationError)
  await assert.rejects(() => updateDonorSchedule(campaignId, donorId, {}), ScheduleValidationError)
  await assert.rejects(() => updateDonorSchedule(campaignId, donorId, { status: 'COLETADO' } as never), ScheduleValidationError)
  await assert.rejects(() => updateDonorSchedule(campaignId, donorId, { turno: null } as never), ScheduleValidationError)
})

test('donor update normalizes provided schedule fields and cancellation status', async () => {
  const collectionDate = new Date(getBusinessDate().getTime() + 86400000).toISOString().slice(0, 10)
  let captured: Record<string, unknown> | undefined
  await updateDonorSchedule(campaignId, donorId, {
    dataColeta: collectionDate,
    turno: 'TARDE',
    endereco: { ...validAddress, numero: ' 12 ', complemento: ' casa ', pontoReferencia: ' portão ' },
    itens: [{ itemId: itemId.toUpperCase(), quantidadePrevista: '3.000' }],
    observacoes: ' atualizar ',
    status: 'CANCELADO',
  }, donorRepository('updated', (input) => { captured = input }))
  assert.equal(captured?.dataColeta, collectionDate)
  assert.equal(captured?.turno, 'TARDE')
  assert.equal((captured?.endereco as { rua: string }).rua, 'Rua Central')
  assert.equal((captured?.endereco as { cep: string }).cep, '63900000')
  assert.equal((captured?.endereco as { numero: string }).numero, '12')
  assert.equal((captured?.itens as Array<{ itemId: string }>)[0].itemId, itemId)
  assert.equal(captured?.observacoes, 'atualizar')
  assert.equal(captured?.status, 'CANCELADO')
})

test('maps donor schedule ownership, missing and transition failures', async () => {
  for (const action of [
    () => updateDonorSchedule(campaignId, donorId, { turno: 'MANHA' }, donorRepository('forbidden')),
    () => cancelDonorSchedule(campaignId, donorId, donorRepository('forbidden')),
  ]) await assert.rejects(action, ScheduleOwnershipError)
  for (const action of [
    () => updateDonorSchedule(campaignId, donorId, { turno: 'MANHA' }, donorRepository('not-found')),
    () => cancelDonorSchedule(campaignId, donorId, donorRepository('not-found')),
  ]) await assert.rejects(action, ScheduleNotFoundError)
  for (const action of [
    () => updateDonorSchedule(campaignId, donorId, { turno: 'MANHA' }, donorRepository('invalid-transition')),
    () => cancelDonorSchedule(campaignId, donorId, donorRepository('invalid-transition')),
  ]) await assert.rejects(action, ScheduleTransitionConflictError)
  await assert.rejects(
    () => updateDonorSchedule(campaignId, donorId, { itens: [{ itemId, quantidadePrevista: '1' }] }, donorRepository('bad-items')),
    ScheduleUnacceptedItemError,
  )
})

test('requires all operational collection details before persistence', async () => {
  let wrote = false
  const repository = fakeRepository('created', () => { wrote = true })
  for (const field of ['itens', 'dataColeta', 'turno'] as const) {
    await assert.rejects(createSchedule(donorId, { ...completeInput, [field]: undefined }, repository), ScheduleValidationError)
  }
  await assert.rejects(createSchedule(donorId, { ...completeInput, usarEnderecoPerfil: false }, repository), /endereço/)
  assert.equal(wrote, false)
})
