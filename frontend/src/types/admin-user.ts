import type { UserRole } from './auth'

export const userAuditActions = [
  'CONVITE_CRIADO',
  'PAPEL_ALTERADO',
  'CONTA_DESATIVADA',
  'CONTA_REATIVADA',
  'SESSOES_REVOGADAS',
  'REDEFINICAO_ENVIADA',
  'DADOS_ATUALIZADOS',
] as const

export type UserAuditAction = (typeof userAuditActions)[number]

export type UserStatusFilter = 'TODOS' | 'ATIVOS' | 'DESATIVADOS'
export type UserSortField = 'criadoEm' | 'nome' | 'papel'
export type SortDirection = 'asc' | 'desc'

export type AdminUserCounts = {
  campaigns: number
  donations: number
  inventoryMovements: number
}

export type AdminUser = {
  id: string
  name: string
  email: string
  phone: string | null
  role: UserRole
  active: boolean
  createdAt: string
  deactivatedAt: string | null
  hasPendingEmail: boolean
  hasPendingPasswordReset: boolean
  counts: AdminUserCounts
}

export type AdminUserSummary = {
  total: number
  active: number
  deactivated: number
  byRole: Record<UserRole, number>
}

export type AdminUserPage = {
  users: AdminUser[]
  summary: AdminUserSummary
  page: number
  limit: number
  total: number
  totalPages: number
}

export type AdminUserAddress = {
  street: string
  number: string | null
  complement: string | null
  district: string
  city: string
  state: string
  zipCode: string
  reference: string | null
}

export type AdminUserAuditActor = {
  id: string
  name: string
  email: string
}

export type AdminUserAuditEvent = {
  id: string
  action: UserAuditAction
  reason: string | null
  details: Record<string, unknown>
  createdAt: string
  administrator: AdminUserAuditActor
  targetUser: AdminUserAuditActor
}

export type AdminUserDetail = AdminUser & {
  notificationsEnabled: boolean
  notificationPreferences: string[]
  pendingEmail: string | null
  address: AdminUserAddress | null
  recentAudit: AdminUserAuditEvent[]
}

export type AdminUserAuditPage = {
  events: AdminUserAuditEvent[]
  page: number
  limit: number
  total: number
  totalPages: number
}

export type AdminUserListQuery = {
  search?: string
  role?: UserRole | ''
  status?: UserStatusFilter
  sortBy?: UserSortField
  sortDirection?: SortDirection
  page?: number
  limit?: number
}

export type AdminUserAuditQuery = {
  action?: UserAuditAction | ''
  targetUserId?: string
  search?: string
  page?: number
  limit?: number
}
