import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { test } from 'node:test'

process.env.JWT_SECRET ??= 'test-secret-at-least-32-bytes-long!!'
process.env.DATABASE_URL ??= 'postgresql://test:test@localhost:5432/test'

const [
  {
    changeUserRole,
    changeUserStatus,
    getAdminUserDetail,
    inviteUser,
    listAdminUserAudit,
    listAdminUsers,
    revokeUserSessions,
    triggerAdminPasswordReset,
    updateAdminUser,
  },
  {
    AdminUserConflictError,
    AdminUserNotFoundError,
    AdminUserReauthenticationError,
    AdminUserValidationError,
  },
] = await Promise.all([
  import('../src/services/admin-user.service.js'),
  import('../src/errors/admin-user.errors.js'),
])

const adminId = randomUUID()
const targetId = randomUUID()
const fixedNow = new Date('2026-12-06T12:00:00.000Z')
const fixedToken = 'a'.repeat(64)

function sampleUser(overrides: Partial<Awaited<ReturnType<typeof inviteUser>>> = {}) {
  return {
    id: targetId,
    name: 'Maria Voluntária',
    email: 'maria@example.test',
    phone: '88999990000',
    role: 'VOLUNTARIO' as const,
    active: true,
    createdAt: fixedNow,
    deactivatedAt: null,
    hasPendingEmail: false,
    hasPendingPasswordReset: false,
    counts: { campaigns: 0, donations: 2, inventoryMovements: 5 },
    ...overrides,
  }
}

function createDependencies(overrides: Partial<Parameters<typeof inviteUser>[2]> = {}) {
  return {
    repository: {
      listUsers: async () => ({
        users: [sampleUser()],
        summary: { total: 1, active: 1, deactivated: 0, byRole: { ADMINISTRADOR: 1, VOLUNTARIO: 0, DOADOR: 0 } },
        page: 1,
        limit: 20,
        total: 1,
        totalPages: 1,
      }),
      findDetail: async () => null,
      findAdminPasswordHash: async () => 'hashed-admin-password',
      createInvitedUser: async (input: { name: string; email: string; phone: string | null; role: 'ADMINISTRADOR' | 'VOLUNTARIO' | 'DOADOR' }) =>
        sampleUser({ name: input.name, email: input.email, phone: input.phone, role: input.role, hasPendingPasswordReset: true }),
      updateRole: async () => sampleUser(),
      updateStatus: async () => sampleUser({ active: false, deactivatedAt: fixedNow }),
      revokeSessions: async () => sampleUser(),
      updateData: async () => sampleUser({ name: 'Maria Atualizada' }),
      createPasswordReset: async () => ({ email: 'maria@example.test' }),
      listAudit: async () => ({ events: [], page: 1, limit: 20, total: 0, totalPages: 0 }),
    },
    hashPassword: async (password: string) => `hashed:${password}`,
    comparePassword: async (password: string, hash: string) => password === 'SenhaAdmin@123' && hash === 'hashed-admin-password',
    generateToken: () => fixedToken,
    generateRandomPassword: () => 'random-unusable-secret',
    now: () => fixedNow,
    webBaseUrl: 'https://conecta.example.test',
    ...overrides,
  }
}

test('inviteUser normalizes fields, hashes invite token and builds invite URL with convite=1', async () => {
  let capturedInput: Record<string, unknown> | undefined
  const deps = createDependencies()
  deps.repository.createInvitedUser = async (input) => {
    capturedInput = input
    return sampleUser({ name: input.name, email: input.email, phone: input.phone, role: input.role, hasPendingPasswordReset: true })
  }

  const user = await inviteUser(
    adminId,
    { name: '  João Silva ', email: '  JOAO@Example.Test ', phone: '(88) 99988-7766', role: 'VOLUNTARIO', reason: ' Novo voluntário ' },
    deps,
  )

  assert.equal(user.email, 'joao@example.test')
  assert.equal(capturedInput?.name, 'João Silva')
  assert.equal(capturedInput?.phone, '88999887766')
  assert.equal(capturedInput?.reason, 'Novo voluntário')
  assert.equal(capturedInput?.tokenHash, createHash('sha256').update(fixedToken).digest('hex'))
  assert.equal(capturedInput?.inviteUrl, `https://conecta.example.test/redefinir-senha?token=${fixedToken}&convite=1`)
})

