import bcrypt from 'bcryptjs'
import { createHash, randomBytes } from 'node:crypto'
import { env } from '../config/env.js'
import {
  AccountEmailUniqueConstraintError,
  completeEmailChange,
  deleteEmailChange,
  emailExists,
  findAccountById,
  saveEmailChange,
  updateAccountName as persistAccountName,
  updatePassword as persistPassword,
} from '../repositories/account.repository.js'
import type { AccountDetails } from '../types/account.js'
import { sendEmailChangedNotice, sendVerificationEmail } from './email.service.js'
import { isStrongPassword, WeakPasswordError } from './auth.service.js'

const verificationLifetimeMinutes = 30
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export class AccountValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AccountValidationError'
  }
}

export class AccountNotFoundError extends Error {
  constructor() {
    super('Conta não encontrada.')
    this.name = 'AccountNotFoundError'
  }
}

export class AccountReauthenticationError extends Error {
  constructor() {
    super('A senha atual está incorreta.')
    this.name = 'AccountReauthenticationError'
  }
}

export class AccountEmailConflictError extends Error {
  constructor() {
    super('Este e-mail já está cadastrado.')
    this.name = 'AccountEmailConflictError'
  }
}

export class InvalidEmailVerificationError extends Error {
  constructor() {
    super('O link de confirmação é inválido ou expirou. Solicite uma nova confirmação.')
    this.name = 'InvalidEmailVerificationError'
  }
}

export class EmailDeliveryError extends Error {
  constructor() {
    super('Não foi possível enviar o e-mail de confirmação. Tente novamente mais tarde.')
    this.name = 'EmailDeliveryError'
  }
}

type AccountCredentials = AccountDetails & {
  passwordHash: string
  sessionVersion: number
}

export type AccountRepository = {
  findById: (userId: string) => Promise<AccountCredentials | null>
  updateName: (userId: string, name: string) => Promise<AccountDetails | null>
  emailExists: (email: string) => Promise<boolean>
  saveEmailChange: (input: {
    userId: string
    email: string
    tokenHash: string
    expiresAt: Date
  }) => Promise<void>
  deleteEmailChange: (tokenHash: string) => Promise<void>
  completeEmailChange: (tokenHash: string, now: Date) => Promise<{
    email: string
    previousEmail: string
  } | null>
  updatePassword: (userId: string, passwordHash: string) => Promise<boolean>
}

export type AccountDependencies = {
  repository: AccountRepository
  comparePassword: (password: string, passwordHash: string) => Promise<boolean>
  hashPassword: (password: string) => Promise<string>
  sendVerificationEmail: (email: string, url: string) => Promise<void>
  sendEmailChangedNotice: (previousEmail: string, newEmail: string) => Promise<void>
  generateToken: () => string
  now: () => Date
  webBaseUrl: string
}

