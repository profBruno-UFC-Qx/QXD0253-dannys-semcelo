import { computed, nextTick, ref, watch, type Ref } from 'vue'
import { CampaignApiError, getPublicCampaignDetail, listPublicCampaignCategories, listPublicCampaigns } from '../services/campaign-api'
import type { Campaign, CampaignCategory } from '../types/campaign'
import { formatCampaignDate } from '../utils/campaign-format'

const pageSize = 20
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

type QueryValue = string | (string | null)[] | null | undefined
type MuralQuery = Record<string, QueryValue>

type MuralDependencies = {
  query: Ref<MuralQuery>
  navigate: (query: MuralQuery, replace: boolean) => Promise<unknown>
  fetchCampaigns?: typeof listPublicCampaigns
  fetchCategories?: typeof listPublicCampaignCategories
  fetchDetail?: typeof getPublicCampaignDetail
}

function queryString(value: QueryValue): string | undefined {
  return typeof value === 'string' ? value : undefined
}

function parsePage(value: QueryValue): number | null {
  const raw = queryString(value)
  if (raw === undefined) return 1
  if (!/^\d+$/.test(raw)) return null
  const page = Number(raw)
  return Number.isSafeInteger(page) && page > 0 && Number.isSafeInteger((page - 1) * pageSize) ? page : null
}

function withPage(query: MuralQuery, page: number): MuralQuery {
  const next = { ...query }
  if (page === 1) delete next.page
  else next.page = String(page)
  return next
}

