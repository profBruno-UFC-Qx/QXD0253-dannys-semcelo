import bcrypt from 'bcryptjs'
import { createFirstAdministrator as persistFirstAdministrator } from '../repositories/admin-bootstrap.repository.js'
import type { BootstrapAdministrator, BootstrapResult } from '../types/admin-bootstrap.js'

type BootstrapDependencies = {
  hashPassword: (password: string) => Promise<string>
  createFirstAdministrator: (administrator: BootstrapAdministrator) => Promise<BootstrapResult>
}

export class AdministratorAlreadyProvisionedError extends Error {
  constructor() {
    super('Já existe um administrador. O bootstrap inicial foi encerrado.')
    this.name = 'AdministratorAlreadyProvisionedError'
  }
}

export class BootstrapEmailInUseError extends Error {
  constructor() {
    super('Este e-mail já pertence a uma conta. O bootstrap não altera papéis existentes.')
    this.name = 'BootstrapEmailInUseError'
  }
}

export class BootstrapValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'BootstrapValidationError'
  }
}

const defaultDependencies: BootstrapDependencies = {
  hashPassword: (password) => bcrypt.hash(password, 12),
  createFirstAdministrator: persistFirstAdministrator,
}

const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export async function bootstrapFirstAdministrator(
  input: { name: string; email: string; password: string },
  dependencies: BootstrapDependencies = defaultDependencies,
): Promise<{ id: string; email: string }> {
  if (typeof input.name !== 'string' || typeof input.email !== 'string' || typeof input.password !== 'string') {
    throw new BootstrapValidationError('Informe nome, e-mail e senha para o administrador inicial.')
  }
  const name = input.name.trim()
  const email = input.email.trim().toLowerCase()
  const passwordBytes = Buffer.byteLength(input.password, 'utf8')

  if (name.length === 0 || name.length > 255) {
    throw new BootstrapValidationError('O nome deve ter entre 1 e 255 caracteres.')
  }
  if (email.length > 255 || !validEmail.test(email)) {
    throw new BootstrapValidationError('Informe um e-mail válido com até 255 caracteres.')
  }
  if (passwordBytes < 8 || passwordBytes > 72) {
    throw new BootstrapValidationError('A senha deve ter entre 8 e 72 bytes UTF-8.')
  }

  const passwordHash = await dependencies.hashPassword(input.password)
  const result = await dependencies.createFirstAdministrator({ name, email, passwordHash })
  if (result.kind === 'administrator-exists') {
    throw new AdministratorAlreadyProvisionedError()
  }
  if (result.kind === 'email-in-use') {
    throw new BootstrapEmailInUseError()
  }
  return { id: result.id, email: result.email }
}