const defaultDependencies: AccountDependencies = {
  repository: {
    findById: findAccountById,
    updateName: persistAccountName,
    emailExists,
    saveEmailChange,
    deleteEmailChange,
    completeEmailChange,
    updatePassword: persistPassword,
  },
  comparePassword: bcrypt.compare,
  hashPassword: (password) => bcrypt.hash(password, 12),
  sendVerificationEmail,
  sendEmailChangedNotice,
  generateToken: () => randomBytes(32).toString('hex'),
  now: () => new Date(),
  webBaseUrl: env.frontendUrl,
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

async function requireAccount(
  userId: string,
  repository: AccountRepository,
): Promise<AccountCredentials> {
  const account = await repository.findById(userId)
  if (!account) throw new AccountNotFoundError()
  return account
}

function publicAccount(account: AccountDetails): AccountDetails {
  return { name: account.name, email: account.email, pendingEmail: account.pendingEmail }
}

export async function getAccount(
  userId: string,
  dependencies: AccountDependencies = defaultDependencies,
): Promise<AccountDetails> {
  const account = await requireAccount(userId, dependencies.repository)
  return publicAccount(account)
}

export async function updateAccountName(
  userId: string,
  nameInput: string,
  dependencies: AccountDependencies = defaultDependencies,
): Promise<AccountDetails> {
  const name = nameInput.trim()
  if (!name || name.length > 255) {
    throw new AccountValidationError('Informe um nome com até 255 caracteres.')
  }

  const account = await dependencies.repository.updateName(userId, name)
  if (!account) throw new AccountNotFoundError()
  return publicAccount(account)
}

export async function requestEmailChange(
  userId: string,
  input: { newEmail: string; currentPassword: string },
  dependencies: AccountDependencies = defaultDependencies,
): Promise<{ email: string; pendingEmail: string }> {
  const account = await requireAccount(userId, dependencies.repository)
  const email = input.newEmail.trim().toLowerCase()
  if (email.length > 255 || !emailPattern.test(email)) {
    throw new AccountValidationError('Informe um e-mail válido com até 255 caracteres.')
  }
  if (!input.currentPassword || Buffer.byteLength(input.currentPassword, 'utf8') > 72) {
    throw new AccountReauthenticationError()
  }
  if (!await dependencies.comparePassword(input.currentPassword, account.passwordHash)) {
    throw new AccountReauthenticationError()
  }
  if (email === account.email) {
    throw new AccountValidationError('O novo e-mail deve ser diferente do e-mail atual.')
  }
  if (await dependencies.repository.emailExists(email)) {
    throw new AccountEmailConflictError()
  }

  const token = dependencies.generateToken()
  if (!/^[a-f\d]{64}$/i.test(token)) {
    throw new Error('O gerador de token de confirmação produziu um valor inválido.')
  }
  const tokenHash = hashToken(token)
  const expiresAt = new Date(dependencies.now().getTime() + verificationLifetimeMinutes * 60_000)
  await dependencies.repository.saveEmailChange({ userId, email, tokenHash, expiresAt })

  const verificationUrl = new URL('/confirmar-email', dependencies.webBaseUrl)
  verificationUrl.searchParams.set('token', token)
  try {
    await dependencies.sendVerificationEmail(email, verificationUrl.toString())
  } catch {
    await dependencies.repository.deleteEmailChange(tokenHash)
    throw new EmailDeliveryError()
  }

  return { email: account.email, pendingEmail: email }
}

export async function confirmEmailChange(
  token: string,
  dependencies: AccountDependencies = defaultDependencies,
): Promise<{ email: string }> {
  if (!/^[a-f\d]{64}$/i.test(token)) throw new InvalidEmailVerificationError()

  let change: { email: string; previousEmail: string } | null
  try {
    change = await dependencies.repository.completeEmailChange(hashToken(token), dependencies.now())
  } catch (error) {
    if (error instanceof AccountEmailUniqueConstraintError) throw new AccountEmailConflictError()
    throw error
  }
  if (!change) throw new InvalidEmailVerificationError()

  try {
    await dependencies.sendEmailChangedNotice(change.previousEmail, change.email)
  } catch {
    console.error('Não foi possível enviar o aviso de alteração de e-mail.')
  }

  return { email: change.email }
}

export async function changePassword(
  userId: string,
  input: { currentPassword: string; newPassword: string },
  dependencies: AccountDependencies = defaultDependencies,
): Promise<void> {
  const account = await requireAccount(userId, dependencies.repository)
  if (!input.currentPassword || Buffer.byteLength(input.currentPassword, 'utf8') > 72) {
    throw new AccountReauthenticationError()
  }
  if (!await dependencies.comparePassword(input.currentPassword, account.passwordHash)) {
    throw new AccountReauthenticationError()
  }
  if (!isStrongPassword(input.newPassword)) throw new WeakPasswordError()
  if (input.currentPassword === input.newPassword) {
    throw new AccountValidationError('A nova senha deve ser diferente da senha atual.')
  }

  const passwordHash = await dependencies.hashPassword(input.newPassword)
  const updated = await dependencies.repository.updatePassword(userId, passwordHash)
  if (!updated) throw new AccountNotFoundError()
}
