import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { BootstrapAdministrator } from '../src/types/admin-bootstrap.js'

process.env.JWT_SECRET ??= 'test-secret-at-least-32-bytes-long!!'
process.env.DATABASE_URL ??= 'postgresql://test:test@localhost:5432/test'

const {
  AdministratorAlreadyProvisionedError,
  BootstrapEmailInUseError,
  BootstrapValidationError,
  bootstrapFirstAdministrator,
} = await import('../src/services/admin-bootstrap.service.js')

const validInput = {
  name: ' Ana Administradora ',
  email: ' ANA@EXAMPLE.COM ',
  password: 'senha-segura-123',
}

test('bootstraps a normalized first administrator with a password hash', async () => {
  let persisted: BootstrapAdministrator | undefined
  const user = await bootstrapFirstAdministrator(validInput, {
    hashPassword: async (password) => `bcrypt:${password}`,
    createFirstAdministrator: async (administrator) => {
      persisted = administrator
      return { kind: 'created', id: 'admin-1', email: administrator.email }
    },
  })

  assert.deepEqual(persisted, {
    name: 'Ana Administradora',
    email: 'ana@example.com',
    passwordHash: 'bcrypt:senha-segura-123',
  })
  assert.deepEqual(user, { id: 'admin-1', email: 'ana@example.com' })
})

test('rejects invalid bootstrap credentials before touching the repository', async () => {
  let repositoryCalled = false
  const dependencies = {
    hashPassword: async () => 'hash',
    createFirstAdministrator: async () => {
      repositoryCalled = true
      return { kind: 'created' as const, id: 'admin-1', email: 'ana@example.com' }
    },
  }

  await assert.rejects(bootstrapFirstAdministrator({ ...validInput, password: '123' }, dependencies), BootstrapValidationError)
  await assert.rejects(bootstrapFirstAdministrator({ ...validInput, email: 'email-inválido' }, dependencies), BootstrapValidationError)
  assert.equal(repositoryCalled, false)
})

test('does not create another administrator or promote an existing public user', async () => {
  const hashPassword = async () => 'hash'
  await assert.rejects(bootstrapFirstAdministrator(validInput, {
    hashPassword,
    createFirstAdministrator: async () => ({ kind: 'administrator-exists' }),
  }), AdministratorAlreadyProvisionedError)
  await assert.rejects(bootstrapFirstAdministrator(validInput, {
    hashPassword,
    createFirstAdministrator: async () => ({ kind: 'email-in-use' }),
  }), BootstrapEmailInUseError)
})
