import bcrypt from 'bcryptjs'
import { createHash, randomBytes } from 'node:crypto'
import { env } from '../config/env.js'
import {
  AdminUserConflictError,
  AdminUserNotFoundError,
  AdminUserReauthenticationError,
  AdminUserValidationError,
} from '../errors/admin-user.errors.js'
import {
  createAdminPasswordReset as persistAdminPasswordReset,
  createInvitedUser as persistInvitedUser,
  findActiveAdministratorPasswordHash,
  findAdminUserDetail as queryAdminUserDetail,
  listAdminUserAudit as queryAdminUserAudit,
  listAdminUsers as queryAdminUsers,
  revokeUserSessions as persistRevokeUserSessions,
  updateAdminUserData as persistAdminUserData,
  updateUserRole as persistUserRole,
  updateUserStatus as persistUserStatus,
} from '../repositories/admin-user.repository.js'
import { isUserRole, type UserRole } from '../types/auth.js'
import {
  isUserAuditAction,
  isUserSortField,
  isUserStatusFilter,
  type AdminUserAuditFilters,
  type AdminUserAuditListResult,
  type AdminUserDetail,
  type AdminUserListFilters,
  type AdminUserListItem,
  type AdminUserListResult,
} from '../types/admin-user.js'

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const tokenPattern = /^[a-f\d]{64}$/i
const inviteLifetimeMs = 24 * 60 * 60 * 1000
const resetLifetimeMs = 30 * 60 * 1000
const resetCooldownMs = 5 * 60 * 1000

const roleLabels: Record<UserRole, string> = {
  ADMINISTRADOR: 'Administrador',
  VOLUNTARIO: 'Voluntário',
  DOADOR: 'Doador',
}

export type AdminUserRepository = {
  listUsers: typeof queryAdminUsers
  findDetail: typeof queryAdminUserDetail
  findAdminPasswordHash: typeof findActiveAdministratorPasswordHash
  createInvitedUser: typeof persistInvitedUser
  updateRole: typeof persistUserRole
  updateStatus: typeof persistUserStatus
  revokeSessions: typeof persistRevokeUserSessions
  updateData: typeof persistAdminUserData
  createPasswordReset: typeof persistAdminPasswordReset
  listAudit: typeof queryAdminUserAudit
}

export type AdminUserServiceDependencies = {
  repository: AdminUserRepository
  hashPassword: (password: string) => Promise<string>
  comparePassword: (password: string, passwordHash: string) => Promise<boolean>
  generateToken: () => string
  generateRandomPassword: () => string
  now: () => Date
  webBaseUrl: string
}

const defaultDependencies: AdminUserServiceDependencies = {
  repository: {
    listUsers: queryAdminUsers,
    findDetail: queryAdminUserDetail,
    findAdminPasswordHash: findActiveAdministratorPasswordHash,
    createInvitedUser: persistInvitedUser,
    updateRole: persistUserRole,
    updateStatus: persistUserStatus,
    revokeSessions: persistRevokeUserSessions,
    updateData: persistAdminUserData,
    createPasswordReset: persistAdminPasswordReset,
    listAudit: queryAdminUserAudit,
  },
  hashPassword: (password) => bcrypt.hash(password, 12),
  comparePassword: bcrypt.compare,
  generateToken: () => randomBytes(32).toString('hex'),
  generateRandomPassword: () => randomBytes(32).toString('base64url'),
  now: () => new Date(),
  webBaseUrl: env.frontendUrl,
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

function normalizeReason(reason?: string | null): string | null {
  if (reason === undefined || reason === null) return null
  const trimmed = reason.trim()
  if (trimmed.length > 500) {
    throw new AdminUserValidationError('O motivo deve ter no máximo 500 caracteres.')
  }
  return trimmed.length > 0 ? trimmed : null
}

function normalizePhone(phone?: string | null): string | null {
  if (phone === undefined || phone === null) return null
  const digits = phone.replace(/\D/g, '')
  if (digits.length === 0) return null
  if (digits.length < 10 || digits.length > 11) {
    throw new AdminUserValidationError('Informe um telefone válido com DDD (10 ou 11 dígitos).')
  }
  return digits
}

function assertValidUuid(id: string, message = 'Identificador de usuário inválido.'): void {
  if (!uuidPattern.test(id)) {
    throw new AdminUserValidationError(message)
  }
}

async function verifyAdminPassword(
  administratorId: string,
  currentPassword: string | undefined,
  dependencies: AdminUserServiceDependencies,
): Promise<void> {
  if (typeof currentPassword !== 'string' || currentPassword.length === 0 || Buffer.byteLength(currentPassword, 'utf8') > 72) {
    throw new AdminUserReauthenticationError()
  }
  const passwordHash = await dependencies.repository.findAdminPasswordHash(administratorId)
  if (!passwordHash || !await dependencies.comparePassword(currentPassword, passwordHash)) {
    throw new AdminUserReauthenticationError()
  }
}

export async function listAdminUsers(
  input: Partial<AdminUserListFilters>,
  dependencies: AdminUserServiceDependencies = defaultDependencies,
): Promise<AdminUserListResult> {
  const page = input.page ?? 1
  const limit = input.limit ?? 20
  if (!Number.isInteger(page) || page < 1) {
    throw new AdminUserValidationError('A página deve ser um número inteiro positivo.')
  }
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new AdminUserValidationError('O limite deve ser um número inteiro entre 1 e 100.')
  }

  const search = input.search?.trim()
  if (search && search.length > 120) {
    throw new AdminUserValidationError('O termo de busca deve ter no máximo 120 caracteres.')
  }
  if (input.role !== undefined && !isUserRole(input.role)) {
    throw new AdminUserValidationError('Informe um papel válido para filtro.')
  }
  const status = input.status ?? 'TODOS'
  if (!isUserStatusFilter(status)) {
    throw new AdminUserValidationError('Informe um status válido para filtro.')
  }
  const sortBy = input.sortBy ?? 'criadoEm'
  if (!isUserSortField(sortBy)) {
    throw new AdminUserValidationError('Campo de ordenação inválido.')
  }
  const sortDirection = input.sortDirection ?? (sortBy === 'criadoEm' ? 'desc' : 'asc')
  if (sortDirection !== 'asc' && sortDirection !== 'desc') {
    throw new AdminUserValidationError('Direção de ordenação inválida.')
  }

  return dependencies.repository.listUsers(
    {
      ...(search ? { search } : {}),
      ...(input.role ? { role: input.role } : {}),
      status,
      sortBy,
      sortDirection,
      page,
      limit,
    },
    dependencies.now(),
  )
}

