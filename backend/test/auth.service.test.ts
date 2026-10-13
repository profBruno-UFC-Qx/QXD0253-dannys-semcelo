import assert from 'node:assert/strict'
import { test } from 'node:test'
import bcrypt from 'bcryptjs'

process.env.DATABASE_URL ??= 'postgresql://test:test@localhost:5432/test'

const { EmailAlreadyRegisteredError, registerDonor } = await import('../src/services/auth.service.js')

const registration = { name: ' Ana Silva ', email: ' ANA@EXAMPLE.COM ', password: 'senha-forte-123' }

test('registers a donor with a normalized email and a bcrypt password hash', async () => {
  let persistedData: { name: string; email: string; passwordHash: string } | undefined
  const createdAt = new Date('2026-01-01T12:00:00Z')

  const user = await registerDonor(registration, {
    findByEmail: async () => false,
    hashPassword: (password) => bcrypt.hash(password, 12),
    create: async (data) => {
      persistedData = data
      return {
        id: 'user-1',
        name: data.name,
        email: data.email,
        role: 'DOADOR',
        createdAt,
      }
    },
  })

  assert.equal(user.role, 'DOADOR')
  assert.equal(user.email, 'ana@example.com')
  assert.equal('passwordHash' in user, false)
  assert.deepEqual(persistedData && { name: persistedData.name, email: persistedData.email }, {
    name: 'Ana Silva',
    email: 'ana@example.com',
  })
  assert.ok(persistedData?.passwordHash)
  assert.notEqual(persistedData?.passwordHash, registration.password)
  assert.equal(await bcrypt.compare(registration.password, persistedData!.passwordHash), true)
  assert.equal(bcrypt.getRounds(persistedData!.passwordHash), 12)
})

test('rejects an existing email without hashing the password or creating a user', async () => {
  let hashedPassword = false
  let attemptedCreation = false

  await assert.rejects(
    registerDonor(registration, {
      findByEmail: async () => true,
      hashPassword: async () => {
        hashedPassword = true
        return 'hash'
      },
      create: async () => {
        attemptedCreation = true
        throw new Error('não deveria criar')
      },
    }),
    EmailAlreadyRegisteredError,
  )
  assert.equal(hashedPassword, false)
  assert.equal(attemptedCreation, false)
})

test('maps a database uniqueness conflict to an email conflict error', async () => {
  await assert.rejects(
    registerDonor(registration, {
      findByEmail: async () => false,
      hashPassword: async () => 'bcrypt-hash',
      create: async () => {
        throw { code: 'P2002' }
      },
    }),
    (error: unknown) => error instanceof EmailAlreadyRegisteredError
      && error.message === 'Este e-mail já está cadastrado.',
  )
})
