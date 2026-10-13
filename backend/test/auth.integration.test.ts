import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import jwt from 'jsonwebtoken'

const testDatabaseUrl = process.env.TEST_DATABASE_URL

test('POST /auth/login returns a valid JWT and limits repeated failed attempts', {
  skip: testDatabaseUrl ? false : 'Configure TEST_DATABASE_URL para habilitar testes HTTP de integração.',
}, async () => {
  assert.ok(testDatabaseUrl)

  const database = new URL(testDatabaseUrl)
  const databaseName = decodeURIComponent(database.pathname.slice(1))
  assert.match(databaseName, /(?:^|[-_])test$/i, 'TEST_DATABASE_URL deve apontar para banco terminado em _test ou -test')

  process.env.DATABASE_URL = testDatabaseUrl
  process.env.JWT_SECRET ??= 'integration-test-secret-at-least-32-bytes'

  const [{ app }, { prisma }] = await Promise.all([
    import('../src/app.js'),
    import('../src/database/prisma.js'),
  ])

  const email = `login-${randomUUID()}@example.test`
  const password = 'integration-password-123'
  const server = app.listen(0, '127.0.0.1')

  try {
    await new Promise<void>((resolve, reject) => {
      server.once('listening', resolve)
      server.once('error', reject)
    })

    const address = server.address()
    assert.ok(address && typeof address !== 'string')
    const baseUrl = `http://127.0.0.1:${address.port}`

    const registration = await fetch(`${baseUrl}/auth/cadastro`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ nome: 'Teste Login', email, senha: password }),
    })
    assert.equal(registration.status, 201)

    const loginResponse = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, senha: password }),
    })
    assert.equal(loginResponse.status, 200)
    assert.ok(loginResponse.headers.get('ratelimit'))

    const loginBody = await loginResponse.json() as {
      token: string
      usuario: { id: string; papel: string }
    }
    const claims = jwt.verify(loginBody.token, process.env.JWT_SECRET!, { algorithms: ['HS256'] })
    assert.notEqual(typeof claims, 'string')
    if (typeof claims === 'string') {
      assert.fail('JWT deveria conter um objeto de claims')
    }
    assert.equal(claims.id, loginBody.usuario.id)
    assert.equal(claims.sub, loginBody.usuario.id)
    assert.equal(claims.papel, 'DOADOR')
    assert.equal(loginBody.usuario.papel, claims.papel)

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const invalidLogin = await fetch(`${baseUrl}/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email, senha: 'wrong-password' }),
      })
      assert.equal(invalidLogin.status, 401, `falha de login ${attempt + 1} deve responder 401`)
    }

    const rateLimitedLogin = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, senha: 'wrong-password' }),
    })
    assert.equal(rateLimitedLogin.status, 429)
  } finally {
    await prisma.usuario.deleteMany({ where: { email } })
    await new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve())
    })
    await prisma.$disconnect()
  }
})
