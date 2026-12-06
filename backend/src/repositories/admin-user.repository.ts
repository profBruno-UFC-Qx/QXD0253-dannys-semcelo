import { randomUUID } from 'node:crypto'
import { prisma } from '../database/prisma.js'
import { Prisma } from '../generated/prisma-client/client.ts'
import { AdminUserConflictError } from '../errors/admin-user.errors.js'
import { encryptMessage } from '../services/email-outbox.service.js'
import type { UserRole } from '../types/auth.js'
import type {
  AdminUserAuditEvent,
  AdminUserAuditFilters,
  AdminUserAuditListResult,
  AdminUserDetail,
  AdminUserListFilters,
  AdminUserListItem,
  AdminUserListResult,
  AdminUserSummary,
  UserAuditAction,
} from '../types/admin-user.js'

const userListSelect = {
  id: true,
  nome: true,
  email: true,
  telefone: true,
  papel: true,
  criadoEm: true,
  desativadoEm: true,
  verificacaoEmailPendente: { select: { email: true, expiraEm: true } },
  redefinicaoSenhaPendente: { select: { expiraEm: true } },
  _count: {
    select: {
      campanhasAdministradas: true,
      doacoes: true,
      movimentacoesEstoque: true,
    },
  },
} as const

const auditEventSelect = {
  id: true,
  acao: true,
  motivo: true,
  detalhes: true,
  criadoEm: true,
  administrador: { select: { id: true, nome: true, email: true } },
  usuarioAlvo: { select: { id: true, nome: true, email: true } },
} as const

type UserListRecord = {
  id: string
  nome: string
  email: string
  telefone: string | null
  papel: string
  criadoEm: Date
  desativadoEm: Date | null
  verificacaoEmailPendente: { email: string; expiraEm: Date } | null
  redefinicaoSenhaPendente: { expiraEm: Date } | null
  _count: {
    campanhasAdministradas: number
    doacoes: number
    movimentacoesEstoque: number
  }
}

type AuditRecord = {
  id: string
  acao: string
  motivo: string | null
  detalhes: Prisma.JsonValue
  criadoEm: Date
  administrador: { id: string; nome: string; email: string }
  usuarioAlvo: { id: string; nome: string; email: string }
}

function toListItem(record: UserListRecord, now: Date): AdminUserListItem {
  return {
    id: record.id,
    name: record.nome,
    email: record.email,
    phone: record.telefone,
    role: record.papel as UserRole,
    active: record.desativadoEm === null,
    createdAt: record.criadoEm,
    deactivatedAt: record.desativadoEm,
    hasPendingEmail: Boolean(record.verificacaoEmailPendente && record.verificacaoEmailPendente.expiraEm > now),
    hasPendingPasswordReset: Boolean(record.redefinicaoSenhaPendente && record.redefinicaoSenhaPendente.expiraEm > now),
    counts: {
      campaigns: record._count.campanhasAdministradas,
      donations: record._count.doacoes,
      inventoryMovements: record._count.movimentacoesEstoque,
    },
  }
}

function toAuditEvent(record: AuditRecord): AdminUserAuditEvent {
  const details = typeof record.detalhes === 'object' && record.detalhes !== null && !Array.isArray(record.detalhes)
    ? (record.detalhes as Record<string, unknown>)
    : {}
  return {
    id: record.id,
    action: record.acao as UserAuditAction,
    reason: record.motivo,
    details,
    createdAt: record.criadoEm,
    administrator: {
      id: record.administrador.id,
      name: record.administrador.nome,
      email: record.administrador.email,
    },
    targetUser: {
      id: record.usuarioAlvo.id,
      name: record.usuarioAlvo.nome,
      email: record.usuarioAlvo.email,
    },
  }
}

function isUniqueConstraintError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002'
}

type LockedUserRow = {
  id: string
  nome: string
  email: string
  telefone: string | null
  papel: string
  desativado_em: Date | null
  versao_sessao: number
}

