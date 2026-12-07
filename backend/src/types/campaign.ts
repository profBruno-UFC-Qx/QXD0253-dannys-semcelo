export const campaignStatuses = ['RASCUNHO', 'ATIVA', 'ENCERRADA'] as const

export type CampaignStatus = (typeof campaignStatuses)[number]

export type Campaign = {
  id: string
  administratorId: string
  title: string
  description: string
  photoUrl: string | null
  startsAt: Date
  endsAt: Date | null
  status: CampaignStatus
  createdAt: Date
  goals: CampaignGoal[]
  version: number
}

export type CampaignGoal = {
  itemId: string
  itemName: string
  unit: string
  targetQuantity: string
}

export type AdminCampaignSummary = {
  total: number
  active: number
  draft: number
  closed: number
  urgent: number
}

export type CampaignDetailItem = {
  itemId: string
  name: string
  unit: string
  targetQuantity: string
  receivedQuantity: string
  percentage: number
}

export type CampaignDetailRecord = {
  campaign: Campaign
  receivedByItem: Record<string, string>
}

export type PublicCampaignDetail = {
  campaign: Campaign
  items: CampaignDetailItem[]
}

export type CampaignGoalInput = {
  itemId: string
  targetQuantity: string
}

export type CampaignInput = {
  title: string
  description: string
  photoUrl?: string | null
  startsAt: Date
  endsAt?: Date | null
  status?: CampaignStatus
  goals?: CampaignGoalInput[]
}

export type CampaignReplacementInput = {
  title: string
  description: string
  photoUrl: string | null
  startsAt: Date
  endsAt: Date | null
  goals: CampaignGoalInput[]
}

export function isCampaignStatus(value: unknown): value is CampaignStatus {
  return typeof value === 'string' && campaignStatuses.some((status) => status === value)
}
