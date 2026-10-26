import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createCampaign,
  deleteCampaign,
  listAdminCampaigns,
  listPublicCampaigns,
  updateCampaign,
} from '../src/services/campaign-api'

const campaignResponse = {
  id: 'campaign-1',
  titulo: 'Campanha de alimentos',
  descricao: 'Arrecadação de alimentos.',
  fotoUrl: null,
  inicioEm: '2026-10-26',
  encerraEm: null,
  status: 'ATIVA',
  criadoEm: '2026-10-01T00:00:00.000Z',
}

function response(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: vi.fn().mockResolvedValue(body),
  }
}

describe('campaign API client', () => {
  beforeEach(() => {
    vi.unstubAllGlobals()
  })

  it('lists public campaigns without sending an access token', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response(200, { campanhas: [campaignResponse], total: 1 }))
    vi.stubGlobal('fetch', fetchMock)

    const campaigns = await listPublicCampaigns()

    expect(fetchMock).toHaveBeenCalledWith('/api/campanhas?page=1&limit=20')
    expect(campaigns[0]).toEqual({
      id: 'campaign-1',
      title: 'Campanha de alimentos',
      description: 'Arrecadação de alimentos.',
      photoUrl: null,
      startsAt: '2026-10-26',
      endsAt: null,
      status: 'ATIVA',
      createdAt: '2026-10-01T00:00:00.000Z',
    })
  })

  it('sends the bearer token for administrative campaign operations', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response(200, { campanhas: [campaignResponse] }))
    vi.stubGlobal('fetch', fetchMock)

    await listAdminCampaigns('admin-token')
    expect(fetchMock).toHaveBeenCalledWith('/api/admin/campanhas?page=1&limit=100', {
      headers: { Authorization: 'Bearer admin-token' },
    })

    fetchMock.mockResolvedValue(response(201, { campanha: campaignResponse }))
    await createCampaign('admin-token', {
      title: 'Campanha',
      description: 'Descrição',
      startsAt: '2026-10-26',
    })
    expect(fetchMock).toHaveBeenLastCalledWith('/api/admin/campanhas', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer admin-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ titulo: 'Campanha', descricao: 'Descrição', inicioEm: '2026-10-26' }),
    })
  })

  it('updates and deletes only through authenticated admin endpoints', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response(200, { campanha: campaignResponse }))
    vi.stubGlobal('fetch', fetchMock)

    await updateCampaign('admin-token', 'campaign/1', { status: 'ATIVA' })
    expect(fetchMock).toHaveBeenCalledWith('/api/admin/campanhas/campaign%2F1', {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer admin-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ status: 'ATIVA' }),
    })

    fetchMock.mockResolvedValue(response(204, null))
    await deleteCampaign('admin-token', 'campaign-1')
    expect(fetchMock).toHaveBeenLastCalledWith('/api/admin/campanhas/campaign-1', {
      method: 'DELETE',
      headers: { Authorization: 'Bearer admin-token' },
    })
  })

  it('surfaces API errors and rejects malformed campaign responses', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(403, { erro: 'Acesso negado.' })))
    await expect(listAdminCampaigns('donor-token')).rejects.toThrow('Acesso negado.')

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(200, { campanhas: [{ ...campaignResponse, status: 'DESCONHECIDO' }] })))
    await expect(listPublicCampaigns()).rejects.toThrow('Resposta inválida da API de campanhas.')
  })
})
