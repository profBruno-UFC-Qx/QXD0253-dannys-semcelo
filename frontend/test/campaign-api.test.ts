import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createAdminCategory,
  createAdminItem,
  createLinkedCampaignItem,
  createCampaign,
  deleteCampaign,
  getAdminCampaign,
  getPublicCampaignDetail,
  listAdminCampaigns,
  listAdminCategories,
  listAdminItems,
  listPublicCampaigns,
  listPublicCampaignCategories,
  updateCampaign,
  replaceCampaign,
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

  it('creates a campaign-linked catalog item using the expected version', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response(201, { item: { id: 'item-2', campanhaId: 'campaign-1', campanhaItemId: 'link-1', nome: 'Feijão', unidadeMedida: 'kg', categoriaId: 'category-1', quantidadeMeta: '20.000' }, versaoCampanha: 4 }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(createLinkedCampaignItem('jwt', 3, { campaignId: 'campaign-1', categoryId: 'category-1', name: 'Feijão', unit: 'kg', targetQuantity: '20.000' })).resolves.toMatchObject({ campaignVersion: 4, item: { id: 'item-2', targetQuantity: '20.000' } })
    expect(fetchMock).toHaveBeenCalledWith('/api/itens', expect.objectContaining({ method: 'POST', headers: { Authorization: 'Bearer jwt', 'Content-Type': 'application/json', 'If-Match': '"3"' }, body: JSON.stringify({ campanhaId: 'campaign-1', categoriaId: 'category-1', nome: 'Feijão', unidadeMedida: 'kg', quantidadeMeta: '20.000' }) }))
  })

  it('loads paginated admin campaigns with goals, versions and global summary', async () => {
    const campaign = { ...campaignResponse, administradorId: 'admin-1', versao: 3, metas: [{ itemId: 'item-1', itemNome: 'Arroz', unidadeMedida: 'kg', quantidadeMeta: '4' }], progressoMedio: 25 }
    const resumo = { total: 27, ativas: 10, rascunhos: 8, encerradas: 9, prazosProximos: 2 }
    const fetchMock = vi.fn().mockResolvedValue(response(200, { campanhas: [campaign], resumo, pagina: 2, limite: 20, total: 21 }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(listAdminCampaigns('admin', 2, 20, { status: 'ATIVA', search: 'arroz' })).resolves.toMatchObject({
      page: 2,
      total: 21,
      totalPages: 2,
      summary: { total: 27, active: 10, draft: 8, closed: 9, urgent: 2 },
      progressById: { [campaign.id]: 25 },
      campaigns: [{ version: 3, goals: [{ itemId: 'item-1', targetQuantity: '4' }] }],
    })
    expect(fetchMock).toHaveBeenCalledWith('/api/admin/campanhas?page=2&limit=20&status=ATIVA&busca=arroz', { signal: expect.any(AbortSignal), headers: { Authorization: 'Bearer admin' } })
  })

  it('rejects admin campaign pages with missing or invalid summary counters', async () => {
    const campaign = { ...campaignResponse, administradorId: 'admin-1', versao: 1, metas: [], progressoMedio: null }
    for (const resumo of [undefined, { total: -1, ativas: 0, rascunhos: 0, encerradas: 0, prazosProximos: 0 }, { total: 1 }]) {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(200, { campanhas: [campaign], resumo, pagina: 1, limite: 20, total: 1 })))
      await expect(listAdminCampaigns('admin')).rejects.toThrow('Resposta inválida da API de campanhas.')
    }
  })

  it('loads admin detail and active catalog, then creates and replaces with goals', async () => {
    const campaign = { ...campaignResponse, administradorId: 'admin-1', versao: 2, metas: [{ itemId: 'item-1', itemNome: 'Arroz', unidadeMedida: 'kg', quantidadeMeta: '4' }] }
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response(200, { campanha: campaign }))
      .mockResolvedValueOnce(response(200, { itens: [{ id: 'item-1', nome: 'Arroz', unidadeMedida: 'kg', categoriaId: 'cat-1', categoriaNome: 'Alimentos' }] }))
      .mockResolvedValueOnce(response(201, { campanha: campaign }))
      .mockResolvedValueOnce(response(200, { campanha: campaign }))
    vi.stubGlobal('fetch', fetchMock)
    const goal = { itemId: 'item-1', targetQuantity: '4' }
    await expect(getAdminCampaign('admin', 'c/1')).resolves.toMatchObject({ version: 2, goals: [{ itemId: 'item-1' }] })
    await expect(listAdminItems('admin')).resolves.toEqual([{ id: 'item-1', name: 'Arroz', unit: 'kg', categoryId: 'cat-1', categoryName: 'Alimentos' }])
    await createCampaign('admin', { title: 'T', description: 'D', startsAt: '2026-10-26', goals: [goal] })
    expect(fetchMock.mock.calls[2][1]).toMatchObject({ body: JSON.stringify({ titulo: 'T', descricao: 'D', inicioEm: '2026-10-26', metas: [{ itemId: 'item-1', quantidadeMeta: '4' }] }) })
    await replaceCampaign('admin', 'c/1', 2, { title: 'T', description: 'D', startsAt: '2026-10-26', photoUrl: null, endsAt: null, goals: [goal] })
    expect(fetchMock.mock.calls[3]).toEqual(['/api/admin/campanhas/c%2F1', { signal: expect.any(AbortSignal), method: 'PUT', headers: { Authorization: 'Bearer admin', 'Content-Type': 'application/json', 'If-Match': '"2"' }, body: JSON.stringify({ titulo: 'T', descricao: 'D', fotoUrl: null, inicioEm: '2026-10-26', encerraEm: null, metas: [{ itemId: 'item-1', quantidadeMeta: '4' }] }) }])
  })

  it('creates categories and items through authenticated catalog endpoints', async () => {
    const category = { id: 'cat-1', nome: 'Alimentos' }
    const item = { id: 'item-1', nome: 'Arroz', unidadeMedida: 'kg', categoriaId: 'cat-1', categoriaNome: 'Alimentos' }
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response(200, { categorias: [category] }))
      .mockResolvedValueOnce(response(201, { categoria: category }))
      .mockResolvedValueOnce(response(201, { item }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(listAdminCategories('admin')).resolves.toEqual([{ id: 'cat-1', name: 'Alimentos' }])
    await expect(createAdminCategory('admin', 'Alimentos')).resolves.toEqual({ id: 'cat-1', name: 'Alimentos' })
    await expect(createAdminItem('admin', { name: 'Arroz', unit: 'kg', categoryId: 'cat-1' })).resolves.toEqual({
      id: 'item-1', name: 'Arroz', unit: 'kg', categoryId: 'cat-1', categoryName: 'Alimentos',
    })
    expect(fetchMock.mock.calls).toEqual([
      ['/api/admin/categorias', { signal: expect.any(AbortSignal), headers: { Authorization: 'Bearer admin' } }],
      ['/api/admin/categorias', { signal: expect.any(AbortSignal),
        method: 'POST', headers: { Authorization: 'Bearer admin', 'Content-Type': 'application/json' },
        body: JSON.stringify({ nome: 'Alimentos' }),
      }],
      ['/api/admin/itens', { signal: expect.any(AbortSignal),
        method: 'POST', headers: { Authorization: 'Bearer admin', 'Content-Type': 'application/json' },
        body: JSON.stringify({ nome: 'Arroz', unidadeMedida: 'kg', categoriaId: 'cat-1' }),
      }],
    ])
  })

  it('preserves API conflict codes for actionable admin errors', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(409, { erro: 'Vínculo existente.', codigo: 'CAMPANHA_VINCULADA' })))
    await expect(deleteCampaign('admin', 'c1')).rejects.toMatchObject({ status: 409, code: 'CAMPANHA_VINCULADA' })
  })

  it('loads public campaign details by encoded ID without credentials and parses items', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response(200, detailResponse))
    vi.stubGlobal('fetch', fetchMock)
    const detail = await getPublicCampaignDetail('campaign/1')

    expect(fetchMock).toHaveBeenCalledWith('/api/campanhas/campaign%2F1', expect.objectContaining({ signal: expect.any(AbortSignal) }))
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
      campanhas: [{ ...campaignResponse, progressoMedio: 64 }], pagina: 1, limite: 20, total: 1, totalPaginas: 1,
    }))
    vi.stubGlobal('fetch', fetchMock)

    const campaigns = await listPublicCampaigns()

    expect(fetchMock).toHaveBeenCalledWith('/api/campanhas?page=1&limit=20', expect.objectContaining({ signal: expect.any(AbortSignal) }))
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
      progressById: { 'campaign-1': 64 },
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

    expect(fetchMock).toHaveBeenCalledWith('/api/campanhas?page=3&limit=10&categoriaId=10000000-0000-4000-8000-000000000001', expect.objectContaining({ signal: expect.any(AbortSignal) }))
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

  it('rejects missing or invalid progress summaries in the public list', async () => {
    for (const progressoMedio of [undefined, -1, 101, 1.5, '50']) {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(200, {
        campanhas: [{ ...campaignResponse, progressoMedio }], pagina: 1, limite: 20, total: 1, totalPaginas: 1,
      })))
      await expect(listPublicCampaigns()).rejects.toThrow('Resposta inválida da API de campanhas.')
    }
  })

  it('loads only public categories without credentials', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response(200, { categorias: [{ id: 'cat-1', nome: 'Alimentos' }] }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(listPublicCampaignCategories()).resolves.toEqual([{ id: 'cat-1', name: 'Alimentos' }])
    expect(fetchMock).toHaveBeenCalledWith('/api/categorias', expect.objectContaining({ signal: expect.any(AbortSignal) }))
  })

  it('sends the bearer token for administrative campaign operations', async () => {
    const adminCampaign = { ...campaignResponse, administradorId: 'admin-1', versao: 1, metas: [], progressoMedio: null }
    const resumo = { total: 1, ativas: 1, rascunhos: 0, encerradas: 0, prazosProximos: 0 }
    const fetchMock = vi.fn().mockResolvedValue(response(200, { campanhas: [adminCampaign], resumo, pagina: 1, limite: 20, total: 1 }))
    vi.stubGlobal('fetch', fetchMock)

    await listAdminCampaigns('admin-token')
    expect(fetchMock).toHaveBeenCalledWith('/api/admin/campanhas?page=1&limit=20', { signal: expect.any(AbortSignal),
      headers: { Authorization: 'Bearer admin-token' },
    })

    fetchMock.mockResolvedValue(response(201, { campanha: campaignResponse }))
    await createCampaign('admin-token', {
      title: 'Campanha',
      description: 'Descrição',
      startsAt: '2026-10-26',
    })
    expect(fetchMock).toHaveBeenLastCalledWith('/api/admin/campanhas', { signal: expect.any(AbortSignal),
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

    await updateCampaign('admin-token', 'campaign/1', 2, { status: 'ATIVA' })
    expect(fetchMock).toHaveBeenCalledWith('/api/admin/campanhas/campaign%2F1', { signal: expect.any(AbortSignal),
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer admin-token',
        'Content-Type': 'application/json',
        'If-Match': '"2"',
      },
      body: JSON.stringify({ status: 'ATIVA' }),
    })

    fetchMock.mockResolvedValue(response(204, null))
    await deleteCampaign('admin-token', 'campaign-1')
    expect(fetchMock).toHaveBeenLastCalledWith('/api/admin/campanhas/campaign-1', { signal: expect.any(AbortSignal),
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
