import { nextTick, ref } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import { CampaignApiError } from '../src/services/campaign-api'
import type { Campaign, CampaignCategory, CampaignDetail, CampaignPage } from '../src/types/campaign'
import { useCampaignMural } from '../src/views/campaign-mural'

const category: CampaignCategory = { id: '10000000-0000-4000-8000-000000000001', name: 'Alimentos' }
const campaign: Campaign = {
  id: 'campaign-1', title: 'Campanha', description: 'Descrição', photoUrl: null,
  startsAt: '2026-10-26', endsAt: null, status: 'ATIVA', createdAt: '2026-10-01T00:00:00.000Z',
}

function page(campaigns: Campaign[] = [campaign], pageNumber = 1, total = campaigns.length, totalPages = total ? 1 : 0): CampaignPage {
  return { campaigns, page: pageNumber, limit: 20, total, totalPages }
}

async function settle() {
  await Promise.resolve()
  await nextTick()
  await Promise.resolve()
}

function createMural(options: {
  initialQuery?: Record<string, string>
  fetchCampaigns?: ReturnType<typeof vi.fn>
  fetchCategories?: ReturnType<typeof vi.fn>
  fetchDetail?: ReturnType<typeof vi.fn>
} = {}) {
  const query = ref<Record<string, string | string[] | null | undefined>>(options.initialQuery ?? {})
  const fetchCampaigns = options.fetchCampaigns ?? vi.fn().mockResolvedValue(page())
  const fetchCategories = options.fetchCategories ?? vi.fn().mockResolvedValue([category])
  const fetchDetail = options.fetchDetail ?? vi.fn().mockResolvedValue({ ...campaign, items: [] } satisfies CampaignDetail)
  const navigations: Array<{ query: typeof query.value; replace: boolean }> = []
  const mural = useCampaignMural({
    query,
    navigate: async (nextQuery, replace) => {
      navigations.push({ query: nextQuery, replace })
      query.value = nextQuery
    },
    fetchCampaigns: fetchCampaigns as never,
    fetchCategories: fetchCategories as never,
    fetchDetail: fetchDetail as never,
  })
  return { mural, query, fetchCampaigns, fetchCategories, fetchDetail, navigations }
}

