import { httpFetch as fetch } from './http-client'
import { isUserRole } from '../types/auth'
import {
  userAuditActions,
  type AdminUser,
  type AdminUserAddress,
  type AdminUserAuditActor,
  type AdminUserAuditEvent,
  type AdminUserAuditPage,
  type AdminUserAuditQuery,
  type AdminUserDetail,
  type AdminUserListQuery,
  type AdminUserPage,
  type AdminUserSummary,
  type UserAuditAction,
} from '../types/admin-user'
import type { UserRole } from '../types/auth'

export class AdminUserApiError extends Error {
  readonly status: number
  readonly code?: string

  constructor(message: string, status: number, code?: string) {
    super(message)
    this.name = 'AdminUserApiError'
    this.status = status
    this.code = code
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isUserAuditAction(value: unknown): value is UserAuditAction {
  return typeof value === 'string' && userAuditActions.some((action) => action === value)
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string'
}

async function readError(response: Response): Promise<AdminUserApiError> {
  try {
    const body: unknown = await response.json()
    if (isRecord(body) && typeof body.erro === 'string') {
      return new AdminUserApiError(
        body.erro,
        response.status,
        typeof body.codigo === 'string' ? body.codigo : undefined,
      )
    }
  } catch {
    // Keep a safe fallback when the API response is not JSON.
  }
  return new AdminUserApiError('Não foi possível concluir a operação de usuários.', response.status)
}

async function sendRequest(path: string, token: string, init: RequestInit = {}): Promise<unknown> {
  if (!token) throw new Error('Sessão administrativa inválida.')
  const headers: Record<string, string> = {
    ...(init.headers as Record<string, string> | undefined),
    Authorization: `Bearer ${token}`,
  }
  const response = await fetch(path, { ...init, headers })
  if (!response.ok) throw await readError(response)
  if (response.status === 204) return null
  try {
    return await response.json()
  } catch {
    throw new Error('Resposta inválida da API de usuários.')
  }
}

function parseUser(value: unknown): AdminUser | null {
  if (!isRecord(value)) return null
  const counts = value.contagens
  if (
    typeof value.id !== 'string'
    || typeof value.nome !== 'string'
    || typeof value.email !== 'string'
    || !isNullableString(value.telefone)
    || !isUserRole(value.papel)
    || typeof value.ativo !== 'boolean'
    || typeof value.criadoEm !== 'string'
    || !isNullableString(value.desativadoEm)
    || typeof value.verificacaoEmailPendente !== 'boolean'
    || typeof value.redefinicaoSenhaPendente !== 'boolean'
    || !isRecord(counts)
    || !Number.isSafeInteger(counts.campanhas)
    || !Number.isSafeInteger(counts.doacoes)
    || !Number.isSafeInteger(counts.movimentacoesEstoque)
  ) {
    return null
  }
  return {
    id: value.id,
    name: value.nome,
    email: value.email,
    phone: value.telefone,
    role: value.papel,
    active: value.ativo,
    createdAt: value.criadoEm,
    deactivatedAt: value.desativadoEm,
    hasPendingEmail: value.verificacaoEmailPendente,
    hasPendingPasswordReset: value.redefinicaoSenhaPendente,
    counts: {
      campaigns: counts.campanhas as number,
      donations: counts.doacoes as number,
      inventoryMovements: counts.movimentacoesEstoque as number,
    },
  }
}

function parseSummary(value: unknown): AdminUserSummary | null {
  if (!isRecord(value) || !isRecord(value.porPapel)) return null
  const byRole = value.porPapel
  if (
    !Number.isSafeInteger(value.total)
    || !Number.isSafeInteger(value.ativos)
    || !Number.isSafeInteger(value.desativados)
    || !Number.isSafeInteger(byRole.ADMINISTRADOR)
    || !Number.isSafeInteger(byRole.VOLUNTARIO)
    || !Number.isSafeInteger(byRole.DOADOR)
  ) {
    return null
  }
  return {
    total: value.total as number,
    active: value.ativos as number,
    deactivated: value.desativados as number,
    byRole: {
      ADMINISTRADOR: byRole.ADMINISTRADOR as number,
      VOLUNTARIO: byRole.VOLUNTARIO as number,
      DOADOR: byRole.DOADOR as number,
    },
  }
}

function parseActor(value: unknown): AdminUserAuditActor | null {
  if (
    !isRecord(value)
    || typeof value.id !== 'string'
    || typeof value.nome !== 'string'
    || typeof value.email !== 'string'
  ) {
    return null
  }
  return { id: value.id, name: value.nome, email: value.email }
}

function parseAuditEvent(value: unknown): AdminUserAuditEvent | null {
  if (!isRecord(value)) return null
  const administrator = parseActor(value.administrador)
  const targetUser = parseActor(value.usuarioAlvo)
  if (
    typeof value.id !== 'string'
    || !isUserAuditAction(value.acao)
    || !isNullableString(value.motivo)
    || !isRecord(value.detalhes)
    || typeof value.criadoEm !== 'string'
    || !administrator
    || !targetUser
  ) {
    return null
  }
  return {
    id: value.id,
    action: value.acao,
    reason: value.motivo,
    details: value.detalhes,
    createdAt: value.criadoEm,
    administrator,
    targetUser,
  }
}

function parseAddress(value: unknown): AdminUserAddress | null {
  if (value === null) return null
  if (
    !isRecord(value)
    || typeof value.logradouro !== 'string'
    || !isNullableString(value.numero)
    || !isNullableString(value.complemento)
    || typeof value.bairro !== 'string'
    || typeof value.cidade !== 'string'
    || typeof value.uf !== 'string'
    || typeof value.cep !== 'string'
    || !isNullableString(value.pontoReferencia)
  ) {
    return null
  }
  return {
    street: value.logradouro,
    number: value.numero,
    complement: value.complemento,
    district: value.bairro,
    city: value.cidade,
    state: value.uf,
    zipCode: value.cep,
    reference: value.pontoReferencia,
  }
}

function parseUserPage(value: unknown): AdminUserPage {
  if (
    !isRecord(value)
    || !Array.isArray(value.usuarios)
    || !Number.isSafeInteger(value.pagina)
    || !Number.isSafeInteger(value.limite)
    || !Number.isSafeInteger(value.total)
    || !Number.isSafeInteger(value.totalPaginas)
  ) {
    throw new Error('Resposta inválida da API de usuários.')
  }
  const summary = parseSummary(value.resumo)
  const users = value.usuarios.map(parseUser)
  if (!summary || users.some((user) => user === null)) {
    throw new Error('Resposta inválida da API de usuários.')
  }
  return {
    users: users as AdminUser[],
    summary,
    page: value.pagina as number,
    limit: value.limite as number,
    total: value.total as number,
    totalPages: value.totalPaginas as number,
  }
}

function parseUserDetail(value: unknown): AdminUserDetail {
  if (!isRecord(value) || !isRecord(value.usuario)) {
    throw new Error('Resposta inválida da API de usuários.')
  }
  const raw = value.usuario
  const base = parseUser(raw)
  if (
    !base
    || typeof raw.notificacoesAtivas !== 'boolean'
    || !Array.isArray(raw.preferenciasNotificacao)
    || raw.preferenciasNotificacao.some((item) => typeof item !== 'string')
    || !isNullableString(raw.emailPendente)
    || !Array.isArray(raw.auditoriaRecente)
  ) {
    throw new Error('Resposta inválida da API de usuários.')
  }
  const address = raw.endereco === null ? null : parseAddress(raw.endereco)
  if (raw.endereco !== null && !address) {
    throw new Error('Resposta inválida da API de usuários.')
  }
  const recentAudit = raw.auditoriaRecente.map(parseAuditEvent)
  if (recentAudit.some((event) => event === null)) {
    throw new Error('Resposta inválida da API de usuários.')
  }
  return {
    ...base,
    notificationsEnabled: raw.notificacoesAtivas,
    notificationPreferences: raw.preferenciasNotificacao as string[],
    pendingEmail: raw.emailPendente,
    address,
    recentAudit: recentAudit as AdminUserAuditEvent[],
  }
}

function parseAuditPage(value: unknown): AdminUserAuditPage {
  if (
    !isRecord(value)
    || !Array.isArray(value.eventos)
    || !Number.isSafeInteger(value.pagina)
    || !Number.isSafeInteger(value.limite)
    || !Number.isSafeInteger(value.total)
    || !Number.isSafeInteger(value.totalPaginas)
  ) {
    throw new Error('Resposta inválida da auditoria de usuários.')
  }
  const events = value.eventos.map(parseAuditEvent)
  if (events.some((event) => event === null)) {
    throw new Error('Resposta inválida da auditoria de usuários.')
  }
  return {
    events: events as AdminUserAuditEvent[],
    page: value.pagina as number,
    limit: value.limite as number,
    total: value.total as number,
    totalPages: value.totalPaginas as number,
  }
}

function parseMutationUser(value: unknown): { user: AdminUser; message: string } {
  if (!isRecord(value) || typeof value.mensagem !== 'string') {
    throw new Error('Resposta inválida da API de usuários.')
  }
  const user = parseUser(value.usuario)
  if (!user) throw new Error('Resposta inválida da API de usuários.')
  return { user, message: value.mensagem }
}

export async function listAdminUsers(token: string, query: AdminUserListQuery = {}): Promise<AdminUserPage> {
  const params = new URLSearchParams()
  if (query.search?.trim()) params.set('busca', query.search.trim())
  if (query.role) params.set('papel', query.role)
  if (query.status) params.set('status', query.status)
  if (query.sortBy) params.set('ordenarPor', query.sortBy)
  if (query.sortDirection) params.set('direcao', query.sortDirection)
  if (query.page) params.set('page', String(query.page))
  if (query.limit) params.set('limit', String(query.limit))
  const suffix = params.toString() ? `?${params.toString()}` : ''
  return parseUserPage(await sendRequest(`/api/admin/usuarios${suffix}`, token))
}

export async function getAdminUserDetail(token: string, userId: string): Promise<AdminUserDetail> {
  return parseUserDetail(await sendRequest(`/api/admin/usuarios/${encodeURIComponent(userId)}`, token))
}

export async function inviteAdminUser(
  token: string,
  input: {
    name: string
    email: string
    phone?: string
    role: UserRole
    reason?: string
    currentPassword?: string
  },
): Promise<{ user: AdminUser; message: string }> {
  return parseMutationUser(await sendRequest('/api/admin/usuarios', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      nome: input.name,
      email: input.email,
      ...(input.phone?.trim() ? { telefone: input.phone.trim() } : { telefone: null }),
      papel: input.role,
      ...(input.reason?.trim() ? { motivo: input.reason.trim() } : {}),
      ...(input.currentPassword !== undefined ? { senhaAtual: input.currentPassword } : {}),
    }),
  }))
}