export async function getAdminUserDetail(
  userId: string,
  dependencies: AdminUserServiceDependencies = defaultDependencies,
): Promise<AdminUserDetail> {
  assertValidUuid(userId)
  const detail = await dependencies.repository.findDetail(userId, dependencies.now())
  if (!detail) throw new AdminUserNotFoundError()
  return detail
}

export async function inviteUser(
  administratorId: string,
  input: {
    name: string
    email: string
    phone?: string | null
    role: UserRole
    reason?: string | null
    currentPassword?: string
  },
  dependencies: AdminUserServiceDependencies = defaultDependencies,
): Promise<AdminUserListItem> {
  const name = input.name.trim()
  if (name.length === 0 || name.length > 255) {
    throw new AdminUserValidationError('Informe um nome válido com até 255 caracteres.')
  }
  const email = input.email.trim().toLowerCase()
  if (email.length > 255 || !emailPattern.test(email)) {
    throw new AdminUserValidationError('Informe um e-mail válido com até 255 caracteres.')
  }
  if (!isUserRole(input.role)) {
    throw new AdminUserValidationError('Informe um papel válido.')
  }
  const phone = normalizePhone(input.phone)
  const reason = normalizeReason(input.reason)

  if (input.role === 'ADMINISTRADOR') {
    await verifyAdminPassword(administratorId, input.currentPassword, dependencies)
  }

  const token = dependencies.generateToken()
  if (!tokenPattern.test(token)) {
    throw new Error('O gerador de token produziu um valor inválido.')
  }
  const now = dependencies.now()
  const inviteUrl = new URL('/redefinir-senha', dependencies.webBaseUrl)
  inviteUrl.searchParams.set('token', token)
  inviteUrl.searchParams.set('convite', '1')

  const passwordHash = await dependencies.hashPassword(dependencies.generateRandomPassword())

  return dependencies.repository.createInvitedUser({
    administratorId,
    name,
    email,
    phone,
    role: input.role,
    roleLabel: roleLabels[input.role],
    passwordHash,
    tokenHash: hashToken(token),
    expiresAt: new Date(now.getTime() + inviteLifetimeMs),
    inviteUrl: inviteUrl.toString(),
    reason,
    now,
  })
}

export async function changeUserRole(
  administratorId: string,
  targetUserId: string,
  input: { role: UserRole; reason?: string | null; currentPassword?: string },
  dependencies: AdminUserServiceDependencies = defaultDependencies,
): Promise<AdminUserListItem> {
  assertValidUuid(targetUserId)
  if (!isUserRole(input.role)) {
    throw new AdminUserValidationError('Informe um papel válido.')
  }
  if (administratorId === targetUserId) {
    throw new AdminUserConflictError(
      'Você não pode alterar o próprio papel de acesso.',
      'AUTO_ALTERACAO_NAO_PERMITIDA',
    )
  }
  const reason = normalizeReason(input.reason)

  if (input.role === 'ADMINISTRADOR') {
    await verifyAdminPassword(administratorId, input.currentPassword, dependencies)
  }

  const updated = await dependencies.repository.updateRole({
    administratorId,
    targetUserId,
    role: input.role,
    reason,
    now: dependencies.now(),
  })
  if (!updated) throw new AdminUserNotFoundError()
  return updated
}

