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

export type CampaignInput = {
  title: string
  description: string
  photoUrl?: string | null
  startsAt: string
  endsAt?: string | null
}
