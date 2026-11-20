import { afterEach, describe, expect, it, vi } from 'vitest'
import { createSchedule } from '../src/services/schedule-api'
import { ScheduleApiError } from '../src/types/schedule'
const valid = { agendamento: { id: 'a', doacaoId: 'd', campanhaId: 'c', doadorId: 'u', status: 'PENDENTE', dataColeta: '2026-11-20', turno: 'MANHA', observacoes: null, endereco: { rua: 'Rua', numero: null, complemento: null, bairro: 'Centro', cidade: 'Quixadá', uf: 'CE', cep: '63900000', pontoReferencia: null }, itens: [], criadoEm: '2026-11-18T12:00:00Z' } }
afterEach(() => vi.unstubAllGlobals())
describe('schedule API', () => {
  it('posts with bearer token and parses the created schedule', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(valid), { status: 201 }))
    vi.stubGlobal('fetch', fetchMock)
    const result = await createSchedule('token', { campanhaId: 'c', dataColeta: '2026-11-20', turno: 'MANHA', usarEnderecoPerfil: true, itens: [], observacoes: null })
    expect(fetchMock).toHaveBeenCalledWith('/api/agendamentos', expect.objectContaining({ method: 'POST', headers: { Authorization: 'Bearer token', 'Content-Type': 'application/json' } }))
    expect(result.campaignId).toBe('c')
    expect(result.address.street).toBe('Rua')
  })
  it.each([400, 404, 409])('surfaces API errors for status %s', async (status) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ erro: 'Falhou', codigo: 'X' }), { status })))
    await expect(createSchedule('token', {} as never)).rejects.toMatchObject<Partial<ScheduleApiError>>({ status, code: 'X', message: 'Falhou' })
  })
  it('rejects malformed successful response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 201 })))
    await expect(createSchedule('token', {} as never)).rejects.toThrow('Resposta inválida da API de agendamentos.')
  })
  it.each([
    { status: 'INVALIDO' },
    { dataColeta: '2026-02-30' },
    { dataColeta: 'not-a-date' },
    { itens: [{ itemId: 'i', nome: 'Arroz', unidadeMedida: 'kg', quantidadePrevista: '-1', quantidadeRecebida: '0' }] },
    { itens: [{ itemId: 'i', nome: 'Arroz', unidadeMedida: 'kg', quantidadePrevista: '1', quantidadeRecebida: '-1' }] },
    { itens: [{ itemId: 'i', nome: 'Arroz', unidadeMedida: 'kg', quantidadePrevista: '1.0001', quantidadeRecebida: '0' }] },
  ])('rejects invalid response values: %j', async (invalidFields) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      agendamento: { ...valid.agendamento, ...invalidFields },
    }), { status: 201 })))
    await expect(createSchedule('token', {} as never)).rejects.toThrow('Resposta inválida da API de agendamentos.')
  })
  it('lists historical appointments with nullable fields and cancels them', async () => {
  const { listSchedules, cancelSchedule } = await import('../src/services/schedule-api')
  const historical = { ...valid.agendamento, dataColeta: null, turno: null, endereco: null, campanha: { id: 'c', titulo: 'Campanha' } }
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(new Response(JSON.stringify({ agendamentos: [historical], pagina: 1, limite: 20, total: 1, totalPaginas: 1 }), { status: 200 }))
    .mockResolvedValueOnce(new Response(JSON.stringify({ agendamento: { ...historical, status: 'CANCELADO' } }), { status: 200 }))
  vi.stubGlobal('fetch', fetchMock)
  const page = await listSchedules('token', { status: 'PENDENTE' })
  expect(page.schedules[0].campaign?.title).toBe('Campanha')
  expect(page.schedules[0].address).toBeNull()
  expect(fetchMock.mock.calls[0][0]).toContain('status=PENDENTE')
  expect((await cancelSchedule('token', 'a/b')).status).toBe('CANCELADO')
  expect(fetchMock.mock.calls[1][0]).toBe('/api/agendamentos/a%2Fb')
  })
})
