import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { test } from 'node:test'
import { WeakPasswordError } from '../src/services/auth.service.js'
import {
  InvalidPasswordResetTokenError,
  requestPasswordReset,
  resetPassword,
  type PasswordResetDependencies,
} from '../src/services/password-reset.service.js'

const now = new Date('2026-10-26T15:00:00.000Z')
const token = 'a'.repeat(64)
const tokenHash = createHash('sha256').update(token).digest('hex')

function createDependencies(overrides: Partial<PasswordResetDependencies> = {}): PasswordResetDependencies {
  return {
    repository: {
      findActiveByEmail: async () => ({ id: 'user-1', sessionVersion: 3 }),
      saveRequest: async () => true,
      deleteRequest: async () => undefined,
      consumeAndUpdatePassword: async () => ({ email: 'ana@example.com' }),
    },
    hashPassword: async (password) => `hash:${password}`,
    sendResetEmail: async () => undefined,
    sendResetNotice: async () => undefined,
    generateToken: () => token,
    now: () => now,
    wait: async () => undefined,
    webBaseUrl: 'http://localhost:5173',
    ...overrides,
  }
}

test('does not reveal whether an account exists or send email for an unknown address', async () => {
  let sent = false
  const dependencies = createDependencies({
    repository: { ...createDependencies().repository, findActiveByEmail: async () => null },
    sendResetEmail: async () => { sent = true },
  })

  await assert.doesNotReject(requestPasswordReset('missing@example.com', dependencies))
  assert.equal(sent, false)
})

test('stores only a token hash and sends a 30-minute reset link to the active address', async () => {
  let stored: unknown
  let delivered: unknown
  const dependencies = createDependencies({
    repository: {
      ...createDependencies().repository,
      saveRequest: async (input) => { stored = input; return true },
    },
    sendResetEmail: async (email, url) => { delivered = { email, url } },
  })

  await requestPasswordReset(' ANA@EXAMPLE.COM ', dependencies)

  assert.deepEqual(stored, {
    userId: 'user-1',
    sessionVersion: 3,
    tokenHash,
    expiresAt: new Date('2026-10-26T15:30:00.000Z'),
    requestedAt: now,
    cooldownBefore: new Date('2026-10-26T14:55:00.000Z'),
  })
  assert.deepEqual(delivered, {
    email: 'ana@example.com',
    url: `http://localhost:5173/redefinir-senha?token=${token}`,
  })
})

test('does not send another message during the account cooldown', async () => {
  let sent = false
  const dependencies = createDependencies({
    repository: { ...createDependencies().repository, saveRequest: async () => false },
    sendResetEmail: async () => { sent = true },
  })

  await requestPasswordReset('ana@example.com', dependencies)
  assert.equal(sent, false)
})

test('consumes the token with the new password hash and sends a notice', async () => {
  let consumed: unknown
  let notified = ''
  const dependencies = createDependencies({
    repository: {
      ...createDependencies().repository,
      consumeAndUpdatePassword: async (...args) => {
        consumed = args
        return { email: 'ana@example.com' }
      },
    },
    sendResetNotice: async (email) => { notified = email },
  })

  await resetPassword(token, 'New-password-456!', dependencies)

  assert.deepEqual(consumed, [tokenHash, now, 'hash:New-password-456!'])
  assert.equal(notified, 'ana@example.com')
})

test('rejects weak passwords and expired or reused tokens', async () => {
  const dependencies = createDependencies({
    repository: { ...createDependencies().repository, consumeAndUpdatePassword: async () => null },
  })

  await assert.rejects(resetPassword(token, 'weak', dependencies), WeakPasswordError)
  await assert.rejects(resetPassword('wrong-token', 'New-password-456!', dependencies), InvalidPasswordResetTokenError)
  await assert.rejects(resetPassword(token, 'New-password-456!', dependencies), InvalidPasswordResetTokenError)
})
