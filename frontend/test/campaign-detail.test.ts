import { nextTick, ref } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import { CampaignApiError } from '../src/services/campaign-api'
import type { CampaignDetail } from '../src/types/campaign'
import { useCampaignDetail, getMuralReturnLocation, formatCampaignQuantity, clampProgress, averageCampaignProgress } from '../src/views/campaign-detail'

const detail: CampaignDetail = {
  id: 'campaign-1', title: 'Campanha', description: 'Descrição', photoUrl: null,
  startsAt: '2026-10-26', endsAt: null, status: 'ATIVA', createdAt: '2026-10-01T00:00:00.000Z',
  items: [{ itemId: 'item-1', name: 'Arroz', unit: 'kg', targetQuantity: '500', receivedQuantity: '320', percentage: 64 }],
}

async function settle() {
  await Promise.resolve()
  await nextTick()
  await Promise.resolve()
}

describe('campaign detail', () => {
  it('loads campaign details from the current route ID', async () => {
    const campaignId = ref('campaign-1')
    const fetchDetail = vi.fn().mockResolvedValue(detail)
    const state = useCampaignDetail(campaignId, fetchDetail as never)
    await settle()
    expect(fetchDetail).toHaveBeenCalledWith('campaign-1')
    expect(state.campaign.value).toEqual(detail)
    expect(state.loading.value).toBe(false)
  })

  it('shows an unavailable state for 404 without exposing backend details', async () => {
    const state = useCampaignDetail(ref('missing'), vi.fn().mockRejectedValue(
      new CampaignApiError('Campanha interna inexistente.', 404),
    ) as never)
    await settle()
    expect(state.notFound.value).toBe(true)
    expect(state.errorMessage.value).toBe('')
  })

  it('retries network failures and preserves an empty item list', async () => {
    const fetchDetail = vi.fn().mockRejectedValueOnce(new Error('Falha de rede')).mockResolvedValueOnce({ ...detail, items: [] })
    const state = useCampaignDetail(ref('campaign-1'), fetchDetail as never)
    await settle()
    expect(state.errorMessage.value).toContain('Falha de rede')
    state.retry()
    await settle()
    expect(state.campaign.value?.items).toEqual([])
    expect(state.errorMessage.value).toBe('')
  })

  it('ignores an old response after the route ID changes', async () => {
    let resolveOld!: (value: CampaignDetail) => void
    let resolveNew!: (value: CampaignDetail) => void
    const oldRequest = new Promise<CampaignDetail>((resolve) => { resolveOld = resolve })
    const newRequest = new Promise<CampaignDetail>((resolve) => { resolveNew = resolve })
    const fetchDetail = vi.fn().mockReturnValueOnce(oldRequest).mockReturnValueOnce(newRequest)
    const campaignId = ref('campaign-old')
    const state = useCampaignDetail(campaignId, fetchDetail as never)
    await settle()
    campaignId.value = 'campaign-new'
    await settle()
    resolveNew({ ...detail, id: 'campaign-new', title: 'Nova campanha' })
    await settle()
    resolveOld({ ...detail, id: 'campaign-old', title: 'Campanha antiga' })
    await settle()
    expect(state.campaign.value?.id).toBe('campaign-new')
  })

  it('clamps only the visual progress and formats decimal quantities in pt-BR', () => {
    expect(clampProgress(0)).toBe(0)
    expect(clampProgress(64)).toBe(64)
    expect(clampProgress(120)).toBe(100)
    expect(formatCampaignQuantity('320.125')).toBe('320,125')
    expect(averageCampaignProgress([])).toBeNull()
    expect(averageCampaignProgress([
      detail.items[0]!,
      { ...detail.items[0]!, itemId: 'item-2', percentage: 120 },
    ])).toBe(82)
  })

  it('returns to the mural while preserving the originating page and category', () => {
    expect(getMuralReturnLocation({ page: '3', categoria: 'category-id' })).toEqual({
      path: '/', query: { page: '3', categoria: 'category-id' },
    })
    expect(getMuralReturnLocation({})).toEqual({ path: '/', query: {} })
  })
})
