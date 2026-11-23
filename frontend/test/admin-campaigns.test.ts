import { describe, expect, it, vi } from 'vitest'
import { addCampaignGoalOnce, filterAdminCampaigns, loadAvailableAdminCampaignPage } from '../src/views/admin-campaigns'
import type { AdminCampaign, AdminCampaignItem, AdminCampaignPage } from '../src/types/campaign'

describe('admin campaign pagination', () => {
  it('loads the last available page after campaigns were removed elsewhere', async () => {
    const emptyPage: AdminCampaignPage = { campaigns: [], progressById: {}, page: 3, limit: 20, total: 21, totalPages: 2 }
    const lastPage: AdminCampaignPage = {
      campaigns: [{ id: 'campaign-21' } as AdminCampaignPage['campaigns'][number]],
      progressById: { 'campaign-21': 0 },
      page: 2, limit: 20, total: 21, totalPages: 2,
    }
    const fetchPage = vi.fn().mockResolvedValueOnce(emptyPage).mockResolvedValueOnce(lastPage)

    await expect(loadAvailableAdminCampaignPage('token', 3, 20, fetchPage)).resolves.toBe(lastPage)
    expect(fetchPage.mock.calls).toEqual([['token', 3, 20], ['token', 2, 20]])
  })

  it('keeps the empty state when no campaigns exist', async () => {
    const emptyPage: AdminCampaignPage = { campaigns: [], progressById: {}, page: 1, limit: 20, total: 0, totalPages: 0 }
    const fetchPage = vi.fn().mockResolvedValue(emptyPage)

    await expect(loadAvailableAdminCampaignPage('token', 1, 20, fetchPage)).resolves.toBe(emptyPage)
    expect(fetchPage).toHaveBeenCalledTimes(1)
  })
})

describe('campaign goal insertion', () => {
  it('fills an empty row once and prevents duplicate item goals', () => {
    const item = { id: 'item-1', name: 'Arroz', unit: 'kg', categoryId: 'cat-1', categoryName: 'Alimentos' }
    const once = addCampaignGoalOnce([{ itemId: '', targetQuantity: '' }], item, '12.5')
    expect(once).toHaveLength(1)
    expect(once[0]).toMatchObject({ itemId: item.id, targetQuantity: '12.5' })
    expect(addCampaignGoalOnce(once, item, '12.5')).toHaveLength(1)
  })
})

describe('admin campaign page filters', () => {
  const campaigns = [
    { title: 'Sertão Solidário', description: 'Apoio local', status: 'ATIVA', goals: [{ itemId: 'item-1', itemName: 'Arroz' }] },
    { title: 'Campanha do Agasalho', description: 'Roupas para famílias', status: 'RASCUNHO', goals: [{ itemId: 'item-2', itemName: 'Cobertor' }] },
  ] as AdminCampaign[]
  const items = [
    { id: 'item-1', categoryName: 'Alimentos' },
    { id: 'item-2', categoryName: 'Vestuário' },
  ] as AdminCampaignItem[]

  it('filters the loaded page by status and title, item or category', () => {
    expect(filterAdminCampaigns(campaigns, 'ATIVA', '', items)).toEqual([campaigns[0]])
    expect(filterAdminCampaigns(campaigns, 'TODAS', 'AGASALHO', items)).toEqual([campaigns[1]])
    expect(filterAdminCampaigns(campaigns, 'TODAS', 'arroz', items)).toEqual([campaigns[0]])
    expect(filterAdminCampaigns(campaigns, 'TODAS', 'vestuário', items)).toEqual([campaigns[1]])
  })
})
