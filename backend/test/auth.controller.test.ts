import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Request, Response } from 'express'
process.env.JWT_SECRET ??= 'test-secret-at-least-32-bytes-long!!'

process.env.DATABASE_URL ??= 'postgresql://test:test@localhost:5432/test'

const [{ createDonorRegistrationHandler, createLoginHandler }, { EmailAlreadyRegisteredError, InvalidCredentialsError }] = await Promise.all([
  import('../src/controllers/auth.controller.js'),
  import('../src/services/auth.service.js'),
])

async function callHandler(handler: ReturnType<typeof createDonorRegistrationHandler>, body: unknown) {
  const result: { status?: number; body?: unknown } = {}
  const response = {
    status(status: number) {
      result.status = status
      return this
    },
    json(value: unknown) {
      result.body = value
      return this
    },
  }

  await handler({ body } as Request, response as unknown as Response, () => undefined)
  return result
}

test('returns HTTP 400 and skips the service for invalid input', async () => {
  let serviceCalled = false
  const handler = createDonorRegistrationHandler(async () => {
    serviceCalled = true
    throw new Error('não deveria chamar')
  })

  const response = await callHandler(handler, { nome: '', email: 'ruim', senha: '123' })
  assert.equal(response.status, 400)
  assert.equal(serviceCalled, false)
})

test('validates the registration password length in UTF-8 bytes', async () => {
  let serviceCalled = false
  const handler = createDonorRegistrationHandler(async (data) => {
    serviceCalled = true
    return {
      id: 'user-1',
      name: data.name,
      email: data.email,
      role: 'DOADOR',
      createdAt: new Date('2026-01-01T12:00:00Z'),
    }
  })

  const tooShort = await callHandler(handler, {
    nome: 'Ana Silva',
    email: 'ana@example.com',
    senha: 'é'.repeat(3),
  })
  assert.equal(tooShort.status, 400)
  assert.equal(serviceCalled, false)

  const minimumValid = await callHandler(handler, {
    nome: 'Ana Silva',
    email: 'ana@example.com',
    senha: `${'é'.repeat(4)}A1!`,
  })
  assert.equal(minimumValid.status, 201)
  assert.equal(serviceCalled, true)
})

test('rejects weak registration passwords before calling the registration service', async () => {
  let serviceCalled = false
  const handler = createDonorRegistrationHandler(async () => {
    serviceCalled = true
    throw new Error('não deveria chamar')
  })

  const response = await callHandler(handler, {
    nome: 'Ana Silva',
    email: 'ana@example.com',
    senha: 'senha-forte-123',
  })

  assert.equal(response.status, 400)
  assert.deepEqual(response.body, {
    erro: 'Use 8 a 72 bytes, incluindo maiúscula, minúscula, número e caractere especial.',
  })
  assert.equal(serviceCalled, false)
})

test('returns HTTP 201 with public user data and a normalized email', async () => {
  let receivedData: unknown
  const handler = createDonorRegistrationHandler(async (data) => {
    receivedData = data
    return {
      id: 'user-1',
      name: data.name,
      email: data.email,
      role: 'DOADOR',
      createdAt: new Date('2026-01-01T12:00:00Z'),
    }
  })

  const response = await callHandler(handler, {
    nome: ' Ana Silva ',
    email: ' ANA@EXAMPLE.COM ',
    senha: 'Senha-forte-123!',
  })
  assert.equal(response.status, 201)
  assert.deepEqual(receivedData, {
    name: 'Ana Silva',
    email: 'ana@example.com',
    password: 'Senha-forte-123!',
  })
  assert.equal(JSON.stringify(response.body).includes('senhaHash'), false)
})

test('returns HTTP 409 with a clear message for an existing email', async () => {
  const handler = createDonorRegistrationHandler(async () => {
    throw new EmailAlreadyRegisteredError()
  })

  const response = await callHandler(handler, {
    nome: 'Ana Silva',
    email: 'ana@example.com',
    senha: 'Senha-forte-123!',
  })
  assert.equal(response.status, 409)
  assert.deepEqual(response.body, { erro: 'Este e-mail já está cadastrado.' })
})

test('returns a generic error for unexpected failures', async () => {
  const handler = createDonorRegistrationHandler(async () => {
    throw new Error('detalhes internos')
  })

  const response = await callHandler(handler, {
    nome: 'Ana Silva',
    email: 'ana@example.com',
    senha: 'Senha-forte-123!',
  })
  assert.equal(response.status, 500)
  assert.deepEqual(response.body, { erro: 'Não foi possível concluir o cadastro.' })
})

test('returns a token and public identity after successful login', async () => {
  const handler = createLoginHandler(async (email) => ({
    token: 'signed-token',
    user: { id: 'user-1', name: 'Ana Silva', email, role: 'DOADOR' },
  }))

  const response = await callHandler(handler, {
    email: 'ana@example.com',
    senha: 'correct-password',
  })
  assert.equal(response.status, 200)
  assert.deepEqual(response.body, {
    token: 'signed-token',
    usuario: {
      id: 'user-1',
      nome: 'Ana Silva',
      email: 'ana@example.com',
      papel: 'DOADOR',
    },
  })
})

test('returns HTTP 401 for invalid login credentials', async () => {
  const handler = createLoginHandler(async () => {
    throw new InvalidCredentialsError()
  })

  const response = await callHandler(handler, { email: 'ana@example.com', senha: 'wrong' })
  assert.equal(response.status, 401)
})
