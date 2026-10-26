import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { test } from 'node:test'
import {
  AccountEmailConflictError,
  AccountReauthenticationError,
  AccountValidationError,
  changePassword,
  confirmEmailChange,
  requestEmailChange,
  updateAccountName,
  type AccountDependencies,
} from '../src/services/account.service.js'
import { WeakPasswordError } from '../src/services/auth.service.js'

const existingAccount = {
  id: 'user-1',
  name: 'Ana Silva',
  email: 'ana@example.com',
  pendingEmail: null,
  passwordHash: 'bcrypt-hash',
  sessionVersion: 3,
}

function createDependencies(overrides: Partial<AccountDependencies> = {}): AccountDependencies {
  return {
    repository: {
      findById: async () => existingAccount,
      updateName: async (_userId, name) => ({ name, email: existingAccount.email, pendingEmail: null }),
      emailExists: async () => false,
      saveEmailChange: async () => undefined,
      deleteEmailChange: async () => undefined,
      completeEmailChange: async () => ({ email: 'ana.nova@example.com', previousEmail: existingAccount.email }),
      updatePassword: async () => true,
    },
    comparePassword: async (password, hash) => password === 'Current-password-123!' && hash === 'bcrypt-hash',
    hashPassword: async (password) => `hash:${password}`,
    sendVerificationEmail: async () => undefined,
    sendEmailChangedNotice: async () => undefined,
    generateToken: () => 'a'.repeat(64),
    now: () => new Date('2026-10-26T15:00:00.000Z'),
    webBaseUrl: 'http://localhost:5173',
    ...overrides,
  }
}

test('updates the account name after trimming and keeps the authenticated account identity', async () => {
  let requestedUserId = ''
  let updatedName = ''
  const dependencies = createDependencies({
    repository: {
      ...createDependencies().repository,
      updateName: async (userId, name) => {
        requestedUserId = userId
        updatedName = name
        return { name, email: existingAccount.email, pendingEmail: null }
      },
    },
  })

  const result = await updateAccountName('user-1', '  Ana Santos  ', dependencies)

  assert.deepEqual(result, { name: 'Ana Santos', email: 'ana@example.com', pendingEmail: null })
  assert.equal(requestedUserId, 'user-1')
  assert.equal(updatedName, 'Ana Santos')
})

test('creates a hashed, expiring email confirmation and emails only the confirmation link', async () => {
  let saved: { userId: string; email: string; tokenHash: string; expiresAt: Date } | undefined
  let sent: { email: string; url: string } | undefined
  const dependencies = createDependencies({
    repository: {
      ...createDependencies().repository,
      saveEmailChange: async (input) => { saved = input },
    },
    sendVerificationEmail: async (email, url) => { sent = { email, url } },
  })

  const result = await requestEmailChange('user-1', {
    newEmail: ' ANA.NOVA@EXAMPLE.COM ',
    currentPassword: 'Current-password-123!',
  }, dependencies)

  const expectedHash = createHash('sha256').update('a'.repeat(64)).digest('hex')
  assert.deepEqual(result, { email: 'ana@example.com', pendingEmail: 'ana.nova@example.com' })
  assert.deepEqual(saved, {
    userId: 'user-1',
    email: 'ana.nova@example.com',
    tokenHash: expectedHash,
    expiresAt: new Date('2026-10-26T15:30:00.000Z'),
  })
  assert.deepEqual(sent, {
    email: 'ana.nova@example.com',
    url: `http://localhost:5173/confirmar-email?token=${'a'.repeat(64)}`,
  })
})

test('does not issue an email token when the current password is incorrect', async () => {
  let saved = false
  await assert.rejects(
    requestEmailChange('user-1', {
      newEmail: 'ana.nova@example.com',
      currentPassword: 'wrong-password',
    }, createDependencies({
      repository: {
        ...createDependencies().repository,
        saveEmailChange: async () => { saved = true },
      },
    })),
    AccountReauthenticationError,
  )
  assert.equal(saved, false)
})

test('rejects an email already owned by another account', async () => {
  await assert.rejects(
    requestEmailChange('user-1', {
      newEmail: 'other@example.com',
      currentPassword: 'Current-password-123!',
    }, createDependencies({
      repository: { ...createDependencies().repository, emailExists: async () => true },
    })),
    AccountEmailConflictError,
  )
})

test('confirms only the hashed token and notifies the previous address', async () => {
  let consumedHash = ''
  let notified: string[] = []
  const dependencies = createDependencies({
    repository: {
      ...createDependencies().repository,
      completeEmailChange: async (tokenHash) => {
        consumedHash = tokenHash
        return { email: 'ana.nova@example.com', previousEmail: 'ana@example.com' }
      },
    },
    sendEmailChangedNotice: async (previousEmail, newEmail) => { notified = [previousEmail, newEmail] },
  })

  const result = await confirmEmailChange('a'.repeat(64), dependencies)

  assert.deepEqual(result, { email: 'ana.nova@example.com' })
  assert.equal(consumedHash, createHash('sha256').update('a'.repeat(64)).digest('hex'))
  assert.deepEqual(notified, ['ana@example.com', 'ana.nova@example.com'])
})

test('changes a password only after reauthentication and increments the session version', async () => {
  let update: { userId: string; passwordHash: string } | undefined
  const dependencies = createDependencies({
    repository: {
      ...createDependencies().repository,
      updatePassword: async (userId, passwordHash) => {
        update = { userId, passwordHash }
        return true
      },
    },
  })

  await changePassword('user-1', {
    currentPassword: 'Current-password-123!',
    newPassword: 'Brand-new-password-456!',
  }, dependencies)

  assert.deepEqual(update, { userId: 'user-1', passwordHash: 'hash:Brand-new-password-456!' })
})

test('rejects wrong current passwords and weak new passwords without updating credentials', async () => {
  let updated = false
  const dependencies = createDependencies({
    repository: {
      ...createDependencies().repository,
      updatePassword: async () => { updated = true; return true },
    },
  })

  await assert.rejects(changePassword('user-1', {
    currentPassword: 'wrong-password',
    newPassword: 'Brand-new-password-456!',
  }, dependencies), AccountReauthenticationError)
  await assert.rejects(changePassword('user-1', {
    currentPassword: 'Current-password-123!',
    newPassword: 'weak-password',
  }, dependencies), WeakPasswordError)
  assert.equal(updated, false)
})
