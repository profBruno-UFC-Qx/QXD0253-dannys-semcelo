import bcrypt from 'bcryptjs'
import { createDonor, findUserByEmail } from '../repositories/auth.repository.js'

export class EmailAlreadyRegisteredError extends Error {
  constructor() {
    super('Este e-mail já está cadastrado.')
    this.name = 'EmailAlreadyRegisteredError'
  }
}

type NewDonor = {
  name: string
  email: string
  password: string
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

const defaultDependencies: RegistrationDependencies = {
  findByEmail: findUserByEmail,
  create: createDonor,
  hashPassword: (password) => bcrypt.hash(password, 12),
}

function isUniqueConstraintViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002'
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
