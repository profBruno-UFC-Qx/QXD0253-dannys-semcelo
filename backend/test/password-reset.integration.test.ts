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

  const [{ app }, { prisma }] = await Promise.all([
    import('../src/app.js'),
    import('../src/database/prisma.js'),
  ])
  const email = `reset-${randomUUID()}@example.test`
  const pendingEmail = `pending-${randomUUID()}@example.test`
  const originalPassword = 'Current-password-123!'
  const newPassword = 'New-password-456!'
  const originalConsoleInfo = console.info
  let server: ReturnType<typeof app.listen> | undefined
  let userId: string | undefined
  let emailOutput = ''

  try {
    console.info = (...values: unknown[]) => { emailOutput += `${values.join(' ')}\n` }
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
    const pendingEmailToken = emailOutput.match(/http:\/\/localhost:5173\/confirmar-email\?token=([a-f\d]{64})/i)?.[1]
    assert.ok(pendingEmailToken)
    emailOutput = ''

    const requestReset = async (requestedEmail: string) => fetch(`${baseUrl}/auth/senha/recuperar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: requestedEmail }),
    })
    const unknownResponse = await requestReset(`missing-${randomUUID()}@example.test`)
    assert.equal(unknownResponse.status, 202)
    const unknownBody = await unknownResponse.json()
    assert.equal(emailOutput, '')

    const knownResponse = await requestReset(email)
    assert.equal(knownResponse.status, 202)
    assert.deepEqual(await knownResponse.json(), unknownBody)
    const tokenMatch = emailOutput.match(/http:\/\/localhost:5173\/redefinir-senha\?token=([a-f\d]{64})/i)
    assert.ok(tokenMatch)

    const firstEmailOutput = emailOutput
    const repeatedResponse = await requestReset(email)
    assert.equal(repeatedResponse.status, 202)
    assert.equal(emailOutput, firstEmailOutput, 'o intervalo por conta deve evitar outro envio')

    const reset = await fetch(`${baseUrl}/auth/senha/redefinir`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: tokenMatch[1], senhaNova: newPassword }),
    })
    assert.equal(reset.status, 204)
    assert.ok(emailOutput.includes('Sua senha foi redefinida'))

    const oldEmailChange = await fetch(`${baseUrl}/auth/email/confirmar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: pendingEmailToken }),
    })
    assert.equal(oldEmailChange.status, 400, 'a redefinição deve cancelar alterações de e-mail pendentes')

    const reused = await fetch(`${baseUrl}/auth/senha/redefinir`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: tokenMatch[1], senhaNova: 'Another-password-456!' }),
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
    console.info = originalConsoleInfo
    if (server) {
      await new Promise<void>((resolve, reject) => {
        server!.close((error) => error ? reject(error) : resolve())
      })
    }
    if (userId) await prisma.usuario.deleteMany({ where: { id: userId } })
    await prisma.$disconnect()
  }
})
