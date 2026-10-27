import { listAdminCampaigns } from '../services/campaign-api'
import type { AdminCampaignPage } from '../types/campaign'

export async function loadAvailableAdminCampaignPage(
  token: string,
  requestedPage: number,
  limit: number,
  fetchPage: typeof listAdminCampaigns = listAdminCampaigns,
): Promise<AdminCampaignPage> {
  let page = requestedPage
  while (true) {
    const result = await fetchPage(token, page, limit)
    if (result.total === 0 || result.campaigns.length > 0 || page <= result.totalPages) return result
    page = result.totalPages
  }
}
