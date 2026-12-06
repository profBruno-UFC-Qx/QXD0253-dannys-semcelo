import type { UserRole } from './auth.js'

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

export function isUserAuditAction(value: unknown): value is UserAuditAction {
  return typeof value === 'string' && userAuditActions.some((action) => action === value)
}

export const userStatusFilters = ['TODOS', 'ATIVOS', 'DESATIVADOS'] as const
export type UserStatusFilter = (typeof userStatusFilters)[number]

export function isUserStatusFilter(value: unknown): value is UserStatusFilter {
  return typeof value === 'string' && userStatusFilters.some((status) => status === value)
}

export const userSortFields = ['criadoEm', 'nome', 'papel'] as const
export type UserSortField = (typeof userSortFields)[number]

export function isUserSortField(value: unknown): value is UserSortField {
  return typeof value === 'string' && userSortFields.some((field) => field === value)
}

export type SortDirection = 'asc' | 'desc'

export type AdminUserCounts = {
  campaigns: number
  donations: number
  inventoryMovements: number
}

export type AdminUserListItem = {
  id: string
  name: string
  email: string
  phone: string | null
  role: UserRole
  active: boolean
  createdAt: Date
  deactivatedAt: Date | null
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

export type AdminUserListFilters = {
  search?: string
  role?: UserRole
  status: UserStatusFilter
  sortBy: UserSortField
  sortDirection: SortDirection
  page: number
  limit: number
}

export type AdminUserListResult = {
  users: AdminUserListItem[]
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
  createdAt: Date
  administrator: AdminUserAuditActor
  targetUser: AdminUserAuditActor
}

export type AdminUserDetail = AdminUserListItem & {
  notificationsEnabled: boolean
  notificationPreferences: string[]
  pendingEmail: string | null
  address: AdminUserAddress | null
  recentAudit: AdminUserAuditEvent[]
}

export type AdminUserAuditFilters = {
  action?: UserAuditAction
  targetUserId?: string
  search?: string
  page: number
  limit: number
}

export type AdminUserAuditListResult = {
  events: AdminUserAuditEvent[]
  page: number
  limit: number
  total: number
  totalPages: number
}
