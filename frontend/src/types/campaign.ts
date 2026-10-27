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

export type CampaignInput = {
  title: string
  description: string
  photoUrl?: string | null
  startsAt: string
  endsAt?: string | null
}
