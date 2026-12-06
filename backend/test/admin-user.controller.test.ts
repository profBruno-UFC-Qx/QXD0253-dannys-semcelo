import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import type { Request, Response } from 'express'

process.env.JWT_SECRET ??= 'test-secret-at-least-32-bytes-long!!'
process.env.DATABASE_URL ??= 'postgresql://test:test@localhost:5432/test'

const [
  {
    createAdminUserAuditListHandler,
    createAdminUserInviteHandler,
    createAdminUserListHandler,
    createAdminUserRoleUpdateHandler,
    createAdminUserStatusUpdateHandler,
    createAdminUserUpdateHandler,
  },
  {
    AdminUserConflictError,
    AdminUserNotFoundError,
    AdminUserReauthenticationError,
  },
] = await Promise.all([
  import('../src/controllers/admin-user.controller.js'),
  import('../src/errors/admin-user.errors.js'),
])

function createMockResponse() {
  const state: { status?: number; body?: unknown } = {}
  const response = {
    status(code: number) {
      state.status = code
      return this
    },
    json(payload: unknown) {
      state.body = payload
      return this
    },
  }
  return { state, response: response as unknown as Response }
}

const sampleUser = {
  id: randomUUID(),
  name: 'Ana Voluntária',
  email: 'ana@example.test',
  phone: '88999990000',
  role: 'VOLUNTARIO' as const,
  active: true,
  createdAt: new Date('2026-12-01T10:00:00.000Z'),
  deactivatedAt: null,
  hasPendingEmail: false,
  hasPendingPasswordReset: true,
  counts: { campaigns: 0, donations: 1, inventoryMovements: 4 },
}

test('list handler rejects invalid query parameters and serializes Portuguese contract without sensitive fields', async () => {
  const handler = createAdminUserListHandler({
    listUsers: async () => ({
      users: [sampleUser],
      summary: { total: 1, active: 1, deactivated: 0, byRole: { ADMINISTRADOR: 0, VOLUNTARIO: 1, DOADOR: 0 } },
      page: 1,
      limit: 20,
      total: 1,
      totalPages: 1,
    }),
  })

  const invalid = createMockResponse()
  await handler({ query: { papel: 'SUPERADMIN' } } as unknown as Request, invalid.response, () => {})
  assert.equal(invalid.state.status, 400)

  const valid = createMockResponse()
  await handler({ query: { page: '1', limit: '20', papel: 'VOLUNTARIO', status: 'ATIVOS' } } as unknown as Request, valid.response, () => {})
  assert.equal(valid.state.status, 200)
  const payload = valid.state.body as { usuarios: Array<Record<string, unknown>>; resumo: Record<string, unknown> }
  assert.equal(payload.usuarios.length, 1)
  assert.equal(payload.usuarios[0]?.papel, 'VOLUNTARIO')
  assert.equal('senhaHash' in payload.usuarios[0]!, false)
  assert.equal('versaoSessao' in payload.usuarios[0]!, false)
})

test('invite handler enforces strict field allowlist and maps 409/422 errors cleanly', async () => {
  const rejectHandler = createAdminUserInviteHandler({
    inviteUser: async () => {
      throw new AdminUserConflictError('Este e-mail já está cadastrado.', 'EMAIL_JA_CADASTRADO')
    },
  })

  const extraField = createMockResponse()
  await rejectHandler(
    { user: { id: randomUUID(), role: 'ADMINISTRADOR' }, body: { nome: 'A', email: 'a@b.co', papel: 'DOADOR', versaoSessao: 99 } } as unknown as Request,
    extraField.response,
    () => {},
  )
  assert.equal(extraField.state.status, 400)

  const conflict = createMockResponse()
  await rejectHandler(
    { user: { id: randomUUID(), role: 'ADMINISTRADOR' }, body: { nome: 'A', email: 'a@b.co', papel: 'DOADOR' } } as unknown as Request,
    conflict.response,
    () => {},
  )
  assert.equal(conflict.state.status, 409)
  assert.deepEqual(conflict.state.body, { erro: 'Este e-mail já está cadastrado.', codigo: 'EMAIL_JA_CADASTRADO' })
})

test('role update handler returns 422 on reauthentication error so active session is not terminated', async () => {
  const handler = createAdminUserRoleUpdateHandler({
    changeUserRole: async () => {
      throw new AdminUserReauthenticationError()
    },
  })

  const result = createMockResponse()
  await handler(
    {
      user: { id: randomUUID(), role: 'ADMINISTRADOR' },
      params: { id: randomUUID() },
      body: { papel: 'ADMINISTRADOR', senhaAtual: 'errada' },
    } as unknown as Request,
    result.response,
    () => {},
  )
  assert.equal(result.state.status, 422)
  assert.deepEqual(result.state.body, {
    erro: 'A senha atual do administrador está incorreta.',
    codigo: 'REAUTENTICACAO_INVALIDA',
  })
})

test('status and update handlers map 404 and reject malformed payloads', async () => {
  const statusHandler = createAdminUserStatusUpdateHandler({
    changeUserStatus: async () => {
      throw new AdminUserNotFoundError()
    },
  })

  const badStatus = createMockResponse()
  await statusHandler(
    { user: { id: randomUUID(), role: 'ADMINISTRADOR' }, params: { id: randomUUID() }, body: { ativo: 'sim' } } as unknown as Request,
    badStatus.response,
    () => {},
  )
  assert.equal(badStatus.state.status, 400)

  const missing = createMockResponse()
  await statusHandler(
    { user: { id: randomUUID(), role: 'ADMINISTRADOR' }, params: { id: randomUUID() }, body: { ativo: false } } as unknown as Request,
    missing.response,
    () => {},
  )
  assert.equal(missing.state.status, 404)

  const updateHandler = createAdminUserUpdateHandler({
    updateAdminUser: async () => sampleUser,
  })
  const disallowedField = createMockResponse()
  await updateHandler(
    { user: { id: randomUUID(), role: 'ADMINISTRADOR' }, params: { id: randomUUID() }, body: { nome: 'Ana', email: 'hack@b.co' } } as unknown as Request,
    disallowedField.response,
    () => {},
  )
  assert.equal(disallowedField.state.status, 400)
})

test('audit list handler rejects unknown action filters', async () => {
  const handler = createAdminUserAuditListHandler({
    listAudit: async () => ({ events: [], page: 1, limit: 20, total: 0, totalPages: 0 }),
  })

  const invalid = createMockResponse()
  await handler({ query: { acao: 'DESCONHECIDA' } } as unknown as Request, invalid.response, () => {})
  assert.equal(invalid.state.status, 400)
})

test('admin changes report concurrent database conflicts as retryable HTTP 409', async () => {
  for (const code of ['P2034', '40P01']) {
    const handler = createAdminUserStatusUpdateHandler({ changeUserStatus: async () => { throw { code } } })
    const { response, state } = createMockResponse()
    await handler({ user: { id: randomUUID(), role: 'ADMINISTRADOR' }, params: { id: randomUUID() }, body: { ativo: false } } as unknown as Request, response, () => { assert.fail('unexpected internal error') })
    assert.equal(state.status, 409)
    assert.equal((state.body as { codigo: string }).codigo, 'USUARIO_CONCORRENTE')
  }
})