export async function updateAdminUserRole(
  token: string,
  userId: string,
  input: { role: UserRole; reason?: string; currentPassword?: string },
): Promise<{ user: AdminUser; message: string }> {
  return parseMutationUser(await sendRequest(`/api/admin/usuarios/${encodeURIComponent(userId)}/papel`, token, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      papel: input.role,
      ...(input.reason?.trim() ? { motivo: input.reason.trim() } : {}),
      ...(input.currentPassword !== undefined ? { senhaAtual: input.currentPassword } : {}),
    }),
  }))
}

export async function updateAdminUserStatus(
  token: string,
  userId: string,
  input: { active: boolean; reason?: string },
): Promise<{ user: AdminUser; message: string }> {
  return parseMutationUser(await sendRequest(`/api/admin/usuarios/${encodeURIComponent(userId)}/status`, token, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ativo: input.active,
      ...(input.reason?.trim() ? { motivo: input.reason.trim() } : {}),
    }),
  }))
}

export async function updateAdminUserData(
  token: string,
  userId: string,
  input: { name: string; phone?: string; reason?: string },
): Promise<{ user: AdminUser; message: string }> {
  return parseMutationUser(await sendRequest(`/api/admin/usuarios/${encodeURIComponent(userId)}`, token, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      nome: input.name,
      telefone: input.phone?.trim() ? input.phone.trim() : null,
      ...(input.reason?.trim() ? { motivo: input.reason.trim() } : {}),
    }),
  }))
}