export async function changeUserStatus(
  administratorId: string,
  targetUserId: string,
  input: { active: boolean; reason?: string | null },
  dependencies: AdminUserServiceDependencies = defaultDependencies,
): Promise<AdminUserListItem> {
  assertValidUuid(targetUserId)
  if (administratorId === targetUserId) {
    throw new AdminUserConflictError(
      'Você não pode desativar ou alterar o status da própria conta.',
      'AUTO_DESATIVACAO_NAO_PERMITIDA',
    )
  }
  const reason = normalizeReason(input.reason)

  const updated = await dependencies.repository.updateStatus({
    administratorId,
    targetUserId,
    active: input.active,
    reason,
    now: dependencies.now(),
  })
  if (!updated) throw new AdminUserNotFoundError()
  return updated
}

export async function revokeUserSessions(
  administratorId: string,
  targetUserId: string,
  input: { reason?: string | null } = {},
  dependencies: AdminUserServiceDependencies = defaultDependencies,
): Promise<AdminUserListItem> {
  assertValidUuid(targetUserId)
  if (administratorId === targetUserId) {
    throw new AdminUserConflictError(
      'Para encerrar sua própria sessão, utilize a opção Sair no menu.',
      'AUTO_ALTERACAO_NAO_PERMITIDA',
    )
  }
  const reason = normalizeReason(input.reason)

  const updated = await dependencies.repository.revokeSessions({
    administratorId,
    targetUserId,
    reason,
    now: dependencies.now(),
  })
  if (!updated) throw new AdminUserNotFoundError()
  return updated
}

export async function updateAdminUser(
  administratorId: string,
  targetUserId: string,
  input: { name: string; phone?: string | null; reason?: string | null },
  dependencies: AdminUserServiceDependencies = defaultDependencies,
): Promise<AdminUserListItem> {
  assertValidUuid(targetUserId)
  const name = input.name.trim()
  if (name.length === 0 || name.length > 255) {
    throw new AdminUserValidationError('Informe um nome válido com até 255 caracteres.')
  }
  const phone = normalizePhone(input.phone)
  const reason = normalizeReason(input.reason)

  const updated = await dependencies.repository.updateData({
    administratorId,
    targetUserId,
    name,
    phone,
    reason,
    now: dependencies.now(),
  })
  if (!updated) throw new AdminUserNotFoundError()
  return updated
}

export async function triggerAdminPasswordReset(
  administratorId: string,
  targetUserId: string,
  input: { reason?: string | null } = {},
  dependencies: AdminUserServiceDependencies = defaultDependencies,
): Promise<{ email: string }> {
  assertValidUuid(targetUserId)
  const reason = normalizeReason(input.reason)
  const token = dependencies.generateToken()
  if (!tokenPattern.test(token)) {
    throw new Error('O gerador de token produziu um valor inválido.')
  }
  const now = dependencies.now()
  const resetUrl = new URL('/redefinir-senha', dependencies.webBaseUrl)
  resetUrl.searchParams.set('token', token)

  const result = await dependencies.repository.createPasswordReset({
    administratorId,
    targetUserId,
    tokenHash: hashToken(token),
    expiresAt: new Date(now.getTime() + resetLifetimeMs),
    cooldownBefore: new Date(now.getTime() - resetCooldownMs),
    resetUrl: resetUrl.toString(),
    reason,
    now,
  })
  if (!result) throw new AdminUserNotFoundError()
  return result
}

export async function listAdminUserAudit(
  input: Partial<AdminUserAuditFilters>,
  dependencies: AdminUserServiceDependencies = defaultDependencies,
): Promise<AdminUserAuditListResult> {
  const page = input.page ?? 1
  const limit = input.limit ?? 20
  if (!Number.isInteger(page) || page < 1) {
    throw new AdminUserValidationError('A página deve ser um número inteiro positivo.')
  }
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new AdminUserValidationError('O limite deve ser um número inteiro entre 1 e 100.')
  }
  if (input.action !== undefined && !isUserAuditAction(input.action)) {
    throw new AdminUserValidationError('Tipo de ação de auditoria inválido.')
  }
  if (input.targetUserId !== undefined) {
    assertValidUuid(input.targetUserId, 'Identificador do usuário alvo inválido.')
  }
  const search = input.search?.trim()
  if (search && search.length > 120) {
    throw new AdminUserValidationError('O termo de busca deve ter no máximo 120 caracteres.')
  }

  return dependencies.repository.listAudit({
    ...(input.action ? { action: input.action } : {}),
    ...(input.targetUserId ? { targetUserId: input.targetUserId } : {}),
    ...(search ? { search } : {}),
    page,
    limit,
  })
}
