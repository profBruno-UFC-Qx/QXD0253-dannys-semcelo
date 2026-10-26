import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Request, Response } from 'express'
import {
  createAccountNameUpdateHandler,
  createEmailChangeRequestHandler,
  createEmailConfirmationHandler,
  createPasswordChangeHandler,
} from '../src/controllers/account.controller.js'

function createResponse() {
  const result = {
    statusCode: 200,
    body: undefined as unknown,
    status(code: number) {
      result.statusCode = code
      return result
    },
    json(body: unknown) {
      result.body = body
      return result
    },
    send() {
      return result
    },
  }
  return result
}

test('updates the name using only the authenticated account id', async () => {
  let received: { userId: string; name: string } | undefined
  const handler = createAccountNameUpdateHandler({
    updateName: async (userId, name) => {
      received = { userId, name }
      return { name, email: 'ana@example.com', pendingEmail: null }
    },
  })
  const response = createResponse()

  await handler({
    user: { id: 'user-1', role: 'DOADOR' },
    body: { nome: 'Ana Santos' },
  } as Request, response as unknown as Response, () => {})

  assert.equal(response.statusCode, 200)
  assert.deepEqual(received, { userId: 'user-1', name: 'Ana Santos' })
})

test('requires reauthentication before requesting an email change', async () => {
  let called = false
  const handler = createEmailChangeRequestHandler({
    requestEmailChange: async () => {
      called = true
      return { email: 'ana@example.com', pendingEmail: 'ana.nova@example.com' }
    },
  })
  const response = createResponse()

  await handler({
    user: { id: 'user-1', role: 'DOADOR' },
    body: { novoEmail: 'ana.nova@example.com' },
  } as Request, response as unknown as Response, () => {})

  assert.equal(response.statusCode, 400)
  assert.equal(called, false)
})

test('rejects a weak password before calling the password service', async () => {
  let called = false
  const handler = createPasswordChangeHandler({
    changePassword: async () => { called = true },
  })
  const response = createResponse()

  await handler({
    user: { id: 'user-1', role: 'DOADOR' },
    body: { senhaAtual: 'old-password', senhaNova: 'weak-password' },
  } as Request, response as unknown as Response, () => {})

  assert.equal(response.statusCode, 400)
  assert.equal(called, false)
})

test('confirms an email token without requiring the expired account session', async () => {
  let receivedToken = ''
  const handler = createEmailConfirmationHandler({
    confirmEmailChange: async (token) => {
      receivedToken = token
      return { email: 'ana.nova@example.com' }
    },
  })
  const response = createResponse()

  await handler({ body: { token: 'a'.repeat(64) } } as Request, response as unknown as Response, () => {})

  assert.equal(response.statusCode, 200)
  assert.equal(receivedToken, 'a'.repeat(64))
  assert.deepEqual(response.body, { email: 'ana.nova@example.com' })
})
