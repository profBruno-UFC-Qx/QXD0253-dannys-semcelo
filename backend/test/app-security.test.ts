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

test('sets security headers and only allows the configured frontend origin', async (context) => {
  const server = app.listen(0, '127.0.0.1')
  let listening = false
  try {
    try {
      await new Promise<void>((resolve, reject) => { server.once('listening', resolve); server.once('error', reject) })
      listening = true
    } catch (error) {
      if (error instanceof Error && 'code' in error && (error.code === 'EPERM' || error.code === 'EACCES')) {
        context.skip('O ambiente impede abrir porta local para o teste HTTP.')
        return
      }
      throw error
    }
    const address = server.address()
    assert.ok(address && typeof address !== 'string')
    const url = `http://127.0.0.1:${address.port}/health/`
    const response = await fetch(url)
    assert.equal(response.headers.get('x-powered-by'), null)
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff')
    assert.equal(response.headers.get('x-frame-options'), 'DENY')
    assert.match(response.headers.get('content-security-policy') ?? '', /frame-ancestors 'none'/)
    const allowed = await fetch(url, { method: 'OPTIONS', headers: { Origin: 'http://localhost:5173' } })
    assert.equal(allowed.status, 204)
    assert.equal(allowed.headers.get('access-control-allow-origin'), 'http://localhost:5173')
    assert.match(allowed.headers.get('x-request-id') ?? '', /^[0-9a-f-]{36}$/i)
    const denied = await fetch(url, { method: 'OPTIONS', headers: { Origin: 'https://untrusted.example' } })
    assert.equal(denied.headers.get('access-control-allow-origin'), null)
  } finally {
    if (listening) await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
  }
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