async function lockUserRow(tx: Prisma.TransactionClient, userId: string): Promise<LockedUserRow | null> {
  // Serialize administrative mutations before any target row lock. This keeps
  // the last-active-administrator check from acquiring locks in opposite orders.
  await tx.$queryRaw`WITH lock AS MATERIALIZED (SELECT pg_advisory_xact_lock(20261206, 1)) SELECT 1 AS locked FROM lock`
  const rows = await tx.$queryRaw<LockedUserRow[]>`
    SELECT id, nome, email, telefone, papel, desativado_em, versao_sessao
    FROM usuario
    WHERE id = ${userId}::uuid
    FOR UPDATE
  `
  return rows[0] ?? null
}

async function ensureAnotherActiveAdminExists(tx: Prisma.TransactionClient): Promise<void> {
  const activeAdmins = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT id
    FROM usuario
    WHERE papel = 'ADMINISTRADOR' AND desativado_em IS NULL
    ORDER BY id ASC
    FOR UPDATE
  `
  if (activeAdmins.length <= 1) {
    throw new AdminUserConflictError(
      'Não é possível remover ou desativar o último administrador ativo do sistema.',
      'ULTIMO_ADMINISTRADOR',
    )
  }
}

async function recordAudit(
  tx: Prisma.TransactionClient,
  input: {
    administratorId: string
    targetUserId: string
    action: UserAuditAction
    reason: string | null
    details: Prisma.InputJsonObject
  },
): Promise<void> {
  await tx.auditoriaUsuario.create({
    data: {
      id: randomUUID(),
      administradorId: input.administratorId,
      usuarioAlvoId: input.targetUserId,
      acao: input.action,
      motivo: input.reason,
      detalhes: input.details,
    },
  })
}

export async function listAdminUsers(filters: AdminUserListFilters, now = new Date()): Promise<AdminUserListResult> {
  const where: Prisma.UsuarioWhereInput = {
    ...(filters.role ? { papel: filters.role } : {}),
    ...(filters.status === 'ATIVOS' ? { desativadoEm: null } : {}),
    ...(filters.status === 'DESATIVADOS' ? { desativadoEm: { not: null } } : {}),
    ...(filters.search
      ? {
          OR: [
            { nome: { contains: filters.search, mode: 'insensitive' } },
            { email: { contains: filters.search, mode: 'insensitive' } },
            { telefone: { contains: filters.search, mode: 'insensitive' } },
          ],
        }
      : {}),
  }

  const primaryOrder: Prisma.UsuarioOrderByWithRelationInput = filters.sortBy === 'nome'
    ? { nome: filters.sortDirection }
    : filters.sortBy === 'papel'
      ? { papel: filters.sortDirection }
      : { criadoEm: filters.sortDirection }

  return prisma.$transaction(async (tx) => {
    const records = await tx.usuario.findMany({
      where,
      select: userListSelect,
      orderBy: [primaryOrder, { id: 'asc' }],
      skip: (filters.page - 1) * filters.limit,
      take: filters.limit,
    })

    const total = await tx.usuario.count({ where })
    const totalAll = await tx.usuario.count()
    const deactivatedTotal = await tx.usuario.count({ where: { desativadoEm: { not: null } } })
    const activeByRoleRows = await tx.usuario.groupBy({
      by: ['papel'],
      where: { desativadoEm: null },
      _count: { _all: true },
    })

    const byRole: Record<UserRole, number> = {
      ADMINISTRADOR: 0,
      VOLUNTARIO: 0,
      DOADOR: 0,
    }
    for (const row of activeByRoleRows) {
      if (row.papel === 'ADMINISTRADOR' || row.papel === 'VOLUNTARIO' || row.papel === 'DOADOR') {
        byRole[row.papel] = row._count._all
      }
    }

    const summary: AdminUserSummary = {
      total: totalAll,
      active: totalAll - deactivatedTotal,
      deactivated: deactivatedTotal,
      byRole,
    }

    return {
      users: records.map((record) => toListItem(record, now)),
      summary,
      page: filters.page,
      limit: filters.limit,
      total,
      totalPages: Math.ceil(total / filters.limit),
    }
  }, { isolationLevel: 'RepeatableRead' })
}

export async function findAdminUserDetail(userId: string, now = new Date()): Promise<AdminUserDetail | null> {
  return prisma.$transaction(async (tx) => {
    const record = await tx.usuario.findUnique({
      where: { id: userId },
      select: {
        ...userListSelect,
        notificacoesAtivas: true,
        preferenciasNotificacao: true,
        endereco: {
          select: {
            logradouro: true,
            numero: true,
            complemento: true,
            bairro: true,
            cidade: true,
            uf: true,
            cep: true,
            pontoReferencia: true,
          },
        },
      },
    })
    if (!record) return null

    const recentAudit = await tx.auditoriaUsuario.findMany({
      where: { usuarioAlvoId: userId },
      select: auditEventSelect,
      orderBy: [{ criadoEm: 'desc' }, { id: 'desc' }],
      take: 20,
    })

    const base = toListItem(record, now)
    return {
      ...base,
      notificationsEnabled: record.notificacoesAtivas,
      notificationPreferences: record.preferenciasNotificacao,
      pendingEmail: record.verificacaoEmailPendente && record.verificacaoEmailPendente.expiraEm > now
        ? record.verificacaoEmailPendente.email
        : null,
      address: record.endereco
        ? {
            street: record.endereco.logradouro,
            number: record.endereco.numero,
            complement: record.endereco.complemento,
            district: record.endereco.bairro,
            city: record.endereco.cidade,
            state: record.endereco.uf,
            zipCode: record.endereco.cep,
            reference: record.endereco.pontoReferencia,
          }
        : null,
      recentAudit: recentAudit.map(toAuditEvent),
    }
  }, { isolationLevel: 'RepeatableRead' })
}

export async function findActiveAdministratorPasswordHash(adminId: string): Promise<string | null> {
  const admin = await prisma.usuario.findFirst({
    where: { id: adminId, papel: 'ADMINISTRADOR', desativadoEm: null },
    select: { senhaHash: true },
  })
  return admin?.senhaHash ?? null
}

export async function createInvitedUser(input: {
  administratorId: string
  name: string
  email: string
  phone: string | null
  role: UserRole
  roleLabel: string
  passwordHash: string
  tokenHash: string
  expiresAt: Date
  inviteUrl: string
  reason: string | null
  now: Date
}): Promise<AdminUserListItem> {
  try {
    return await prisma.$transaction(async (tx) => {
      const created = await tx.usuario.create({
        data: {
          nome: input.name,
          email: input.email,
          telefone: input.phone,
          senhaHash: input.passwordHash,
          papel: input.role,
          versaoSessao: 0,
        },
        select: userListSelect,
      })

      await tx.redefinicaoSenhaPendente.create({
        data: {
          usuarioId: created.id,
          tokenHash: input.tokenHash,
          versaoSessao: 0,
          expiraEm: input.expiresAt,
          criadoEm: input.now,
        },
      })

      await tx.emailOutbox.create({
        data: {
          accountId: created.id,
          kind: 'USER_INVITE',
          payload: encryptMessage({
            kind: 'USER_INVITE',
            email: input.email,
            name: input.name,
            roleLabel: input.roleLabel,
            url: input.inviteUrl,
          }),
        },
      })

      await recordAudit(tx, {
        administratorId: input.administratorId,
        targetUserId: created.id,
        action: 'CONVITE_CRIADO',
        reason: input.reason,
        details: { papel: input.role, email: input.email },
      })

      return {
        ...toListItem(created, input.now),
        hasPendingPasswordReset: true,
      }
    })
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new AdminUserConflictError('Este e-mail já está cadastrado.', 'EMAIL_JA_CADASTRADO')
    }
    throw error
  }
}

export async function updateUserRole(input: {
  administratorId: string
  targetUserId: string
  role: UserRole
  reason: string | null
  now: Date
}): Promise<AdminUserListItem | null> {
  return prisma.$transaction(async (tx) => {
    const locked = await lockUserRow(tx, input.targetUserId)
    if (!locked) return null

    if (locked.desativado_em !== null) {
      throw new AdminUserConflictError(
        'Reative a conta antes de alterar o papel do usuário.',
        'CONTA_DESATIVADA',
      )
    }

    if (locked.papel === input.role) {
      throw new AdminUserConflictError(
        'O usuário já possui o papel informado.',
        'PAPEL_INALTERADO',
      )
    }

    if (locked.papel === 'ADMINISTRADOR' && input.role !== 'ADMINISTRADOR') {
      await ensureAnotherActiveAdminExists(tx)
    }

    await tx.redefinicaoSenhaPendente.deleteMany({ where: { usuarioId: input.targetUserId } })
    await tx.emailOutbox.deleteMany({
      where: { accountId: input.targetUserId, sentAt: null, kind: { in: ['RESET_PASSWORD', 'USER_INVITE'] } },
    })

    const updated = await tx.usuario.update({
      where: { id: input.targetUserId },
      data: {
        papel: input.role,
        versaoSessao: { increment: 1 },
      },
      select: userListSelect,
    })

    await recordAudit(tx, {
      administratorId: input.administratorId,
      targetUserId: input.targetUserId,
      action: 'PAPEL_ALTERADO',
      reason: input.reason,
      details: { papelAnterior: locked.papel, papelNovo: input.role },
    })

    return toListItem(updated, input.now)
  })
}

export async function updateUserStatus(input: {
  administratorId: string
  targetUserId: string
  active: boolean
  reason: string | null
  now: Date
}): Promise<AdminUserListItem | null> {
  return prisma.$transaction(async (tx) => {
    const locked = await lockUserRow(tx, input.targetUserId)
    if (!locked) return null

    const currentlyActive = locked.desativado_em === null
    if (currentlyActive === input.active) {
      throw new AdminUserConflictError(
        input.active ? 'A conta já está ativa.' : 'A conta já está desativada.',
        'STATUS_INALTERADO',
      )
    }

    if (!input.active && locked.papel === 'ADMINISTRADOR') {
      await ensureAnotherActiveAdminExists(tx)
    }

    const updated = await tx.usuario.update({
      where: { id: input.targetUserId },
      data: {
        desativadoEm: input.active ? null : input.now,
        versaoSessao: { increment: 1 },
      },
      select: userListSelect,
    })

    if (!input.active) {
      await tx.verificacaoEmailPendente.deleteMany({ where: { usuarioId: input.targetUserId } })
      await tx.redefinicaoSenhaPendente.deleteMany({ where: { usuarioId: input.targetUserId } })
      await tx.emailOutbox.deleteMany({ where: { accountId: input.targetUserId, sentAt: null } })
    }

    await recordAudit(tx, {
      administratorId: input.administratorId,
      targetUserId: input.targetUserId,
      action: input.active ? 'CONTA_REATIVADA' : 'CONTA_DESATIVADA',
      reason: input.reason,
      details: {
        ativoAnterior: currentlyActive,
        ativoNovo: input.active,
        papel: locked.papel,
      },
    })

    return toListItem(updated, input.now)
  })
}

export async function revokeUserSessions(input: {
  administratorId: string
  targetUserId: string
  reason: string | null
  now: Date
}): Promise<AdminUserListItem | null> {
  return prisma.$transaction(async (tx) => {
    const locked = await lockUserRow(tx, input.targetUserId)
    if (!locked) return null

    if (locked.desativado_em !== null) {
      throw new AdminUserConflictError(
        'A conta já está desativada e sem sessões válidas.',
        'CONTA_DESATIVADA',
      )
    }

    await tx.redefinicaoSenhaPendente.deleteMany({ where: { usuarioId: input.targetUserId } })
    await tx.emailOutbox.deleteMany({
      where: { accountId: input.targetUserId, sentAt: null, kind: { in: ['RESET_PASSWORD', 'USER_INVITE'] } },
    })

    const updated = await tx.usuario.update({
      where: { id: input.targetUserId },
      data: { versaoSessao: { increment: 1 } },
      select: userListSelect,
    })

    await recordAudit(tx, {
      administratorId: input.administratorId,
      targetUserId: input.targetUserId,
      action: 'SESSOES_REVOGADAS',
      reason: input.reason,
      details: { papel: locked.papel },
    })

    return toListItem(updated, input.now)
  })
}

export async function updateAdminUserData(input: {
  administratorId: string
  targetUserId: string
  name: string
  phone: string | null
  reason: string | null
  now: Date
}): Promise<AdminUserListItem | null> {
  return prisma.$transaction(async (tx) => {
    const locked = await lockUserRow(tx, input.targetUserId)
    if (!locked) return null

    const updated = await tx.usuario.update({
      where: { id: input.targetUserId },
      data: {
        nome: input.name,
        telefone: input.phone,
      },
      select: userListSelect,
    })

    await recordAudit(tx, {
      administratorId: input.administratorId,
      targetUserId: input.targetUserId,
      action: 'DADOS_ATUALIZADOS',
      reason: input.reason,
      details: {
        anterior: { nome: locked.nome, telefone: locked.telefone },
        novo: { nome: input.name, telefone: input.phone },
      },
    })

    return toListItem(updated, input.now)
  })
}

export async function createAdminPasswordReset(input: {
  administratorId: string
  targetUserId: string
  tokenHash: string
  expiresAt: Date
  cooldownBefore: Date
  resetUrl: string
  reason: string | null
  now: Date
}): Promise<{ email: string } | null> {
  return prisma.$transaction(async (tx) => {
    const locked = await lockUserRow(tx, input.targetUserId)
    if (!locked) return null

    if (locked.desativado_em !== null) {
      throw new AdminUserConflictError(
        'Reative a conta antes de enviar uma redefinição de senha.',
        'CONTA_DESATIVADA',
      )
    }

    const existing = await tx.redefinicaoSenhaPendente.findUnique({
      where: { usuarioId: input.targetUserId },
      select: { criadoEm: true, expiraEm: true },
    })
    if (existing && existing.expiraEm > input.now && existing.criadoEm > input.cooldownBefore) {
      throw new AdminUserConflictError(
        'Já existe um link recente de redefinição enviado para esta conta. Aguarde alguns minutos.',
        'REDEFINICAO_EM_ESPERA',
      )
    }

    await tx.redefinicaoSenhaPendente.upsert({
      where: { usuarioId: input.targetUserId },
      create: {
        usuarioId: input.targetUserId,
        tokenHash: input.tokenHash,
        versaoSessao: locked.versao_sessao,
        expiraEm: input.expiresAt,
        criadoEm: input.now,
      },
      update: {
        tokenHash: input.tokenHash,
        versaoSessao: locked.versao_sessao,
        expiraEm: input.expiresAt,
        criadoEm: input.now,
      },
    })

    await tx.emailOutbox.create({
      data: {
        accountId: input.targetUserId,
        kind: 'RESET_PASSWORD',
        payload: encryptMessage({
          kind: 'RESET_PASSWORD',
          email: locked.email,
          url: input.resetUrl,
        }),
      },
    })

    await recordAudit(tx, {
      administratorId: input.administratorId,
      targetUserId: input.targetUserId,
      action: 'REDEFINICAO_ENVIADA',
      reason: input.reason,
      details: { email: locked.email },
    })

    return { email: locked.email }
  })
}

export async function listAdminUserAudit(filters: AdminUserAuditFilters): Promise<AdminUserAuditListResult> {
  const where: Prisma.AuditoriaUsuarioWhereInput = {
    ...(filters.action ? { acao: filters.action } : {}),
    ...(filters.targetUserId ? { usuarioAlvoId: filters.targetUserId } : {}),
    ...(filters.search
      ? {
          OR: [
            { motivo: { contains: filters.search, mode: 'insensitive' } },
            { usuarioAlvo: { nome: { contains: filters.search, mode: 'insensitive' } } },
            { usuarioAlvo: { email: { contains: filters.search, mode: 'insensitive' } } },
            { administrador: { nome: { contains: filters.search, mode: 'insensitive' } } },
            { administrador: { email: { contains: filters.search, mode: 'insensitive' } } },
          ],
        }
      : {}),
  }

  return prisma.$transaction(async (tx) => {
    const records = await tx.auditoriaUsuario.findMany({
      where,
      select: auditEventSelect,
      orderBy: [{ criadoEm: 'desc' }, { id: 'desc' }],
      skip: (filters.page - 1) * filters.limit,
      take: filters.limit,
    })
    const total = await tx.auditoriaUsuario.count({ where })
    return {
      events: records.map(toAuditEvent),
      page: filters.page,
      limit: filters.limit,
      total,
      totalPages: Math.ceil(total / filters.limit),
    }
  }, { isolationLevel: 'RepeatableRead' })
}
