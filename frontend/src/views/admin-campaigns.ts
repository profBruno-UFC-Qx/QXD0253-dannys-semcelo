import { listAdminCampaigns } from '../services/campaign-api'
import type { AdminCampaign, AdminCampaignItem, AdminCampaignPage, CampaignStatus } from '../types/campaign'

export function adminCampaignCategories(campaign: AdminCampaign, items: AdminCampaignItem[]): string[] {
  const names = campaign.goals.flatMap((goal) => {
    const category = items.find((item) => item.id === goal.itemId)?.categoryName
    return category ? [category] : []
  })
  return [...new Set(names)]
}

export function filterAdminCampaigns(
  campaigns: AdminCampaign[],
  status: CampaignStatus | 'TODAS',
  search: string,
  items: AdminCampaignItem[],
): AdminCampaign[] {
  const term = search.trim().toLocaleLowerCase('pt-BR')
  return campaigns.filter((campaign) => {
    if (status !== 'TODAS' && campaign.status !== status) return false
    if (!term) return true
    return [
      campaign.title,
      campaign.description,
      ...campaign.goals.map((goal) => goal.itemName),
      ...adminCampaignCategories(campaign, items),
    ].some((value) => value.toLocaleLowerCase('pt-BR').includes(term))
  })
}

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
