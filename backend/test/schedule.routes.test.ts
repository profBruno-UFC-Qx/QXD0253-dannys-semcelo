import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Request, Response } from 'express'
process.env.JWT_SECRET ??= 'test-secret-at-least-32-bytes-long!!'
process.env.DATABASE_URL ??= 'postgresql://test:test@localhost:5432/test'
const [{ scheduleRouter }, { authenticateToken }] = await Promise.all([import('../src/routes/schedule.routes.js'), import('../src/middleware/authentication.middleware.js')])
type Layer = { route?: { path: string; methods: Record<string, boolean>; stack: Array<{ handle: (request: Request, response: Response, next: () => void) => unknown }> } }
test('POST /agendamentos authenticates and permits only DOADOR', async () => {
  const route = (scheduleRouter as unknown as { stack: Layer[] }).stack.find((layer) => layer.route?.path === '/agendamentos' && layer.route.methods.post)?.route
  assert.ok(route)
  assert.equal(route.methods.post, true)
  assert.equal(route.stack.length, 3)
  assert.equal(route.stack[0].handle, authenticateToken)
  for (const role of ['ADMINISTRADOR', 'VOLUNTARIO']) {
    const outcome: { status?: number; next: boolean } = { next: false }
    const response = { status(value: number) { outcome.status = value; return this }, json() { return this } }
    await route.stack[1].handle({ user: { id: 'id', role } } as unknown as Request, response as unknown as Response, () => { outcome.next = true })
    assert.equal(outcome.status, 403)
    assert.equal(outcome.next, false)
  }
  const donorOutcome: { status?: number; next: boolean } = { next: false }
  const donorResponse = { status(value: number) { donorOutcome.status = value; return this }, json() { return this } }
  await route.stack[1].handle(
    { user: { id: 'donor-id', role: 'DOADOR' } } as unknown as Request,
    donorResponse as unknown as Response,
    () => { donorOutcome.next = true },
  )
  assert.equal(donorOutcome.status, undefined)
  assert.equal(donorOutcome.next, true)
})

test('status update aliases authenticate and authorize administrators and volunteers', async () => {
  const layers = (scheduleRouter as unknown as { stack: Layer[] }).stack
  const expected = [
    { path: '/agendamentos/:id/status', method: 'patch' },
    { path: '/agendamentos/:id/status', method: 'put' },
    { path: '/agendamentos/:id', method: 'patch' },
  ]
  for (const { path, method } of expected) {
    const route = layers.find((layer) => layer.route?.path === path && layer.route.methods[method])?.route
    assert.ok(route)
    assert.equal(route.stack.length, 3)
    assert.equal(route.stack[0].handle, authenticateToken)
    for (const role of ['DOADOR', 'ADMINISTRADOR', 'VOLUNTARIO']) {
      const result: { status?: number; continued: boolean } = { continued: false }
      const response = { status(value: number) { result.status = value; return this }, json() { return this } }
      await route.stack[1].handle(
        { user: { id: 'user-id', role } } as unknown as Request,
        response as unknown as Response,
        () => { result.continued = true },
      )
      assert.equal(result.status, role === 'DOADOR' ? 403 : undefined)
      assert.equal(result.continued, role !== 'DOADOR')
    }
  }
})

test('GET listing routes authenticate and apply the required role policies', async () => {
  const layers = (scheduleRouter as unknown as { stack: Layer[] }).stack
  const routes = [
    { path: '/agendamentos', allowed: ['DOADOR', 'ADMINISTRADOR', 'VOLUNTARIO'] },
    { path: '/admin/agendamentos', allowed: ['ADMINISTRADOR', 'VOLUNTARIO'] },
    { path: '/agendamentos/campanhas', allowed: ['ADMINISTRADOR', 'VOLUNTARIO'] },
  ]
  for (const { path, allowed } of routes) {
    const route = layers.find((layer) => layer.route?.path === path && layer.route.methods.get)?.route
    assert.ok(route)
    assert.equal(route.stack.length, 3)
    assert.equal(route.stack[0].handle, authenticateToken)
    for (const role of ['DOADOR', 'ADMINISTRADOR', 'VOLUNTARIO']) {
      const outcome: { status?: number; continued: boolean } = { continued: false }
      const response = { status(value: number) { outcome.status = value; return this }, json() { return this } }
      await route.stack[1].handle(
        { user: { id: 'user-id', role } } as unknown as Request,
        response as unknown as Response,
        () => { outcome.continued = true },
      )
      assert.equal(outcome.continued, allowed.includes(role))
      assert.equal(outcome.status, allowed.includes(role) ? undefined : 403)
    }
  }
})

test('donor update and cancel routes authenticate and restrict access to donors', async () => {
  const layers = (scheduleRouter as unknown as { stack: Layer[] }).stack
  for (const { path, method } of [
    { path: '/agendamentos/:id', method: 'put' },
    { path: '/agendamentos/:id', method: 'delete' },
  ]) {
    const route = layers.find((layer) => layer.route?.path === path && layer.route.methods[method])?.route
    assert.ok(route)
    assert.equal(route.stack.length, 3)
    assert.equal(route.stack[0].handle, authenticateToken)
    for (const role of ['ADMINISTRADOR', 'VOLUNTARIO', 'DOADOR']) {
      const outcome: { status?: number; continued: boolean } = { continued: false }
      const response = { status(value: number) { outcome.status = value; return this }, json() { return this } }
      await route.stack[1].handle(
        { user: { id: 'user-id', role } } as unknown as Request,
        response as unknown as Response,
        () => { outcome.continued = true },
      )
      assert.equal(outcome.status, role === 'DOADOR' ? undefined : 403)
      assert.equal(outcome.continued, role === 'DOADOR')
    }
  }
})
