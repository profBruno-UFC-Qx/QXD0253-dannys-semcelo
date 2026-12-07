import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'

const testDatabaseUrl = process.env.TEST_DATABASE_URL

test('account changes verify email and revoke previous sessions', {
  skip: testDatabaseUrl ? false : 'Configure TEST_DATABASE_URL para habilitar testes HTTP de integração.',
}, async () => {
  assert.ok(testDatabaseUrl)
  const databaseName = decodeURIComponent(new URL(testDatabaseUrl).pathname.slice(1))
  assert.match(databaseName, /(?:^|[-_])test$/i, 'TEST_DATABASE_URL deve apontar para banco terminado em _test ou -test')

  process.env.DATABASE_URL = testDatabaseUrl
  process.env.JWT_SECRET ??= 'account-integration-secret-at-least-32-bytes'
  process.env.FRONTEND_URL = 'http://localhost:5173'
  process.env.NODE_ENV = 'test'

  const [{ app }, { prisma }, { decryptMessage }] = await Promise.all([
    import('../src/app.js'),
    import('../src/database/prisma.js'),
    import('../src/services/email-outbox.service.js'),
  ])
  const email = `account-${randomUUID()}@example.test`
  const newEmail = `account-new-${randomUUID()}@example.test`
  const password = 'Current-password-123!'
  let server: ReturnType<typeof app.listen> | undefined
  let userId: string | undefined

  try {
    server = app.listen(0, '127.0.0.1')
    await new Promise<void>((resolve, reject) => {
      server!.once('listening', resolve)
      server!.once('error', reject)
    })
    const address = server.address()
    assert.ok(address && typeof address !== 'string')
    const baseUrl = `http://127.0.0.1:${address.port}`

    const signup = await fetch(`${baseUrl}/auth/cadastro`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nome: 'Conta de teste', email, senha: password }),
    })
    assert.equal(signup.status, 201)
    const signupBody = await signup.json() as { usuario: { id: string } }
    userId = signupBody.usuario.id

    const login = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, senha: password }),
    })
    assert.equal(login.status, 200)
    const loginBody = await login.json() as { token: string }
    const originalToken = loginBody.token

    const account = await fetch(`${baseUrl}/auth/conta`, {
      headers: { Authorization: `Bearer ${originalToken}` },
    })
    assert.equal(account.status, 200)
    assert.deepEqual((await account.json() as { conta: { nome: string; email: string; emailPendente: string | null } }).conta, {
      nome: 'Conta de teste',
      email,
      emailPendente: null,
    })

    const nameUpdate = await fetch(`${baseUrl}/auth/conta/nome`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${originalToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ nome: 'Conta de teste atualizada' }),
    })
    assert.equal(nameUpdate.status, 200)
    assert.equal((await nameUpdate.json() as { conta: { nome: string } }).conta.nome, 'Conta de teste atualizada')

    const emailRequest = await fetch(`${baseUrl}/auth/conta/email`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${originalToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ novoEmail: newEmail, senhaAtual: password }),
    })
    assert.equal(emailRequest.status, 202)
    const queued = (await prisma.emailOutbox.findMany({ where: { kind: 'VERIFY_EMAIL' } }))
      .flatMap((entry) => { try { return [decryptMessage(entry.payload)] } catch { return [] } })
      .find((message) => message.kind === 'VERIFY_EMAIL' && message.email === newEmail)
    assert.ok(queued && queued.kind === 'VERIFY_EMAIL')
    const verificationToken = new URL(queued.url).searchParams.get('token')
    assert.ok(verificationToken)

    const confirmation = await fetch(`${baseUrl}/auth/email/confirmar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: verificationToken }),
    })
    assert.equal(confirmation.status, 200)
    assert.deepEqual(await confirmation.json(), { email: newEmail })

    const staleSession = await fetch(`${baseUrl}/auth/conta`, {
      headers: { Authorization: `Bearer ${originalToken}` },
    })
    assert.equal(staleSession.status, 401)

    const newEmailLogin = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: newEmail, senha: password }),
    })
    assert.equal(newEmailLogin.status, 200)

    const oldPasswordChange = await fetch(`${baseUrl}/auth/conta/senha`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ senhaAtual: password, senhaNova: 'Another-password-456!' }),
    })
    assert.equal(oldPasswordChange.status, 404)
  } finally {
    if (server) {
      await new Promise<void>((resolve, reject) => {
        server!.close((error) => error ? reject(error) : resolve())
      })
    }
    if (userId) {
      await prisma.emailOutbox.deleteMany({ where: { accountId: userId } })
      await prisma.usuario.deleteMany({ where: { id: userId } })
    }
    await prisma.$disconnect()
  }
})