export function useCampaignMural({
  query,
  navigate,
  fetchCampaigns = listPublicCampaigns,
  fetchCategories = listPublicCampaignCategories,
  fetchDetail = getPublicCampaignDetail,
}: MuralDependencies) {
  const campaigns = ref<Campaign[]>([])
  const progressById = ref<Record<string, number | null>>({})
  const categories = ref<CampaignCategory[]>([])
  const page = ref(1)
  const limit = ref(pageSize)
  const total = ref(0)
  const totalPages = ref(0)
  const loading = ref(true)
  const categoriesLoading = ref(true)
  const categoriesFailed = ref(false)
  const errorMessage = ref('')
  const categoryError = ref('')
  const requestFailedForCategory = ref(false)
  const focusResults = ref(false)
  const initialized = ref(false)
  const currentCategoryId = computed(() => queryString(query.value.categoria))
  const selectedCategory = computed(() => categories.value.find(({ id }) => id === currentCategoryId.value))
  let requestId = 0
  let suppressedQuery: string | null = null

  async function loadProgress(visibleCampaigns: Campaign[], activeRequest: number): Promise<void> {
    for (let offset = 0; offset < visibleCampaigns.length; offset += 4) {
      await Promise.all(visibleCampaigns.slice(offset, offset + 4).map(async (campaign) => {
        try {
          const detail = await fetchDetail(campaign.id)
          if (activeRequest !== requestId) return
          const percentage = detail.items.length
            ? Math.round(detail.items.reduce((sum, item) => sum + Math.min(item.percentage, 100), 0) / detail.items.length)
            : null
          progressById.value = { ...progressById.value, [campaign.id]: percentage }
        } catch {
          if (activeRequest === requestId) progressById.value = { ...progressById.value, [campaign.id]: null }
        }
      }))
      if (activeRequest !== requestId) return
    }
  }

  async function navigateWithoutReload(nextQuery: MuralQuery): Promise<void> {
    suppressedQuery = JSON.stringify(nextQuery)
    await navigate(nextQuery, true)
    await nextTick()
    if (JSON.stringify(query.value) === suppressedQuery) suppressedQuery = null
  }

  function canonicalQuery(source: MuralQuery): { query: MuralQuery; page: number; categoryId?: string } {
    const parsedPage = parsePage(source.page)
    const categoryValue = queryString(source.categoria)
    const categoryId = categoryValue && uuidPattern.test(categoryValue) ? categoryValue : undefined
    let next = { ...source }
    let pageNumber = parsedPage ?? 1
    if (parsedPage === null) next = withPage(next, 1)
    if (source.categoria !== undefined && !categoryId) delete next.categoria
    if (categoryId && !categories.value.some((category) => category.id === categoryId)) {
      next = withPage(next, 1)
      delete next.categoria
      pageNumber = 1
      categoryError.value = 'A categoria selecionada não está mais disponível. Exibindo todas as campanhas.'
    }
    return { query: next, page: pageNumber, categoryId: next.categoria ? categoryId : undefined }
  }

  async function load(source: MuralQuery, focus = false): Promise<void> {
    const thisRequest = ++requestId
    const canonical = canonicalQuery(source)
    if (JSON.stringify(canonical.query) !== JSON.stringify(source)) {
      await navigate(canonical.query, true)
      return
    }

    page.value = canonical.page
    loading.value = true
    errorMessage.value = ''
    requestFailedForCategory.value = false
    campaigns.value = []
    progressById.value = {}
    if (focus) focusResults.value = true

    try {
      const result = await fetchCampaigns(canonical.page, pageSize, canonical.categoryId)
      if (thisRequest !== requestId) return
      if (result.totalPages > 0 && canonical.page > result.totalPages) {
        const correctedQuery = withPage(source, result.totalPages)
        await navigateWithoutReload(correctedQuery)
        await load(correctedQuery, focus)
        return
      }
      if (result.totalPages === 0) {
        if (canonical.page !== 1) await navigateWithoutReload(withPage(source, 1))
        campaigns.value = result.campaigns
        page.value = 1
        limit.value = result.limit
        total.value = result.total
        totalPages.value = 0
        return
      }
      campaigns.value = result.campaigns
      void loadProgress(result.campaigns, thisRequest)
      page.value = result.page
      limit.value = result.limit
      total.value = result.total
      totalPages.value = result.totalPages
    } catch (error) {
      if (thisRequest !== requestId) return
      requestFailedForCategory.value = Boolean(canonical.categoryId)
      errorMessage.value = error instanceof Error ? error.message : 'Não foi possível carregar as campanhas.'
      if (canonical.categoryId && error instanceof CampaignApiError && error.status === 400) {
        errorMessage.value = 'A API não aceitou o filtro por categoria. Você pode voltar para todas as campanhas.'
      }
    } finally {
      if (thisRequest === requestId) loading.value = false
    }
  }

  async function initialize(): Promise<void> {
    try {
      categories.value = await fetchCategories()
    } catch {
      categoriesFailed.value = true
      categoryError.value = 'O filtro por categoria está indisponível no momento.'
    } finally {
      categoriesLoading.value = false
    }
    if (categoryError.value && query.value.categoria !== undefined) {
      const next = { ...query.value }
      delete next.categoria
      await navigate(withPage(next, 1), true)
    }
    initialized.value = true
    await load(query.value)
  }

  watch(() => [query.value.page, query.value.categoria], () => {
    if (suppressedQuery && JSON.stringify(query.value) === suppressedQuery) {
      suppressedQuery = null
      return
    }
    if (initialized.value) void load(query.value, true)
  })

  function goToPage(nextPage: number): void {
    if (nextPage < 1 || nextPage > totalPages.value || nextPage === page.value) return
    void navigate(withPage(query.value, nextPage), false)
  }

  function selectCategory(categoryId?: string): void {
    if (categoriesLoading.value) return
    const next = withPage(query.value, 1)
    if (categoryId) next.categoria = categoryId
    else delete next.categoria
    void navigate(next, false)
  }

  function retry(): void {
    void load(query.value)
  }

  function clearCategory(): void {
    selectCategory(undefined)
  }

  return {
    campaigns,
    progressById,
    categories,
    page,
    limit,
    total,
    totalPages,
    loading,
    categoriesLoading,
    categoriesFailed,
    errorMessage,
    categoryError,
    requestFailedForCategory,
    selectedCategory,
    focusResults,
    initialize,
    goToPage,
    selectCategory,
    retry,
    clearCategory,
    formatCampaignDate,
  }
}
