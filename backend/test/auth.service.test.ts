import assert from 'node:assert/strict'
import { test } from 'node:test'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
process.env.JWT_SECRET ??= 'test-secret-at-least-32-bytes-long!!'

process.env.DATABASE_URL ??= 'postgresql://test:test@localhost:5432/test'

const {
  createAuthToken,
  EmailAlreadyRegisteredError,
  InvalidCredentialsError,
  login,
  registerDonor,
  WeakPasswordError,
} = await import('../src/services/auth.service.js')

const registration = { name: ' Ana Silva ', email: ' ANA@EXAMPLE.COM ', password: 'Senha-forte-123!' }

test('rejects a weak password before querying or storing the user', async () => {
  let repositoryCalled = false
  await assert.rejects(
    registerDonor({ ...registration, password: 'senha-forte-123' }, {
      findByEmail: async () => {
        repositoryCalled = true
        return false
      },
      hashPassword: async () => 'hash',
      create: async () => {
        repositoryCalled = true
        throw new Error('não deveria criar')
      },
    }),
    WeakPasswordError,
  )
  assert.equal(repositoryCalled, false)
})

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

test('authenticates active users and issues a token without exposing the password hash', async () => {
  let signedSubject: string | undefined
  let signedRole: string | undefined
  const result = await login(' ANA@EXAMPLE.COM ', 'correct-password', {
    findCredentials: async (email) => {
      assert.equal(email, 'ana@example.com')
      return {
        id: 'user-1',
        name: 'Ana Silva',
        email,
        passwordHash: 'bcrypt-hash',
        role: 'DOADOR',
        deactivatedAt: null,
        sessionVersion: 2,
      }
    },
    comparePassword: async (password, hash) => password === 'correct-password' && hash === 'bcrypt-hash',
    signToken: (id, role, sessionVersion) => {
      signedSubject = id
      signedRole = role
      assert.equal(sessionVersion, 2)
      return 'signed-token'
    },
  })

  assert.equal(result.token, 'signed-token')
  assert.equal(signedSubject, 'user-1')
  assert.equal(signedRole, 'DOADOR')
  assert.deepEqual(result.user, {
    id: 'user-1',
    name: 'Ana Silva',
    email: 'ana@example.com',
    role: 'DOADOR',
  })
})

test('issues a signed JWT with the user id, papel, and expiry claims', async () => {
  const result = await login('ana@example.com', 'correct-password', {
    findCredentials: async (email) => ({
      id: 'user-42',
      name: 'Ana Silva',
      email,
      passwordHash: 'bcrypt-hash',
      role: 'VOLUNTARIO',
      deactivatedAt: null,
      sessionVersion: 0,
    }),
    comparePassword: async () => true,
    signToken: createAuthToken,
  })

  const decoded = jwt.verify(result.token, process.env.JWT_SECRET!, { algorithms: ['HS256'] })
  assert.notEqual(typeof decoded, 'string')
  if (typeof decoded === 'string') {
    assert.fail('JWT deveria conter um objeto de claims')
  }
  assert.equal(decoded.sub, 'user-42')
  assert.equal(decoded.id, 'user-42')
  assert.equal(decoded.papel, 'VOLUNTARIO')
  assert.equal(typeof decoded.iat, 'number')
  assert.equal(typeof decoded.exp, 'number')
  assert.ok(decoded.exp! > decoded.iat!)
  assert.ok(decoded.exp! - decoded.iat! <= 15 * 60)
})

test('rejects invalid credentials, unknown roles, and deactivated accounts', async () => {
  const base = {
    id: 'user-1',
    name: 'Ana Silva',
    email: 'ana@example.com',
    passwordHash: 'bcrypt-hash',
    role: 'DOADOR',
    deactivatedAt: null as Date | null,
    sessionVersion: 0,
  }
  const dependencies = {
    findCredentials: async () => base,
    comparePassword: async () => false,
    signToken: () => 'must-not-be-issued',
  }

  await assert.rejects(login(base.email, 'wrong', dependencies), InvalidCredentialsError)
  await assert.rejects(
    login(base.email, 'password', {
      ...dependencies,
      comparePassword: async () => true,
      findCredentials: async () => ({ ...base, role: 'INVALIDO' }),
    }),
    InvalidCredentialsError,
  )
  await assert.rejects(
    login(base.email, 'password', {
      ...dependencies,
      comparePassword: async () => true,
      findCredentials: async () => ({ ...base, deactivatedAt: new Date() }),
    }),
    InvalidCredentialsError,
  )
})
