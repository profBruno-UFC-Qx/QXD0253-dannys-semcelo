import { isConcurrentDatabaseError } from '../utils/database-error.js'
import type { NextFunction, Request, RequestHandler, Response } from 'express'
import {
  AdminUserConflictError,
  AdminUserNotFoundError,
  AdminUserReauthenticationError,
  AdminUserValidationError,
} from '../errors/admin-user.errors.js'
import {
  changeUserRole,
  changeUserStatus,
  getAdminUserDetail,
  inviteUser,
  listAdminUserAudit,
  listAdminUsers,
  revokeUserSessions,
  triggerAdminPasswordReset,
  updateAdminUser,
} from '../services/admin-user.service.js'
import { isUserRole } from '../types/auth.js'
import {
  isUserAuditAction,
  isUserSortField,
  isUserStatusFilter,
  type AdminUserAuditEvent,
  type AdminUserDetail,
  type AdminUserListItem,
} from '../types/admin-user.js'

export type AdminUserOperations = {
  listUsers: typeof listAdminUsers
  getUserDetail: typeof getAdminUserDetail
  inviteUser: typeof inviteUser
  changeUserRole: typeof changeUserRole
  changeUserStatus: typeof changeUserStatus
  revokeUserSessions: typeof revokeUserSessions
  updateAdminUser: typeof updateAdminUser
  triggerPasswordReset: typeof triggerAdminPasswordReset
  listAudit: typeof listAdminUserAudit
}

const defaultOperations: AdminUserOperations = {
  listUsers: listAdminUsers,
  getUserDetail: getAdminUserDetail,
  inviteUser,
  changeUserRole,
  changeUserStatus,
  revokeUserSessions,
  updateAdminUser,
  triggerPasswordReset: triggerAdminPasswordReset,
  listAudit: listAdminUserAudit,
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function hasOnlyAllowedFields(body: Record<string, unknown>, allowed: string[]): boolean {
  return Object.keys(body).every((key) => allowed.includes(key))
}

function parsePositiveInt(value: unknown, fallback: number): number | null {
  if (value === undefined) return fallback
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) return null
  const parsed = Number(value)
  return Number.isSafeInteger(parsed) ? parsed : null
}

function parseOptionalString(value: unknown): string | null | undefined | false {
  if (value === undefined) return undefined
  if (value === null) return null
  if (typeof value !== 'string') return false
  return value
}

function getParamId(request: Request): string {
  return typeof request.params.id === 'string' ? request.params.id : ''
}

function toApiUser(user: AdminUserListItem) {
  return {
    id: user.id,
    nome: user.name,
    email: user.email,
    telefone: user.phone,
    papel: user.role,
    ativo: user.active,
    criadoEm: user.createdAt,
    desativadoEm: user.deactivatedAt,
    verificacaoEmailPendente: user.hasPendingEmail,
    redefinicaoSenhaPendente: user.hasPendingPasswordReset,
    contagens: {
      campanhas: user.counts.campaigns,
      doacoes: user.counts.donations,
      movimentacoesEstoque: user.counts.inventoryMovements,
    },
  }
}

function toApiAuditEvent(event: AdminUserAuditEvent) {
  return {
    id: event.id,
    acao: event.action,
    motivo: event.reason,
    detalhes: event.details,
    criadoEm: event.createdAt,
    administrador: {
      id: event.administrator.id,
      nome: event.administrator.name,
      email: event.administrator.email,
    },
    usuarioAlvo: {
      id: event.targetUser.id,
      nome: event.targetUser.name,
      email: event.targetUser.email,
    },
  }
}

function toApiUserDetail(detail: AdminUserDetail) {
  return {
    ...toApiUser(detail),
    notificacoesAtivas: detail.notificationsEnabled,
    preferenciasNotificacao: detail.notificationPreferences,
    emailPendente: detail.pendingEmail,
    endereco: detail.address
      ? {
          logradouro: detail.address.street,
          numero: detail.address.number,
          complemento: detail.address.complement,
          bairro: detail.address.district,
          cidade: detail.address.city,
          uf: detail.address.state,
          cep: detail.address.zipCode,
          pontoReferencia: detail.address.reference,
        }
      : null,
    auditoriaRecente: detail.recentAudit.map(toApiAuditEvent),
  }
}

