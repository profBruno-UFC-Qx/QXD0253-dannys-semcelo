import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Request, Response } from 'express'

process.env.JWT_SECRET ??= 'test-secret-at-least-32-bytes-long!!'
process.env.DATABASE_URL ??= 'postgresql://test:test@localhost:5432/test'

const [{ catalogRouter }, { authenticateToken }] = await Promise.all([
  import('../src/routes/catalog.routes.js'),
  import('../src/middleware/authentication.middleware.js'),
])

type RouteLayer = {
  route?: {
    path: string
    methods: Record<string, boolean>
    stack: Array<{ handle: (request: Request, response: Response, next: () => void) => unknown }>
  }
}

test('catalog management routes require authenticated administrators', async () => {
  const layers = (catalogRouter as unknown as { stack: RouteLayer[] }).stack
  assert.equal(layers.length, 6)
  for (const layer of layers) {
    assert.ok(['/admin/categorias', '/admin/itens', '/itens', '/itens/:id'].includes(layer.route?.path ?? ''))
    const handlers = layer.route?.stack ?? []
    assert.equal(handlers.length, 3)
    assert.equal(handlers[0].handle, authenticateToken)
    for (const role of ['DOADOR', 'VOLUNTARIO']) {
      let status: number | undefined
      let continued = false
      const response = {
        status(code: number) { status = code; return this },
        json() { return this },
      }
      await handlers[1].handle(
        { user: { id: `${role.toLowerCase()}-1`, role } } as Request,
        response as unknown as Response,
        () => { continued = true },
      )
      assert.equal(status, 403)
      assert.equal(continued, false)
    }
  }
})
