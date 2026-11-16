import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Request, Response } from 'express'
process.env.JWT_SECRET ??= 'test-secret-at-least-32-bytes-long!!'
process.env.DATABASE_URL ??= 'postgresql://test:test@localhost:5432/test'
const [{ scheduleRouter }, { authenticateToken }] = await Promise.all([import('../src/routes/schedule.routes.js'), import('../src/middleware/authentication.middleware.js')])
type Layer = { route?: { path: string; methods: Record<string, boolean>; stack: Array<{ handle: (request: Request, response: Response, next: () => void) => unknown }> } }
test('POST /agendamentos authenticates and permits only DOADOR', async () => {
  const route = (scheduleRouter as unknown as { stack: Layer[] }).stack.find((l) => l.route?.path === '/agendamentos')?.route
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
