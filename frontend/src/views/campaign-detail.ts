import { ref, watch, type Ref } from 'vue'
import { CampaignApiError, getPublicCampaignDetail } from '../services/campaign-api'
import type { CampaignDetail, CampaignDetailItem } from '../types/campaign'

type CampaignDetailLoader = typeof getPublicCampaignDetail

export function useCampaignDetail(campaignId: Ref<string>, fetchDetail: CampaignDetailLoader = getPublicCampaignDetail) {
  const campaign = ref<CampaignDetail | null>(null)
  const loading = ref(true)
  const notFound = ref(false)
  const errorMessage = ref('')
  let requestId = 0

  async function load(id: string): Promise<void> {
    const currentRequest = ++requestId
    campaign.value = null
    loading.value = true
    notFound.value = false
    errorMessage.value = ''
    try {
      const loadedCampaign = await fetchDetail(id)
      if (currentRequest !== requestId) return
      campaign.value = loadedCampaign
    } catch (error) {
      if (currentRequest !== requestId) return
      if (error instanceof CampaignApiError && error.status === 404) {
        notFound.value = true
      } else {
        errorMessage.value = error instanceof Error
          ? error.message
          : 'Não foi possível carregar os detalhes da campanha.'
      }
    } finally {
      if (currentRequest === requestId) loading.value = false
    }
  }

  watch(campaignId, (id) => { void load(id) }, { immediate: true })

  function retry(): void {
    void load(campaignId.value)
  }

  return { campaign, loading, notFound, errorMessage, retry }
}

export function clampProgress(percentage: number): number {
  return Number.isFinite(percentage) ? Math.min(100, Math.max(0, percentage)) : 0
}

export function averageCampaignProgress(items: CampaignDetailItem[]): number | null {
  if (items.length === 0) return null
  return Math.round(items.reduce((sum, item) => sum + clampProgress(item.percentage), 0) / items.length)
}

export function formatCampaignQuantity(quantity: string): string {
  const value = Number(quantity)
  if (!Number.isFinite(value)) return quantity
  return new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 3 }).format(value)
}

export function formatCampaignPercentage(percentage: number): string {
  return new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(percentage)
}

export function getMuralReturnLocation(query: Record<string, unknown>): {
  path: string
  query: { page?: string; categoria?: string }
} {
  const returnQuery: { page?: string; categoria?: string } = {}
  if (typeof query.page === 'string') returnQuery.page = query.page
  if (typeof query.categoria === 'string') returnQuery.categoria = query.categoria
  return { path: '/', query: returnQuery }
}