function handleAdminUserError(error: unknown, response: Response, next: NextFunction): void {
  if (error instanceof AdminUserValidationError) {
    response.status(400).json({ erro: error.message })
    return
  }
  if (error instanceof AdminUserReauthenticationError) {
    response.status(422).json({ erro: error.message, codigo: 'REAUTENTICACAO_INVALIDA' })
    return
  }
  if (error instanceof AdminUserNotFoundError) {
    response.status(404).json({ erro: error.message, codigo: 'USUARIO_NAO_ENCONTRADO' })
    return
  }
  if (error instanceof AdminUserConflictError) {
    response.status(409).json({ erro: error.message, codigo: error.code })
    return
  }
  if (isConcurrentDatabaseError(error)) {
    response.status(409).json({ erro: 'Conflito ao alterar o usuário. Tente novamente.', codigo: 'USUARIO_CONCORRENTE' })
    return
  }
  next(error)
}

export function createAdminUserListHandler(
  operations: Pick<AdminUserOperations, 'listUsers'> = defaultOperations,
): RequestHandler {
  return async (request, response, next) => {
    const page = parsePositiveInt(request.query.page, 1)
    const limit = parsePositiveInt(request.query.limit, 20)
    if (page === null || limit === null) {
      response.status(400).json({ erro: 'Informe parâmetros de paginação válidos.' })
      return
    }

    const rawSearch = request.query.busca
    if (rawSearch !== undefined && typeof rawSearch !== 'string') {
      response.status(400).json({ erro: 'Parâmetro de busca inválido.' })
      return
    }
    const rawRole = request.query.papel
    if (rawRole !== undefined && (typeof rawRole !== 'string' || !isUserRole(rawRole))) {
      response.status(400).json({ erro: 'Informe um papel válido para filtro.' })
      return
    }
    const rawStatus = request.query.status
    if (rawStatus !== undefined && (typeof rawStatus !== 'string' || !isUserStatusFilter(rawStatus))) {
      response.status(400).json({ erro: 'Informe um status válido para filtro.' })
      return
    }
    const rawSortBy = request.query.ordenarPor
    if (rawSortBy !== undefined && (typeof rawSortBy !== 'string' || !isUserSortField(rawSortBy))) {
      response.status(400).json({ erro: 'Campo de ordenação inválido.' })
      return
    }
    const rawDirection = request.query.direcao
    if (rawDirection !== undefined && rawDirection !== 'asc' && rawDirection !== 'desc') {
      response.status(400).json({ erro: 'Direção de ordenação inválida.' })
      return
    }

    try {
      const result = await operations.listUsers({
        ...(rawSearch ? { search: rawSearch } : {}),
        ...(rawRole ? { role: rawRole } : {}),
        ...(rawStatus ? { status: rawStatus } : {}),
        ...(rawSortBy ? { sortBy: rawSortBy } : {}),
        ...(rawDirection ? { sortDirection: rawDirection } : {}),
        page,
        limit,
      })

      response.status(200).json({
        usuarios: result.users.map(toApiUser),
        resumo: {
          total: result.summary.total,
          ativos: result.summary.active,
          desativados: result.summary.deactivated,
          porPapel: result.summary.byRole,
        },
        pagina: result.page,
        limite: result.limit,
        total: result.total,
        totalPaginas: result.totalPages,
      })
    } catch (error) {
      handleAdminUserError(error, response, next)
    }
  }
}

export function createAdminUserDetailHandler(
  operations: Pick<AdminUserOperations, 'getUserDetail'> = defaultOperations,
): RequestHandler {
  return async (request, response, next) => {
    try {
      const detail = await operations.getUserDetail(getParamId(request))
      response.status(200).json({ usuario: toApiUserDetail(detail) })
    } catch (error) {
      handleAdminUserError(error, response, next)
    }
  }
}

