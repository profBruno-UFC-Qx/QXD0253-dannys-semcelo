import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Request, Response } from 'express'
import {
  createProfileGetHandler,
  createProfileUpdateHandler,
} from '../src/controllers/profile.controller.js'
import type { Profile } from '../src/types/profile.js'

const profile: Profile = {
  phone: null,
  notificationsActive: true,
  preferences: ['SAUDE'],
  address: null,
}

function createResponse() {
  const response = {
    statusCode: 200,
    body: undefined as unknown,
    status(code: number) {
      response.statusCode = code
      return response
    },
    json(body: unknown) {
      response.body = body
      return response
    },
  }
  return response
}

test('GET profile uses the authenticated user identity and returns public profile fields', async () => {
  let requestedUserId = ''
  const handler = createProfileGetHandler({
    get: async (userId) => {
      requestedUserId = userId
      return profile
    },
    update: async () => profile,
  })
  const response = createResponse()

  await handler({ user: { id: 'user-42', role: 'DOADOR' } } as Request, response as unknown as Response, () => {})

  assert.equal(response.statusCode, 200)
  assert.equal(requestedUserId, 'user-42')
  assert.deepEqual(response.body, {
    perfil: {
      telefone: null,
      notificacoesAtivas: true,
      preferenciasNotificacao: ['SAUDE'],
      endereco: null,
    },
  })
})

test('PUT profile rejects unsupported fields before calling the update operation', async () => {
  let wasUpdated = false
  const handler = createProfileUpdateHandler({
    get: async () => profile,
    update: async () => {
      wasUpdated = true
      return profile
    },
  })
  const response = createResponse()

  await handler({
    user: { id: 'user-42', role: 'DOADOR' },
    body: { telefone: null, notificacoesAtivas: true, preferenciasNotificacao: [], endereco: null, email: 'other@example.com' },
  } as Request, response as unknown as Response, () => {})

  assert.equal(response.statusCode, 400)
  assert.equal(wasUpdated, false)
})

test('profile handlers reject requests without an authenticated user', async () => {
  const handler = createProfileGetHandler({ get: async () => profile, update: async () => profile })
  const response = createResponse()

  await handler({} as Request, response as unknown as Response, () => {})

  assert.equal(response.statusCode, 401)
})
