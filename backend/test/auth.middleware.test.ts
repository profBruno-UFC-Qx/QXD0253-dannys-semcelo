import assert from 'node:assert/strict'
import { test } from 'node:test'
import jwt from 'jsonwebtoken'
import type { Request, Response } from 'express'

process.env.JWT_SECRET ??= 'test-secret-at-least-32-bytes-long!!'
process.env.DATABASE_URL ??= '******localhost:5432/test'

const [{ createAuthenticationMiddleware }, { authorizeRoles }] = await Promise.all([
  import('../src/middleware/authentication.middleware.js'),
  import('../src/middleware/role.middleware.js'),
])

const secret = 'middleware-test-secret-at-least-32-bytes'

async function runMiddleware(
  handler: ReturnType<typeof createAuthenticationMiddleware> | ReturnType<typeof authorizeRoles>,
  authorization?: string,
  user?: { id: string; role: 'ADMINISTRADOR' | 'VOLUNTARIO' | 'DOADOR' },
) {
  const result: { status?: number; body?: unknown; continued: boolean; user?: unknown } = { continued: false }
  const request = {
    get(name: string) {
      return name.toLowerCase() === 'authorization' ? authorization : undefined
    },
    user,
  }
  const response = {
    status(status: number) {
      result.status = status
      return this
    },
    json(body: unknown) {
      result.body = body
      return this
    },
  }
  const next = () => {
    result.continued = true
    result.user = request.user
  }

  await handler(request as Request, response as Response, next)
  return result
}

test('rejects absent, malformed, invalid, and expired bearer tokens', async () => {
  const middleware = createAuthenticationMiddleware({
    secret,
    findActiveUser: async () => ({ id: 'user-1', role: 'DOADOR', sessionVersion: 0 }),
  })
  const expiredToken = jwt.sign(
    { id: 'user-1', papel: 'DOADOR', versaoSessao: 0 },
    secret,
    { subject: 'user-1', algorithm: 'HS256', expiresIn: -1 },
  )

  for (const header of [undefined, 'Basic abc', 'Bearer malformed', `Bearer ${expiredToken}`]) {
    const result = await runMiddleware(middleware, header)
    assert.equal(result.status, 401)
    assert.equal(result.continued, false)
  }
  const noneToken = `${Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url')}.${Buffer.from(JSON.stringify({ sub: 'user-1' })).toString('base64url')}.`
  const wrongAlgorithm = jwt.sign({ id: 'user-1', papel: 'DOADOR', versaoSessao: 0 }, secret, { subject: 'user-1', algorithm: 'HS384', expiresIn: '1m' })
  for (const token of [noneToken, wrongAlgorithm]) {
    const result = await runMiddleware(middleware, `Bearer ${token}`)
    assert.equal(result.status, 401)
    assert.equal(result.continued, false)
  }
})

test('validates the active account and attaches its current role', async () => {
  const token = jwt.sign(
    { id: 'user-1', papel: 'VOLUNTARIO', versaoSessao: 3 },
    secret,
    { subject: 'user-1', algorithm: 'HS256', expiresIn: '1m' },
  )
  let lookedUpId: string | undefined
  const middleware = createAuthenticationMiddleware({
    secret,
    findActiveUser: async (id) => {
      lookedUpId = id
      return { id, role: 'VOLUNTARIO', sessionVersion: 3 }
    },
  })
  const result = await runMiddleware(middleware, `Bearer ${token}`)

  assert.equal(result.continued, true)
  assert.equal(lookedUpId, 'user-1')
  assert.deepEqual(result.user, { id: 'user-1', role: 'VOLUNTARIO' })
})

test('rejects a token after the account session version changes', async () => {
  const token = jwt.sign(
    { id: 'user-1', papel: 'DOADOR', versaoSessao: 2 },
    secret,
    { subject: 'user-1', algorithm: 'HS256', expiresIn: '1m' },
  )
  const middleware = createAuthenticationMiddleware({
    secret,
    findActiveUser: async (id) => ({ id, role: 'DOADOR', sessionVersion: 3 }),
  })

  const result = await runMiddleware(middleware, `Bearer ${token}`)

  assert.equal(result.status, 401)
  assert.equal(result.continued, false)
})

test('rejects nonexistent or invalid-role accounts after token verification', async () => {
  const token = jwt.sign(
    { id: 'user-1', papel: 'DOADOR', versaoSessao: 0 },
    secret,
    { subject: 'user-1', algorithm: 'HS256', expiresIn: '1m' },
  )
  const forMissingUser = createAuthenticationMiddleware({
    secret,
    findActiveUser: async () => null,
  })
  const forInvalidRole = createAuthenticationMiddleware({
    secret,
    findActiveUser: async (id) => ({ id, role: 'INVALIDO', sessionVersion: 0 }),
  })
  const forStaleRole = createAuthenticationMiddleware({
    secret,
    findActiveUser: async (id) => ({ id, role: 'ADMINISTRADOR', sessionVersion: 0 }),
  })

  assert.equal((await runMiddleware(forMissingUser, `Bearer ${token}`)).status, 401)
  assert.equal((await runMiddleware(forInvalidRole, `Bearer ${token}`)).status, 401)
  assert.equal((await runMiddleware(forStaleRole, `Bearer ${token}`)).status, 401)
})

test('rejects tokens without a valid bounded lifetime', async () => {
  const middleware = createAuthenticationMiddleware({
    secret,
    findActiveUser: async (id) => ({ id, role: 'DOADOR', sessionVersion: 0 }),
  })
  const tokenWithoutExpiration = jwt.sign(
    { id: 'user-1', papel: 'DOADOR', versaoSessao: 0 },
    secret,
    { subject: 'user-1', algorithm: 'HS256' },
  )
  const tokenWithLongLifetime = jwt.sign(
    { id: 'user-1', papel: 'DOADOR', versaoSessao: 0 },
    secret,
    { subject: 'user-1', algorithm: 'HS256', expiresIn: '16m' },
  )
  const tokenWithoutIssuedAt = jwt.sign(
    { id: 'user-1', papel: 'DOADOR', versaoSessao: 0, exp: Math.floor(Date.now() / 1000) + 60 },
    secret,
    { subject: 'user-1', algorithm: 'HS256', noTimestamp: true },
  )

  for (const token of [tokenWithoutExpiration, tokenWithLongLifetime, tokenWithoutIssuedAt]) {
    const result = await runMiddleware(middleware, `Bearer ${token}`)
    assert.equal(result.status, 401)
    assert.equal(result.continued, false)
  }
})

test('allows only the configured roles', async () => {
  const admin = await runMiddleware(authorizeRoles('ADMINISTRADOR'), undefined, {
    id: 'user-admin',
    role: 'ADMINISTRADOR',
  })
  const donor = await runMiddleware(authorizeRoles('ADMINISTRADOR'), undefined, {
    id: 'user-donor',
    role: 'DOADOR',
  })
  const anonymous = await runMiddleware(authorizeRoles('ADMINISTRADOR'))

  assert.equal(admin.continued, true)
  assert.equal(donor.status, 403)
  assert.equal(donor.continued, false)
  assert.equal(anonymous.status, 401)
})
