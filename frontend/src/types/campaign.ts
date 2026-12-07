export const campaignStatuses = ['RASCUNHO', 'ATIVA', 'ENCERRADA'] as const

export type CampaignStatus = (typeof campaignStatuses)[number]

export type Campaign = {
  id: string
  title: string
  description: string
  photoUrl: string | null
  startsAt: string
  endsAt: string | null
  status: CampaignStatus
  createdAt: string
}

export type CampaignPage = {
  campaigns: Campaign[]
  progressById: Record<string, number | null>
  page: number
  limit: number
  total: number
  totalPages: number
}

export type CampaignCategory = {
  id: string
  name: string
}

export type CampaignDetailItem = {
  itemId: string
  name: string
  unit: string
  targetQuantity: string
  receivedQuantity: string
  percentage: number
}

export type CampaignDetail = Campaign & {
  items: CampaignDetailItem[]
}

export type CampaignGoal = { itemId: string; itemName: string; unit: string; targetQuantity: string }
export type AdminCampaign = Campaign & { administratorId: string; version: number; goals: CampaignGoal[] }
export type AdminCampaignSummary = {
  total: number
  active: number
  draft: number
  closed: number
  urgent: number
}
export type AdminCampaignPage = Omit<CampaignPage, 'campaigns'> & {
  campaigns: AdminCampaign[]
  summary: AdminCampaignSummary
}
export type AdminCampaignItem = { id: string; name: string; unit: string; categoryId: string; categoryName: string; minimumQuantity?: string | null }

export type CampaignInput = {
  title: string
  description: string
  photoUrl?: string | null
  startsAt: string
  endsAt?: string | null
  goals?: Array<{ itemId: string; targetQuantity: string }>
}
