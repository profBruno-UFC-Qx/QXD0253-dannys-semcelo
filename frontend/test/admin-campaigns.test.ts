import { describe, expect, it, vi } from 'vitest'
import { loadAvailableAdminCampaignPage } from '../src/views/admin-campaigns'
import type { AdminCampaignPage } from '../src/types/campaign'

describe('admin campaign pagination', () => {
  it('loads the last available page after campaigns were removed elsewhere', async () => {
    const emptyPage: AdminCampaignPage = { campaigns: [], page: 3, limit: 20, total: 21, totalPages: 2 }
    const lastPage: AdminCampaignPage = {
      campaigns: [{ id: 'campaign-21' } as AdminCampaignPage['campaigns'][number]],
      page: 2, limit: 20, total: 21, totalPages: 2,
    }
    const fetchPage = vi.fn().mockResolvedValueOnce(emptyPage).mockResolvedValueOnce(lastPage)

    await expect(loadAvailableAdminCampaignPage('token', 3, 20, fetchPage)).resolves.toBe(lastPage)
    expect(fetchPage.mock.calls).toEqual([['token', 3, 20], ['token', 2, 20]])
  })

  it('keeps the empty state when no campaigns exist', async () => {
    const emptyPage: AdminCampaignPage = { campaigns: [], page: 1, limit: 20, total: 0, totalPages: 0 }
    const fetchPage = vi.fn().mockResolvedValue(emptyPage)

    await expect(loadAvailableAdminCampaignPage('token', 1, 20, fetchPage)).resolves.toBe(emptyPage)
    expect(fetchPage).toHaveBeenCalledTimes(1)
  })
})
