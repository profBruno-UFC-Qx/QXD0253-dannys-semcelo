import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { env } from '../config/env.js'
import { accessTokenLifetimeSeconds } from '../config/security.js'
import {
  createDonor,
  findUserByEmail,
  findUserCredentialsByEmail,
} from '../repositories/auth.repository.js'
import { isUserRole, type UserRole } from '../types/auth.js'

export class EmailAlreadyRegisteredError extends Error {
  constructor() {
    super('Este e-mail já está cadastrado.')
    this.name = 'EmailAlreadyRegisteredError'
  }
}

export class InvalidCredentialsError extends Error {
  constructor() {
    super('E-mail ou senha inválidos.')
    this.name = 'InvalidCredentialsError'
  }
}

type NewDonor = {
  name: string
  email: string
  password: string
}

type LoginDependencies = {
  findCredentials: (email: string) => Promise<{
    id: string
    name: string
    email: string
    passwordHash: string
    role: string
    deactivatedAt: Date | null
  } | null>
  comparePassword: (password: string, passwordHash: string) => Promise<boolean>
  signToken: (id: string, role: UserRole) => string
}

type RegistrationDependencies = {
  findByEmail: (email: string) => Promise<boolean>
  create: (data: { name: string; email: string; passwordHash: string }) => Promise<{
    id: string
    name: string
    email: string
    role: string
    createdAt: Date
  }>
  hashPassword: (password: string) => Promise<string>
}

export function createAuthToken(id: string, role: UserRole): string {
  return jwt.sign(
    { id, papel: role },
    env.jwtSecret,
    { subject: id, algorithm: 'HS256', expiresIn: accessTokenLifetimeSeconds },
  )
}

const defaultLoginDependencies: LoginDependencies = {
  findCredentials: async (email) => {
    const user = await findUserCredentialsByEmail(email)
    return user && {
      id: user.id,
      name: user.nome,
      email: user.email,
      passwordHash: user.senhaHash,
      role: user.papel,
      deactivatedAt: user.desativadoEm,
    }
  },
  comparePassword: bcrypt.compare,
  signToken: createAuthToken,
}

const defaultDependencies: RegistrationDependencies = {
  findByEmail: findUserByEmail,
  create: createDonor,
  hashPassword: (password) => bcrypt.hash(password, 12),
}

function isUniqueConstraintViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002'
}

export async function login(
  emailInput: string,
  password: string,
  dependencies: LoginDependencies = defaultLoginDependencies,
) {
  const email = emailInput.trim().toLowerCase()
  const user = await dependencies.findCredentials(email)
  if (
    !user
    || user.deactivatedAt
    || !isUserRole(user.role)
    || !await dependencies.comparePassword(password, user.passwordHash)
  ) {
    throw new InvalidCredentialsError()
  }

  const role: UserRole = user.role
  return {
    token: dependencies.signToken(user.id, role),
    user: { id: user.id, name: user.name, email: user.email, role },
  }
}

export async function registerDonor(
  newDonor: NewDonor,
  dependencies: RegistrationDependencies = defaultDependencies,
) {
  const email = newDonor.email.trim().toLowerCase()
  if (await dependencies.findByEmail(email)) {
    throw new EmailAlreadyRegisteredError()
  }

  const passwordHash = await dependencies.hashPassword(newDonor.password)

  try {
    return await dependencies.create({
      name: newDonor.name.trim(),
      email,
      passwordHash,
    })
  } catch (error) {
    if (isUniqueConstraintViolation(error)) {
      throw new EmailAlreadyRegisteredError()
    }
    throw error
  }
}
