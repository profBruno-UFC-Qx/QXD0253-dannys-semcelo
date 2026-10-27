import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createCampaign,
  deleteCampaign,
  getPublicCampaignDetail,
  listAdminCampaigns,
  listPublicCampaigns,
  listPublicCampaignCategories,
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

const detailResponse = {
  campanha: {
    ...campaignResponse,
    itens: [{
      itemId: 'item-1',
      nome: 'Arroz',
      unidadeMedida: 'kg',
      quantidadeMeta: '500.000',
      quantidadeRecebida: '320.000',
      percentual: 64,
    }],
  },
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

  it('loads public campaign details by encoded ID without credentials and parses items', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response(200, detailResponse))
    vi.stubGlobal('fetch', fetchMock)
    const detail = await getPublicCampaignDetail('campaign/1')

    expect(fetchMock).toHaveBeenCalledWith('/api/campanhas/campaign%2F1')
    expect(detail.items).toEqual([{
      itemId: 'item-1', name: 'Arroz', unit: 'kg', targetQuantity: '500.000', receivedQuantity: '320.000', percentage: 64,
    }])
  })

  it('rejects malformed public detail item data', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(200, {
      campanha: {
        ...detailResponse.campanha,
        itens: [{ ...detailResponse.campanha.itens[0], percentual: Number.NaN }],
      },
    })))
    await expect(getPublicCampaignDetail('campaign-1')).rejects.toThrow('Resposta inválida da API de campanhas.')
  })

  it('lists public campaigns without sending an access token', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response(200, {
      campanhas: [campaignResponse], pagina: 1, limite: 20, total: 1, totalPaginas: 1,
    }))
    vi.stubGlobal('fetch', fetchMock)

    const campaigns = await listPublicCampaigns()

    expect(fetchMock).toHaveBeenCalledWith('/api/campanhas?page=1&limit=20')
    expect(campaigns).toEqual({
      campaigns: [{
      id: 'campaign-1',
      title: 'Campanha de alimentos',
      description: 'Arrecadação de alimentos.',
      photoUrl: null,
      startsAt: '2026-10-26',
      endsAt: null,
      status: 'ATIVA',
      createdAt: '2026-10-01T00:00:00.000Z',
      }],
      page: 1,
      limit: 20,
      total: 1,
      totalPages: 1,
    })
  })

  it('sends page and category filters and returns server pagination metadata', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response(200, {
      campanhas: [], pagina: 3, limite: 10, total: 21, totalPaginas: 3,
    }))
    vi.stubGlobal('fetch', fetchMock)

    const result = await listPublicCampaigns(3, 10, '10000000-0000-4000-8000-000000000001')

    expect(fetchMock).toHaveBeenCalledWith('/api/campanhas?page=3&limit=10&categoriaId=10000000-0000-4000-8000-000000000001')
    expect(result).toMatchObject({ page: 3, limit: 10, total: 21, totalPages: 3, campaigns: [] })
  })

  it('accepts an empty paginated result and rejects invalid metadata', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(200, {
      campanhas: [], pagina: 1, limite: 20, total: 0, totalPaginas: 0,
    })))
    await expect(listPublicCampaigns()).resolves.toMatchObject({ total: 0, totalPages: 0, campaigns: [] })

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(200, {
      campanhas: [], pagina: 1, limite: 20, total: 0, totalPaginas: 1,
    })))
    await expect(listPublicCampaigns()).rejects.toThrow('Resposta inválida da API de campanhas.')
  })

  it('loads only public categories without credentials', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response(200, { categorias: [{ id: 'cat-1', nome: 'Alimentos' }] }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(listPublicCampaignCategories()).resolves.toEqual([{ id: 'cat-1', name: 'Alimentos' }])
    expect(fetchMock).toHaveBeenCalledWith('/api/categorias')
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
