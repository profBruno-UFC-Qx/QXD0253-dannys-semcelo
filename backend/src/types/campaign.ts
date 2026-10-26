export const campaignStatuses = ['RASCUNHO', 'ATIVA', 'ENCERRADA'] as const

export type CampaignStatus = (typeof campaignStatuses)[number]

export type Campaign = {
  id: string
  title: string
  description: string
  photoUrl: string | null
  startsAt: Date
  endsAt: Date | null
  status: CampaignStatus
  createdAt: Date
}

export type CampaignInput = {
  title: string
  description: string
  photoUrl?: string | null
  startsAt: Date
  endsAt?: Date | null
  status?: CampaignStatus
}

export function isCampaignStatus(value: unknown): value is CampaignStatus {
  return typeof value === 'string' && campaignStatuses.some((status) => status === value)
}
