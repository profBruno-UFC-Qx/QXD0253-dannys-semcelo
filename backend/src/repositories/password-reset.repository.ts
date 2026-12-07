import { encryptMessage } from '../services/email-outbox.service.js'
import { prisma } from '../database/prisma.js'

export async function findActiveByEmail(email: string) {
  const user = await prisma.usuario.findFirst({
    where: { email, desativadoEm: null },
    select: { id: true, versaoSessao: true },
  })
  return user ? { id: user.id, sessionVersion: user.versaoSessao } : null
}

export async function savePasswordResetRequest(input: {
  userId: string
  sessionVersion: number
  tokenHash: string
  expiresAt: Date
  requestedAt: Date
  cooldownBefore: Date
  resetUrl?: string
  email?: string
}): Promise<boolean> {
  return prisma.$transaction(async (transaction) => {
    const updated = await transaction.redefinicaoSenhaPendente.updateMany({
      where: { usuarioId: input.userId, criadoEm: { lte: input.cooldownBefore } },
      data: {
        tokenHash: input.tokenHash,
        versaoSessao: input.sessionVersion,
        expiraEm: input.expiresAt,
        criadoEm: input.requestedAt,
      },
    })
    if (updated.count === 1) {
      await transaction.emailOutbox.deleteMany({ where: { accountId: input.userId, kind: 'RESET_PASSWORD', sentAt: null } })
      if (input.resetUrl) {
        await transaction.emailOutbox.create({ data: { accountId: input.userId, kind: 'RESET_PASSWORD', payload: encryptMessage({ kind: 'RESET_PASSWORD', email: input.email!, url: input.resetUrl }) } })
      }
      return true
    }

    const existing = await transaction.redefinicaoSenhaPendente.findUnique({
      where: { usuarioId: input.userId },
      select: { id: true },
    })
    if (existing) return false

    const created = await transaction.redefinicaoSenhaPendente.createMany({
      data: [{ usuarioId: input.userId, tokenHash: input.tokenHash,
        versaoSessao: input.sessionVersion, expiraEm: input.expiresAt, criadoEm: input.requestedAt }],
      skipDuplicates: true,
    })
    if (created.count !== 1) return false
    if (input.resetUrl) await transaction.emailOutbox.create({ data: { accountId: input.userId, kind: 'RESET_PASSWORD', payload: encryptMessage({ kind: 'RESET_PASSWORD', email: input.email!, url: input.resetUrl }) } })
    return true
  })
}

export async function deletePasswordResetRequest(tokenHash: string): Promise<void> {
  await prisma.redefinicaoSenhaPendente.deleteMany({ where: { tokenHash } })
}

export async function consumeAndUpdatePassword(
  tokenHash: string,
  now: Date,
  passwordHash: string,
): Promise<{ email: string } | null> {
  return prisma.$transaction(async (transaction) => {
    const pending = await transaction.redefinicaoSenhaPendente.findUnique({
      where: { tokenHash },
      select: {
        usuarioId: true,
        versaoSessao: true,
        expiraEm: true,
        usuario: { select: { email: true, desativadoEm: true, versaoSessao: true } },
      },
    })
    if (!pending || pending.expiraEm <= now) return null

    const consumed = await transaction.redefinicaoSenhaPendente.deleteMany({
      where: { tokenHash, expiraEm: { gt: now } },
    })
    if (consumed.count !== 1) return null
    if (pending.usuario.desativadoEm || pending.usuario.versaoSessao !== pending.versaoSessao) return null

    const updated = await transaction.usuario.updateMany({
      where: {
        id: pending.usuarioId,
        desativadoEm: null,
        versaoSessao: pending.versaoSessao,
      },
      data: { senhaHash: passwordHash, versaoSessao: { increment: 1 } },
    })
    if (updated.count !== 1) return null

    await transaction.verificacaoEmailPendente.deleteMany({ where: { usuarioId: pending.usuarioId } })
    await transaction.emailOutbox.deleteMany({ where: { accountId: pending.usuarioId, kind: { in: ['VERIFY_EMAIL', 'RESET_PASSWORD'] }, sentAt: null } })

    await transaction.emailOutbox.create({ data: { accountId: pending.usuarioId, kind: 'PASSWORD_CHANGED', payload: encryptMessage({ kind: 'PASSWORD_CHANGED', email: pending.usuario.email }) } })
    return { email: pending.usuario.email }
  })
}
