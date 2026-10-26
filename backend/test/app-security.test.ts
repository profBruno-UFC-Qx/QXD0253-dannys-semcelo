import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Request, Response } from 'express'

process.env.JWT_SECRET ??= 'test-secret-at-least-32-bytes-long!!'
process.env.DATABASE_URL ??= 'postgresql://test:test@localhost:5432/test'

const [{ app, errorHandler }, { jsonBodyLimit }] = await Promise.all([
  import('../src/app.js'),
  import('../src/config/security.js'),
])

test('trusts exactly the configured single reverse proxy hop', () => {
  assert.equal(app.get('trust proxy'), 1)
})

test('limits JSON request size and maps parser errors to safe JSON', () => {
  assert.equal(jsonBodyLimit, '16kb')

  for (const status of [400, 413]) {
    const result: { status?: number; body?: unknown } = {}
    const response = {
      status(value: number) {
        result.status = value
        return this
      },
      json(value: unknown) {
        result.body = value
        return this
      },
    }

    errorHandler(
      { status },
      {} as Request,
      response as unknown as Response,
      () => undefined,
    )
    assert.equal(result.status, status)
    assert.deepEqual(result.body, { erro: 'Requisição inválida.' })
  }
})

test('hides internal error details from clients', () => {
  const result: { status?: number; body?: unknown } = {}
  const response = {
    status(value: number) {
      result.status = value
      return this
    },
    json(value: unknown) {
      result.body = value
      return this
    },
  }

  errorHandler(
    new Error('database password leaked'),
    {} as Request,
    response as unknown as Response,
    () => undefined,
  )
  assert.equal(result.status, 500)
  assert.deepEqual(result.body, { erro: 'Erro interno do servidor.' })
})
