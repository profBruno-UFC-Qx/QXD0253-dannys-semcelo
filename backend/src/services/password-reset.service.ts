import bcrypt from 'bcryptjs'
import { createHash, randomBytes } from 'node:crypto'
import { env } from '../config/env.js'
import {
  consumeAndUpdatePassword,
  deletePasswordResetRequest,
  findActiveByEmail,
  savePasswordResetRequest,
} from '../repositories/password-reset.repository.js'
import { isStrongPassword, WeakPasswordError } from './auth.service.js'
import { sendPasswordResetEmail, sendPasswordResetNotice } from './email.service.js'

const resetLifetimeMs = 30 * 60 * 1000
const requestCooldownMs = 5 * 60 * 1000
const minimumResponseMs = 600
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const tokenPattern = /^[a-f\d]{64}$/i

export class PasswordResetValidationError extends Error {
  constructor() {
    super('Informe um e-mail válido com até 255 caracteres.')
    this.name = 'PasswordResetValidationError'
  }
}

export class InvalidPasswordResetTokenError extends Error {
  constructor() {
    super('O link de redefinição é inválido ou expirou. Solicite um novo link.')
    this.name = 'InvalidPasswordResetTokenError'
  }
}

export type PasswordResetRepository = {
  findActiveByEmail: (email: string) => Promise<{ id: string; sessionVersion: number } | null>
  saveRequest: (input: {
    userId: string
    sessionVersion: number
    tokenHash: string
    expiresAt: Date
    requestedAt: Date
    cooldownBefore: Date
    resetUrl?: string
    email?: string
  }) => Promise<boolean>
  deleteRequest: (tokenHash: string) => Promise<void>
  consumeAndUpdatePassword: (tokenHash: string, now: Date, passwordHash: string) => Promise<{ email: string } | null>
}

export type PasswordResetDependencies = {
  repository: PasswordResetRepository
  hashPassword: (password: string) => Promise<string>
  sendResetEmail: (email: string, url: string) => Promise<void>
  sendResetNotice: (email: string) => Promise<void>
  generateToken: () => string
  now: () => Date
  wait: (durationMs: number) => Promise<void>
  webBaseUrl: string
  queueNotifications?: boolean
}

const defaultDependencies: PasswordResetDependencies = {
  repository: {
    findActiveByEmail,
    saveRequest: savePasswordResetRequest,
    deleteRequest: deletePasswordResetRequest,
    consumeAndUpdatePassword,
  },
  hashPassword: (password) => bcrypt.hash(password, 12),
  sendResetEmail: sendPasswordResetEmail,
  sendResetNotice: sendPasswordResetNotice,
  generateToken: () => randomBytes(32).toString('hex'),
  now: () => new Date(),
  wait: (durationMs) => new Promise((resolve) => setTimeout(resolve, durationMs)),
  webBaseUrl: env.frontendUrl,
  queueNotifications: true,
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

export async function requestPasswordReset(
  emailInput: string,
  dependencies: PasswordResetDependencies = defaultDependencies,
): Promise<void> {
  const email = emailInput.trim().toLowerCase()
  if (email.length > 255 || !emailPattern.test(email)) throw new PasswordResetValidationError()

  const startedAt = Date.now()
  try {
    const account = await dependencies.repository.findActiveByEmail(email)
    if (!account) return

    const token = dependencies.generateToken()
    if (!tokenPattern.test(token)) throw new Error('O gerador de token produziu um valor inválido.')
    const tokenHash = hashToken(token)
    const requestedAt = dependencies.now()
    const url = new URL('/redefinir-senha', dependencies.webBaseUrl)
    url.searchParams.set('token', token)
    const saved = await dependencies.repository.saveRequest({
      userId: account.id,
      sessionVersion: account.sessionVersion,
      tokenHash,
      expiresAt: new Date(requestedAt.getTime() + resetLifetimeMs),
      requestedAt,
      cooldownBefore: new Date(requestedAt.getTime() - requestCooldownMs),
      ...(dependencies.queueNotifications ? { resetUrl: url.toString(), email } : {}),
    })
    if (!saved) return
    if (!dependencies.queueNotifications) {
      try { await dependencies.sendResetEmail(email, url.toString()) }
      catch {
        try { await dependencies.repository.deleteRequest(tokenHash) }
        catch { console.error('Não foi possível limpar uma solicitação de redefinição sem entrega.') }
        console.error('Não foi possível enviar um e-mail de redefinição de senha.')
      }
    }
  } finally {
    await dependencies.wait(Math.max(0, minimumResponseMs - (Date.now() - startedAt)))
  }
}

export async function resetPassword(
  token: string,
  newPassword: string,
  dependencies: PasswordResetDependencies = defaultDependencies,
): Promise<void> {
  if (!tokenPattern.test(token)) throw new InvalidPasswordResetTokenError()
  if (!isStrongPassword(newPassword)) throw new WeakPasswordError()

  const passwordHash = await dependencies.hashPassword(newPassword)
  const result = await dependencies.repository.consumeAndUpdatePassword(
    hashToken(token),
    dependencies.now(),
    passwordHash,
  )
  if (!result) throw new InvalidPasswordResetTokenError()

  if (!dependencies.queueNotifications) {
    try { await dependencies.sendResetNotice(result.email) }
    catch { console.error('Não foi possível enviar o aviso de redefinição de senha.') }
  }
}
