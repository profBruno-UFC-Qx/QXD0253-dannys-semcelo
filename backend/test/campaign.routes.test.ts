import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Request, Response } from 'express'

process.env.JWT_SECRET ??= 'test-secret-at-least-32-bytes-long!!'
process.env.DATABASE_URL ??= 'postgresql://test:test@localhost:5432/test'

const [{ campaignRouter }, { authenticateToken }] = await Promise.all([
  import('../src/routes/campaign.routes.js'),
  import('../src/middleware/authentication.middleware.js'),
])

type RouteLayer = {
  route?: {
    path: string
    methods: Record<string, boolean>
    stack: Array<{ handle: (request: Request, response: Response, next: () => void) => unknown }>
  }
}

test('all administrative campaign routes authenticate and require administrator role', async () => {
  const layers = (campaignRouter as unknown as { stack: RouteLayer[] }).stack
  const adminRoutes = layers.filter((layer) => layer.route?.path.startsWith('/admin/campanhas'))
  assert.equal(adminRoutes.length, 5)

  for (const layer of adminRoutes) {
    const handlers = layer.route!.stack
    assert.equal(handlers.length, 3)
    assert.equal(handlers[0].handle, authenticateToken)

    const result: { status?: number; continued: boolean } = { continued: false }
    for (const role of ['DOADOR', 'VOLUNTARIO']) {
      result.status = undefined
      result.continued = false
      const request = { user: { id: `${role.toLowerCase()}-1`, role } }
      const response = {
        status(status: number) {
          result.status = status
          return this
        },
        json() {
          return this
        },
      }
      await handlers[1].handle(
        request as Request,
        response as unknown as Response,
        () => { result.continued = true },
      )
      assert.equal(result.status, 403)
      assert.equal(result.continued, false)
    }
  }
})

test('public campaign routes do not require an authentication middleware', () => {
  const layers = (campaignRouter as unknown as { stack: RouteLayer[] }).stack
  const publicRoutes = layers.filter((layer) => layer.route?.path.startsWith('/campanhas'))
  assert.equal(publicRoutes.length, 2)
  assert.ok(publicRoutes.every((layer) => layer.route?.stack.length === 1))
  const categoryRoute = layers.find((layer) => layer.route?.path === '/categorias')
  assert.equal(categoryRoute?.route?.stack.length, 1)
})