export function createAdminUserInviteHandler(
  operations: Pick<AdminUserOperations, 'inviteUser'> = defaultOperations,
): RequestHandler {
  return async (request, response, next) => {
    if (!request.user) {
      response.status(401).json({ erro: 'Autenticação obrigatória.' })
      return
    }
    if (!isRecord(request.body) || !hasOnlyAllowedFields(request.body, ['nome', 'email', 'telefone', 'papel', 'motivo', 'senhaAtual'])) {
      response.status(400).json({ erro: 'Dados inválidos para convite de usuário.' })
      return
    }
    const { nome, email, telefone, papel, motivo, senhaAtual } = request.body
    const parsedPhone = parseOptionalString(telefone)
    const parsedReason = parseOptionalString(motivo)
    if (
      typeof nome !== 'string'
      || typeof email !== 'string'
      || typeof papel !== 'string'
      || !isUserRole(papel)
      || parsedPhone === false
      || parsedReason === false
      || (senhaAtual !== undefined && typeof senhaAtual !== 'string')
    ) {
      response.status(400).json({ erro: 'Informe nome, e-mail e papel válidos para criar o convite.' })
      return
    }

    try {
      const user = await operations.inviteUser(request.user.id, {
        name: nome,
        email,
        phone: parsedPhone,
        role: papel,
        reason: parsedReason,
        currentPassword: senhaAtual,
      })
      response.status(201).json({
        mensagem: 'Convite criado e enviado para o e-mail informado.',
        usuario: toApiUser(user),
      })
    } catch (error) {
      handleAdminUserError(error, response, next)
    }
  }
}

export function createAdminUserRoleUpdateHandler(
  operations: Pick<AdminUserOperations, 'changeUserRole'> = defaultOperations,
): RequestHandler {
  return async (request, response, next) => {
    if (!request.user) {
      response.status(401).json({ erro: 'Autenticação obrigatória.' })
      return
    }
    if (!isRecord(request.body) || !hasOnlyAllowedFields(request.body, ['papel', 'motivo', 'senhaAtual'])) {
      response.status(400).json({ erro: 'Informe um papel válido para atualização.' })
      return
    }
    const { papel, motivo, senhaAtual } = request.body
    const parsedReason = parseOptionalString(motivo)
    if (
      typeof papel !== 'string'
      || !isUserRole(papel)
      || parsedReason === false
      || (senhaAtual !== undefined && typeof senhaAtual !== 'string')
    ) {
      response.status(400).json({ erro: 'Informe um papel válido para atualização.' })
      return
    }

    try {
      const user = await operations.changeUserRole(request.user.id, getParamId(request), {
        role: papel,
        reason: parsedReason,
        currentPassword: senhaAtual,
      })
      response.status(200).json({
        mensagem: 'Papel atualizado e sessões anteriores revogadas.',
        usuario: toApiUser(user),
      })
    } catch (error) {
      handleAdminUserError(error, response, next)
    }
  }
}

export function createAdminUserStatusUpdateHandler(
  operations: Pick<AdminUserOperations, 'changeUserStatus'> = defaultOperations,
): RequestHandler {
  return async (request, response, next) => {
    if (!request.user) {
      response.status(401).json({ erro: 'Autenticação obrigatória.' })
      return
    }
    if (!isRecord(request.body) || !hasOnlyAllowedFields(request.body, ['ativo', 'motivo'])) {
      response.status(400).json({ erro: 'Informe o novo status da conta.' })
      return
    }
    const { ativo, motivo } = request.body
    const parsedReason = parseOptionalString(motivo)
    if (typeof ativo !== 'boolean' || parsedReason === false) {
      response.status(400).json({ erro: 'Informe um status booleano válido para a conta.' })
      return
    }

    try {
      const user = await operations.changeUserStatus(request.user.id, getParamId(request), {
        active: ativo,
        reason: parsedReason,
      })
      response.status(200).json({
        mensagem: ativo ? 'Conta reativada com sucesso.' : 'Conta desativada e sessões encerradas.',
        usuario: toApiUser(user),
      })
    } catch (error) {
      handleAdminUserError(error, response, next)
    }
  }
}

export function createAdminUserRevokeSessionsHandler(
  operations: Pick<AdminUserOperations, 'revokeUserSessions'> = defaultOperations,
): RequestHandler {
  return async (request, response, next) => {
    if (!request.user) {
      response.status(401).json({ erro: 'Autenticação obrigatória.' })
      return
    }
    const body = request.body === undefined ? {} : request.body
    if (!isRecord(body) || !hasOnlyAllowedFields(body, ['motivo'])) {
      response.status(400).json({ erro: 'Dados inválidos para revogação de sessões.' })
      return
    }
    const parsedReason = parseOptionalString(body.motivo)
    if (parsedReason === false) {
      response.status(400).json({ erro: 'Informe um motivo em formato texto.' })
      return
    }

    try {
      const user = await operations.revokeUserSessions(request.user.id, getParamId(request), {
        reason: parsedReason,
      })
      response.status(200).json({
        mensagem: 'Todas as sessões ativas do usuário foram encerradas.',
        usuario: toApiUser(user),
      })
    } catch (error) {
      handleAdminUserError(error, response, next)
    }
  }
}

