import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'

const testDatabaseUrl = process.env.TEST_DATABASE_URL

test('password recovery has a generic request response and revokes previous sessions', {
  skip: testDatabaseUrl ? false : 'Configure TEST_DATABASE_URL para habilitar testes HTTP de integração.',
}, async () => {
  assert.ok(testDatabaseUrl)
  const databaseName = decodeURIComponent(new URL(testDatabaseUrl).pathname.slice(1))
  assert.match(databaseName, /(?:^|[-_])test$/i)

  process.env.DATABASE_URL = testDatabaseUrl
  process.env.JWT_SECRET ??= 'password-reset-integration-secret-at-least-32-bytes'
  process.env.FRONTEND_URL = 'http://localhost:5173'
  process.env.NODE_ENV = 'test'

  const [{ app }, { prisma }, { decryptMessage }] = await Promise.all([
    import('../src/app.js'),
    import('../src/database/prisma.js'),
    import('../src/services/email-outbox.service.js'),
  ])
  const email = `reset-${randomUUID()}@example.test`
  const pendingEmail = `pending-${randomUUID()}@example.test`
  const originalPassword = 'Current-password-123!'
  const newPassword = 'New-password-456!'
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

    const registration = await fetch(`${baseUrl}/auth/cadastro`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nome: 'Conta para recuperação', email, senha: originalPassword }),
    })
    assert.equal(registration.status, 201)
    userId = (await registration.json() as { usuario: { id: string } }).usuario.id

    const login = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, senha: originalPassword }),
    })
    assert.equal(login.status, 200)
    const originalToken = (await login.json() as { token: string }).token

    const emailChangeRequest = await fetch(`${baseUrl}/auth/conta/email`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${originalToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ novoEmail: pendingEmail, senhaAtual: originalPassword }),
    })
    assert.equal(emailChangeRequest.status, 202)
    const pendingMessage = (await prisma.emailOutbox.findMany({ where: { kind: 'VERIFY_EMAIL' } }))
      .flatMap((entry) => { try { return [decryptMessage(entry.payload)] } catch { return [] } })
      .find((message) => message.kind === 'VERIFY_EMAIL' && message.email === pendingEmail)
    assert.ok(pendingMessage && pendingMessage.kind === 'VERIFY_EMAIL')
    const pendingEmailToken = new URL(pendingMessage.url).searchParams.get('token')
    assert.ok(pendingEmailToken)

    const requestReset = async (requestedEmail: string) => fetch(`${baseUrl}/auth/senha/recuperar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: requestedEmail }),
    })
    const unknownResponse = await requestReset(`missing-${randomUUID()}@example.test`)
    assert.equal(unknownResponse.status, 202)
    const unknownBody = await unknownResponse.json()
    assert.equal((await prisma.emailOutbox.findMany({ where: { kind: 'RESET_PASSWORD' } }))
      .flatMap((entry) => { try { return [decryptMessage(entry.payload)] } catch { return [] } })
      .filter((message) => message.kind === 'RESET_PASSWORD' && message.email === email).length, 0)

    const knownResponse = await requestReset(email)
    assert.equal(knownResponse.status, 202)
    assert.deepEqual(await knownResponse.json(), unknownBody)
    const resetMessages = (await prisma.emailOutbox.findMany({ where: { kind: 'RESET_PASSWORD' } }))
      .flatMap((entry) => { try { return [decryptMessage(entry.payload)] } catch { return [] } })
      .filter((message) => message.kind === 'RESET_PASSWORD' && message.email === email)
    const resetMessage = resetMessages
      .find((message) => message.kind === 'RESET_PASSWORD' && message.email === email)
    assert.ok(resetMessage && resetMessage.kind === 'RESET_PASSWORD')
    const resetToken = new URL(resetMessage.url).searchParams.get('token')
    assert.ok(resetToken)
    const repeatedResponse = await requestReset(email)
    assert.equal(repeatedResponse.status, 202)
    assert.equal((await prisma.emailOutbox.findMany({ where: { kind: 'RESET_PASSWORD' } }))
      .flatMap((entry) => { try { return [decryptMessage(entry.payload)] } catch { return [] } })
      .filter((message) => message.kind === 'RESET_PASSWORD' && message.email === email).length, resetMessages.length,
      'o intervalo por conta deve evitar outro envio')

    const reset = await fetch(`${baseUrl}/auth/senha/redefinir`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: resetToken, senhaNova: newPassword }),
    })
    assert.equal(reset.status, 204)
    assert.ok(await prisma.emailOutbox.count({ where: { kind: 'PASSWORD_CHANGED' } }) > 0)
    assert.equal(await prisma.emailOutbox.count({ where: { accountId: userId, kind: { in: ['VERIFY_EMAIL', 'RESET_PASSWORD'] }, sentAt: null } }), 0)

    const oldEmailChange = await fetch(`${baseUrl}/auth/email/confirmar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: pendingEmailToken }),
    })
    assert.equal(oldEmailChange.status, 400, 'a redefinição deve cancelar alterações de e-mail pendentes')

    const reused = await fetch(`${baseUrl}/auth/senha/redefinir`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: resetToken, senhaNova: 'Another-password-456!' }),
    })
    assert.equal(reused.status, 400)

    const staleSession = await fetch(`${baseUrl}/auth/conta`, {
      headers: { Authorization: `Bearer ${originalToken}` },
    })
    assert.equal(staleSession.status, 401)

    const oldLogin = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, senha: originalPassword }),
    })
    assert.equal(oldLogin.status, 401)

    const newLogin = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, senha: newPassword }),
    })
    assert.equal(newLogin.status, 200)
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
