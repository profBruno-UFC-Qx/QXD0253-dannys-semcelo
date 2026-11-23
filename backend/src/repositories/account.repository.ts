import { encryptMessage } from '../services/email-outbox.service.js'
import { prisma } from '../database/prisma.js'
import type { AccountDetails } from '../types/account.js'

export class AccountEmailUniqueConstraintError extends Error {
  constructor() {
    super('A unique email constraint was violated.')
    this.name = 'AccountEmailUniqueConstraintError'
  }
}
export async function findAccountById(userId: string) {
  const user = await prisma.usuario.findFirst({
    where: { id: userId, desativadoEm: null },
    select: {
      id: true,
      nome: true,
      email: true,
      senhaHash: true,
      versaoSessao: true,
      verificacaoEmailPendente: {
        select: { email: true, expiraEm: true },
      },
    },
  })
  if (!user) return null
  const pendingVerification = user.verificacaoEmailPendente
  return {
    id: user.id,
    name: user.nome,
    email: user.email,
    pendingEmail: pendingVerification && pendingVerification.expiraEm.getTime() > Date.now()
      ? pendingVerification.email
      : null,
    passwordHash: user.senhaHash,
    sessionVersion: user.versaoSessao,
  }
}

export async function updateAccountName(userId: string, name: string): Promise<AccountDetails | null> {
  const result = await prisma.usuario.updateMany({
    where: { id: userId, desativadoEm: null },
    data: { nome: name },
  })
  if (result.count === 0) return null
  const user = await prisma.usuario.findUnique({
    where: { id: userId },
    select: {
      nome: true,
      email: true,
      verificacaoEmailPendente: { select: { email: true, expiraEm: true } },
    },
  })
  if (!user) return null
  const pendingVerification = user.verificacaoEmailPendente
  return {
    name: user.nome,
    email: user.email,
    pendingEmail: pendingVerification && pendingVerification.expiraEm.getTime() > Date.now()
      ? pendingVerification.email
      : null,
  }
}

export async function emailExists(email: string): Promise<boolean> {
  return await prisma.usuario.findUnique({ where: { email }, select: { id: true } }) !== null
}

export async function saveEmailChange(input: {
  userId: string
  email: string
  tokenHash: string
  expiresAt: Date
  verificationUrl?: string
}): Promise<void> {
  await prisma.$transaction(async (transaction) => {
    await transaction.emailOutbox.deleteMany({ where: { accountId: input.userId, kind: 'VERIFY_EMAIL', sentAt: null } })
    await transaction.verificacaoEmailPendente.upsert({
      where: { usuarioId: input.userId },
      create: {
        usuarioId: input.userId,
        email: input.email,
        tokenHash: input.tokenHash,
        expiraEm: input.expiresAt,
      },
      update: {
        email: input.email,
        tokenHash: input.tokenHash,
        expiraEm: input.expiresAt,
        criadoEm: new Date(),
      },
    })
    if (input.verificationUrl) await transaction.emailOutbox.create({ data: { accountId: input.userId, kind: 'VERIFY_EMAIL', payload: encryptMessage({ kind: 'VERIFY_EMAIL', email: input.email, url: input.verificationUrl }) } })
  })
}

export async function deleteEmailChange(tokenHash: string): Promise<void> {
  await prisma.verificacaoEmailPendente.deleteMany({ where: { tokenHash } })
}

export async function completeEmailChange(tokenHash: string, now: Date) {
  try {
    return await prisma.$transaction(async (transaction) => {
      const pending = await transaction.verificacaoEmailPendente.findUnique({
        where: { tokenHash },
        select: { usuarioId: true, email: true, expiraEm: true },
      })
      if (!pending || pending.expiraEm <= now) return null

      const consumed = await transaction.verificacaoEmailPendente.deleteMany({
        where: { tokenHash, expiraEm: { gt: now } },
      })
      if (consumed.count !== 1) return null

      const previousUser = await transaction.usuario.findFirst({
        where: { id: pending.usuarioId, desativadoEm: null },
        select: { email: true },
      })
      if (!previousUser) return null

      await transaction.usuario.update({
        where: { id: pending.usuarioId, desativadoEm: null },
        data: {
          email: pending.email,
          versaoSessao: { increment: 1 },
        },
      })
      await transaction.verificacaoEmailPendente.deleteMany({ where: { usuarioId: pending.usuarioId } })
      await transaction.emailOutbox.deleteMany({ where: { accountId: pending.usuarioId, kind: 'VERIFY_EMAIL', sentAt: null } })

      await transaction.emailOutbox.create({ data: { accountId: pending.usuarioId, kind: 'EMAIL_CHANGED', payload: encryptMessage({ kind: 'EMAIL_CHANGED', previousEmail: previousUser.email, email: pending.email }) } })
      return { email: pending.email, previousEmail: previousUser.email }
    })
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002') {
      throw new AccountEmailUniqueConstraintError()
    }
    throw error
  }
}