describe('campaign mural controller', () => {
  it('loads public campaigns and categories from URL page and filter without a token', async () => {
    const fetchCampaigns = vi.fn().mockResolvedValue(page([campaign], 2, 21, 2))
    const { mural } = createMural({ initialQuery: { page: '2', categoria: category.id }, fetchCampaigns })
    await mural.initialize()
    expect(fetchCampaigns).toHaveBeenCalledWith(2, 20, category.id)
    expect(mural.campaigns.value).toEqual([campaign])
    expect(mural.page.value).toBe(2)
    expect(mural.selectedCategory.value).toEqual(category)
  })

  it('normalizes invalid page query to page one before requesting', async () => {
    const { mural, fetchCampaigns, navigations, query } = createMural({ initialQuery: { page: '1.2' } })
    await mural.initialize()
    expect(navigations[0]).toEqual({ query: {}, replace: true })
    expect(query.value).toEqual({})
    expect(fetchCampaigns).toHaveBeenCalledWith(1, 20, undefined)
  })

  it('normalizes a page whose server offset would exceed the safe integer range', async () => {
    const { mural, fetchCampaigns, query, navigations } = createMural({ initialQuery: { page: '9007199254740991' } })
    await mural.initialize()
    expect(navigations[0]).toEqual({ query: {}, replace: true })
    expect(query.value).toEqual({})
    expect(fetchCampaigns).toHaveBeenCalledWith(1, 20, undefined)
  })

  it('updates the URL for pagination and category changes, resetting category changes to page one', async () => {
    const { mural, query, fetchCampaigns, navigations } = createMural()
    fetchCampaigns.mockResolvedValue(page([campaign, { ...campaign, id: 'c2' }], 1, 21, 2))
    await mural.initialize()
    mural.goToPage(2)
    await settle()
    expect(query.value).toEqual({ page: '2' })
    expect(fetchCampaigns).toHaveBeenLastCalledWith(2, 20, undefined)

    mural.selectCategory(category.id)
    await settle()
    expect(query.value).toEqual({ categoria: category.id })
    expect(fetchCampaigns).toHaveBeenLastCalledWith(1, 20, category.id)
    expect(navigations.map(({ replace }) => replace)).toEqual([false, false])
  })

  it('restores the last valid page when results shrink and displays an empty filtered state', async () => {
    const fetchCampaigns = vi.fn()
      .mockResolvedValueOnce(page([], 4, 5, 1))
      .mockResolvedValueOnce(page([], 1, 5, 1))
    const { mural, query, navigations } = createMural({ initialQuery: { page: '4' }, fetchCampaigns })
    await mural.initialize()
    expect(navigations[0]).toEqual({ query: {}, replace: true })
    expect(query.value).toEqual({})
    await settle()
    expect(fetchCampaigns).toHaveBeenCalledTimes(2)
    expect(mural.totalPages.value).toBe(1)

    fetchCampaigns.mockResolvedValue(page([], 1, 0, 0))
    mural.retry()
    await settle()
    expect(mural.totalPages.value).toBe(0)
    expect(mural.campaigns.value).toEqual([])
  })

  it('keeps only the latest response when requests finish out of order', async () => {
    let resolveOld!: (result: CampaignPage) => void
    let resolveNew!: (result: CampaignPage) => void
    const oldRequest = new Promise<CampaignPage>((resolve) => { resolveOld = resolve })
    const newRequest = new Promise<CampaignPage>((resolve) => { resolveNew = resolve })
    const fetchCampaigns = vi.fn()
      .mockResolvedValueOnce(page([], 1, 45, 3))
      .mockReturnValueOnce(oldRequest)
      .mockReturnValueOnce(newRequest)
    const { mural } = createMural({ fetchCampaigns })
    await mural.initialize()
    mural.goToPage(2)
    await settle()
    mural.goToPage(3)
    await settle()
    resolveNew(page([{ ...campaign, id: 'new' }], 3, 45, 3))
    await settle()
    resolveOld(page([{ ...campaign, id: 'old' }], 2, 45, 3))
    await settle()
    expect(mural.campaigns.value.map(({ id }) => id)).toEqual(['new'])
    expect(mural.page.value).toBe(3)
  })

  it('keeps the all-campaigns list available when the category catalogue fails', async () => {
    const { mural, fetchCampaigns } = createMural({
      initialQuery: { categoria: category.id },
      fetchCategories: vi.fn().mockRejectedValue(new Error('offline')),
    })
    await mural.initialize()
    expect(mural.categoryError.value).toContain('indisponível')
    expect(fetchCampaigns).toHaveBeenCalledWith(1, 20, undefined)
    expect(mural.campaigns.value).toEqual([campaign])
  })

  it('clears a stale category when the catalogue is empty and loads the first unfiltered page', async () => {
    const { mural, query, fetchCampaigns, navigations } = createMural({
      initialQuery: { page: '2', categoria: category.id },
      fetchCategories: vi.fn().mockResolvedValue([]),
    })

    await mural.initialize()
    await settle()

    expect(query.value).toEqual({})
    expect(navigations).toEqual([{ query: {}, replace: true }])
    expect(fetchCampaigns).toHaveBeenCalledTimes(1)
    expect(fetchCampaigns).toHaveBeenCalledWith(1, 20, undefined)
    expect(mural.selectedCategory.value).toBeUndefined()
    expect(mural.campaigns.value).toEqual([campaign])
    expect(mural.categoryError.value).toContain('não está mais disponível')
  })

  it('computes card progress from the real item goals, capped for display', async () => {
    const fetchDetail = vi.fn().mockResolvedValue({
      ...campaign,
      items: [
        { itemId: '1', name: 'Arroz', unit: 'kg', targetQuantity: '10', receivedQuantity: '12', percentage: 120 },
        { itemId: '2', name: 'Feijão', unit: 'kg', targetQuantity: '10', receivedQuantity: '5', percentage: 50 },
      ],
    } satisfies CampaignDetail)
    const { mural } = createMural({ fetchDetail })
    await mural.initialize()
    await settle()
    expect(fetchDetail).toHaveBeenCalledWith(campaign.id)
    expect(mural.progressById.value[campaign.id]).toBe(75)
  })

  it('offers a retry for the current query and can recover when the server rejects a category filter', async () => {
    const fetchCampaigns = vi.fn()
      .mockRejectedValueOnce(new CampaignApiError('Filtro inválido.', 400))
      .mockResolvedValueOnce(page())
    const { mural, query } = createMural({
      initialQuery: { categoria: category.id },
      fetchCampaigns,
    })
    await mural.initialize()
    expect(mural.requestFailedForCategory.value).toBe(true)
    expect(mural.errorMessage.value).toContain('não aceitou')

    mural.clearCategory()
    await settle()
    expect(query.value).toEqual({})
    expect(mural.errorMessage.value).toBe('')
    expect(mural.campaigns.value).toEqual([campaign])

    fetchCampaigns.mockRejectedValueOnce(new Error('Falha de rede')).mockResolvedValueOnce(page())
    mural.retry()
    await settle()
    expect(mural.errorMessage.value).toContain('Falha de rede')
    mural.retry()
    await settle()
    expect(mural.campaigns.value).toEqual([campaign])
    expect(mural.errorMessage.value).toBe('')
  })

  it('formats civil dates without timezone shifts', () => {
    const { mural } = createMural()
    expect(mural.formatCampaignDate('2026-10-26')).toBe('26/10/2026')
    expect(mural.formatCampaignDate('not-a-date')).toBe('not-a-date')
  })
})