export async function revokeAdminUserSessions(
  token: string,
  userId: string,
  reason?: string,
): Promise<{ user: AdminUser; message: string }> {
  return parseMutationUser(await sendRequest(`/api/admin/usuarios/${encodeURIComponent(userId)}/revogar-sessoes`, token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(reason?.trim() ? { motivo: reason.trim() } : {}),
  }))
}

export async function triggerAdminUserPasswordReset(
  token: string,
  userId: string,
  reason?: string,
): Promise<string> {
  const response = await sendRequest(`/api/admin/usuarios/${encodeURIComponent(userId)}/redefinir-senha`, token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(reason?.trim() ? { motivo: reason.trim() } : {}),
  })
  if (!isRecord(response) || typeof response.mensagem !== 'string') {
    throw new Error('Resposta inválida da API de usuários.')
  }
  return response.mensagem
}

export async function listAdminUserAudit(
  token: string,
  query: AdminUserAuditQuery = {},
): Promise<AdminUserAuditPage> {
  const params = new URLSearchParams()
  if (query.action) params.set('acao', query.action)
  if (query.targetUserId) params.set('usuarioId', query.targetUserId)
  if (query.search?.trim()) params.set('busca', query.search.trim())
  if (query.page) params.set('page', String(query.page))
  if (query.limit) params.set('limit', String(query.limit))
  const suffix = params.toString() ? `?${params.toString()}` : ''
  return parseAuditPage(await sendRequest(`/api/admin/usuarios/auditoria${suffix}`, token))
}
