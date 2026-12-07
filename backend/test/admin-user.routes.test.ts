import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Request, Response } from 'express'

process.env.JWT_SECRET ??= 'test-secret-at-least-32-bytes-long!!'
process.env.DATABASE_URL ??= 'postgresql://test:test@localhost:5432/test'

const [{ adminUserRouter }, { authenticateToken }] = await Promise.all([
  import('../src/routes/admin-user.routes.js'),
  import('../src/middleware/authentication.middleware.js'),
])

type RouteLayer = {
  route?: {
    path: string
    methods: Record<string, boolean>
    stack: Array<{ handle: (request: Request, response: Response, next: () => void) => unknown }>
  }
}

test('all administrative user routes enforce authentication and ADMINISTRADOR role in order', async () => {
  const layers = (adminUserRouter as unknown as { stack: RouteLayer[] }).stack
  const routes = layers.filter((layer) => Boolean(layer.route))
  assert.equal(routes.length, 9)

  const auditIndex = routes.findIndex((layer) => layer.route?.path === '/admin/usuarios/auditoria')
  const detailIndex = routes.findIndex((layer) => layer.route?.path === '/admin/usuarios/:id' && layer.route.methods.get)
  assert.ok(auditIndex >= 0 && detailIndex > auditIndex, '/admin/usuarios/auditoria deve vir antes de /admin/usuarios/:id')

  for (const layer of routes) {
    const handlers = layer.route!.stack
    assert.ok(handlers.length >= 3)
    assert.equal(handlers[0]!.handle, authenticateToken)

    for (const role of ['DOADOR', 'VOLUNTARIO']) {
      let status: number | undefined
      let continued = false
      const request = { user: { id: `${role.toLowerCase()}-1`, role } }
      const response = {
        status(code: number) {
          status = code
          return this
        },
        json() {
          return this
        },
      }
      await handlers[1]!.handle(
        request as Request,
        response as unknown as Response,
        () => { continued = true },
      )
      assert.equal(status, 403, `${layer.route!.path} deve bloquear ${role}`)
      assert.equal(continued, false)
    }
  }
})
