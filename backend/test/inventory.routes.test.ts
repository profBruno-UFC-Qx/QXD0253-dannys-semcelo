import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Request, Response } from 'express'

process.env.JWT_SECRET ??= 'test-secret-at-least-32-bytes-long!!'
process.env.DATABASE_URL ??= 'postgresql://test:test@localhost:5432/test'

const [{ inventoryRouter }, { authenticateToken }] = await Promise.all([
  import('../src/routes/inventory.routes.js'), import('../src/middleware/authentication.middleware.js'),
])

test('inventory listing requires authentication and permits administrators and volunteers', async () => {
  const layers = (inventoryRouter as unknown as { stack: Array<{ route?: { path: string; methods: Record<string, boolean>; stack: Array<{ handle: Function }> } }> }).stack
  const route = layers.find((layer) => layer.route?.path === '/itens' && layer.route.methods.get)?.route
  assert.ok(route)
  assert.equal(route.stack[0].handle, authenticateToken)
  for (const role of ['ADMINISTRADOR', 'VOLUNTARIO', 'DOADOR']) {
    let status: number | undefined
    let continued = false
    const response = { status(code: number) { status = code; return this }, json() { return this } }
    await route.stack[1].handle({ user: { id: 'user-id', role } } as Request, response as unknown as Response, () => { continued = true })
    assert.equal(continued, role !== 'DOADOR')
    assert.equal(status, role === 'DOADOR' ? 403 : undefined)
  }
})

test('inventory movement uses the same authentication and role policy', async () => {
  const layers = (inventoryRouter as unknown as { stack: Array<{ route?: { path: string; methods: Record<string, boolean>; stack: Array<{ handle: Function }> } }> }).stack
  const route = layers.find((layer) => layer.route?.path === '/itens/:id/movimentacao' && layer.route.methods.post)?.route
  assert.ok(route)
  assert.equal(route.stack[0].handle, authenticateToken)
  for (const role of ['ADMINISTRADOR', 'VOLUNTARIO', 'DOADOR']) {
    let status: number | undefined
    let continued = false
    const response = { status(code: number) { status = code; return this }, json() { return this } }
    await route.stack[1].handle({ user: { id: 'user-id', role } } as Request, response as unknown as Response, () => { continued = true })
    assert.equal(continued, role !== 'DOADOR')
    assert.equal(status, role === 'DOADOR' ? 403 : undefined)
  }
})