test('inviteUser requires admin reauthentication when inviting ADMINISTRADOR', async () => {
  const deps = createDependencies()
  await assert.rejects(
    inviteUser(adminId, { name: 'Novo Admin', email: 'novo-admin@example.test', role: 'ADMINISTRADOR', currentPassword: 'wrong' }, deps),
    AdminUserReauthenticationError,
  )

  const invited = await inviteUser(
    adminId,
    { name: 'Novo Admin', email: 'novo-admin@example.test', role: 'ADMINISTRADOR', currentPassword: 'SenhaAdmin@123' },
    deps,
  )
  assert.equal(invited.role, 'ADMINISTRADOR')
})

test('changeUserRole rejects self-modification and requires admin password on promotion to ADMINISTRADOR', async () => {
  const deps = createDependencies()

  await assert.rejects(
    changeUserRole(adminId, adminId, { role: 'VOLUNTARIO' }, deps),
    (error: unknown) => error instanceof AdminUserConflictError && error.code === 'AUTO_ALTERACAO_NAO_PERMITIDA',
  )

  await assert.rejects(
    changeUserRole(adminId, targetId, { role: 'ADMINISTRADOR', currentPassword: 'invalid' }, deps),
    AdminUserReauthenticationError,
  )

  const updated = await changeUserRole(
    adminId,
    targetId,
    { role: 'ADMINISTRADOR', currentPassword: 'SenhaAdmin@123', reason: 'Coordenação' },
    deps,
  )
  assert.equal(updated.id, targetId)
})

test('changeUserStatus and revokeUserSessions block self actions and invalid UUIDs', async () => {
  const deps = createDependencies()

  await assert.rejects(
    changeUserStatus(adminId, adminId, { active: false }, deps),
    (error: unknown) => error instanceof AdminUserConflictError && error.code === 'AUTO_DESATIVACAO_NAO_PERMITIDA',
  )
  await assert.rejects(
    revokeUserSessions(adminId, adminId, {}, deps),
    (error: unknown) => error instanceof AdminUserConflictError && error.code === 'AUTO_ALTERACAO_NAO_PERMITIDA',
  )
  await assert.rejects(
    getAdminUserDetail('not-a-uuid', deps),
    AdminUserValidationError,
  )
  await assert.rejects(
    getAdminUserDetail(targetId, deps),
    AdminUserNotFoundError,
  )
})

test('updateAdminUser validates phone digits and reason length', async () => {
  const deps = createDependencies()
  await assert.rejects(
    updateAdminUser(adminId, targetId, { name: 'Maria', phone: '123' }, deps),
    AdminUserValidationError,
  )
  await assert.rejects(
    updateAdminUser(adminId, targetId, { name: 'Maria', reason: 'x'.repeat(501) }, deps),
    AdminUserValidationError,
  )

  const updated = await updateAdminUser(adminId, targetId, { name: ' Maria Atualizada ', phone: '(88) 98888-7777' }, deps)
  assert.equal(updated.name, 'Maria Atualizada')
})

test('triggerAdminPasswordReset builds reset link and validates not found', async () => {
  let resetUrl = ''
  const deps = createDependencies()
  deps.repository.createPasswordReset = async (input) => {
    resetUrl = input.resetUrl
    return { email: 'maria@example.test' }
  }

  const result = await triggerAdminPasswordReset(adminId, targetId, { reason: 'Solicitado pelo voluntário' }, deps)
  assert.equal(result.email, 'maria@example.test')
  assert.equal(resetUrl, `https://conecta.example.test/redefinir-senha?token=${fixedToken}`)

  deps.repository.createPasswordReset = async () => null
  await assert.rejects(triggerAdminPasswordReset(adminId, targetId, {}, deps), AdminUserNotFoundError)
})

test('listAdminUsers and listAdminUserAudit validate pagination and filter bounds', async () => {
  const deps = createDependencies()
  await assert.rejects(listAdminUsers({ page: 0 }, deps), AdminUserValidationError)
  await assert.rejects(listAdminUsers({ limit: 101 }, deps), AdminUserValidationError)
  await assert.rejects(listAdminUserAudit({ targetUserId: 'invalid' }, deps), AdminUserValidationError)

  const page = await listAdminUsers({ page: 1, limit: 20, status: 'ATIVOS', sortBy: 'nome', sortDirection: 'asc' }, deps)
  assert.equal(page.users.length, 1)
})