export function createAdminUserUpdateHandler(
  operations: Pick<AdminUserOperations, 'updateAdminUser'> = defaultOperations,
): RequestHandler {
  return async (request, response, next) => {
    if (!request.user) {
      response.status(401).json({ erro: 'Autenticação obrigatória.' })
      return
    }
    if (!isRecord(request.body) || !hasOnlyAllowedFields(request.body, ['nome', 'telefone', 'motivo'])) {
      response.status(400).json({ erro: 'Informe apenas nome, telefone e motivo.' })
      return
    }
    const { nome, telefone, motivo } = request.body
    const parsedPhone = parseOptionalString(telefone)
    const parsedReason = parseOptionalString(motivo)
    if (typeof nome !== 'string' || parsedPhone === false || parsedReason === false) {
      response.status(400).json({ erro: 'Informe um nome válido para atualizar o usuário.' })
      return
    }

    try {
      const user = await operations.updateAdminUser(request.user.id, getParamId(request), {
        name: nome,
        phone: parsedPhone,
        reason: parsedReason,
      })
      response.status(200).json({
        mensagem: 'Dados do usuário atualizados com sucesso.',
        usuario: toApiUser(user),
      })
    } catch (error) {
      handleAdminUserError(error, response, next)
    }
  }
}

export function createAdminUserPasswordResetHandler(
  operations: Pick<AdminUserOperations, 'triggerPasswordReset'> = defaultOperations,
): RequestHandler {
  return async (request, response, next) => {
    if (!request.user) {
      response.status(401).json({ erro: 'Autenticação obrigatória.' })
      return
    }
    const body = request.body === undefined ? {} : request.body
    if (!isRecord(body) || !hasOnlyAllowedFields(body, ['motivo'])) {
      response.status(400).json({ erro: 'Dados inválidos para disparo de redefinição.' })
      return
    }
    const parsedReason = parseOptionalString(body.motivo)
    if (parsedReason === false) {
      response.status(400).json({ erro: 'Informe um motivo em formato texto.' })
      return
    }

    try {
      const result = await operations.triggerPasswordReset(request.user.id, getParamId(request), {
        reason: parsedReason,
      })
      response.status(202).json({
        mensagem: `Link de redefinição enviado para ${result.email}.`,
      })
    } catch (error) {
      handleAdminUserError(error, response, next)
    }
  }
}

export function createAdminUserAuditListHandler(
  operations: Pick<AdminUserOperations, 'listAudit'> = defaultOperations,
): RequestHandler {
  return async (request, response, next) => {
    const page = parsePositiveInt(request.query.page, 1)
    const limit = parsePositiveInt(request.query.limit, 20)
    if (page === null || limit === null) {
      response.status(400).json({ erro: 'Informe parâmetros de paginação válidos.' })
      return
    }

    const rawAction = request.query.acao
    if (rawAction !== undefined && (typeof rawAction !== 'string' || !isUserAuditAction(rawAction))) {
      response.status(400).json({ erro: 'Tipo de ação de auditoria inválido.' })
      return
    }
    const rawTargetUserId = request.query.usuarioId
    if (rawTargetUserId !== undefined && typeof rawTargetUserId !== 'string') {
      response.status(400).json({ erro: 'Identificador do usuário alvo inválido.' })
      return
    }
    const rawSearch = request.query.busca
    if (rawSearch !== undefined && typeof rawSearch !== 'string') {
      response.status(400).json({ erro: 'Parâmetro de busca inválido.' })
      return
    }

    try {
      const result = await operations.listAudit({
        ...(rawAction ? { action: rawAction } : {}),
        ...(rawTargetUserId ? { targetUserId: rawTargetUserId } : {}),
        ...(rawSearch ? { search: rawSearch } : {}),
        page,
        limit,
      })

      response.status(200).json({
        eventos: result.events.map(toApiAuditEvent),
        pagina: result.page,
        limite: result.limit,
        total: result.total,
        totalPaginas: result.totalPages,
      })
    } catch (error) {
      handleAdminUserError(error, response, next)
    }
  }
}
