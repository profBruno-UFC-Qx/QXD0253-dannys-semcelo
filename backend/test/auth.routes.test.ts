import assert from 'node:assert/strict'
import { test } from 'node:test'

process.env.JWT_SECRET ??= 'auth-routes-test-secret-at-least-32-bytes'
process.env.DATABASE_URL ??= 'postgresql://test:test@localhost:5432/test'

const [{ authRouter }, { authenticateToken }, { registrationRateLimiter }, { loginRateLimiter }, accountLimiters] = await Promise.all([
  import('../src/routes/auth.routes.js'),
  import('../src/middleware/authentication.middleware.js'),
  import('../src/middleware/registration-rate-limit.middleware.js'),
  import('../src/middleware/login-rate-limit.middleware.js'),
  import('../src/middleware/account-rate-limit.middleware.js'),
])

test('auth routes apply authentication and request rate limits before handlers', () => {
  const layers = (authRouter as unknown as { stack: Array<{ route?: { path: string; methods: Record<string, boolean>; stack: Array<{ handle: Function }> } }> }).stack
  const route = (method: string, path: string) => {
    const match = layers.find((layer) => layer.route?.path === path && layer.route.methods[method])?.route
    assert.ok(match, `${method} ${path}`)
    return match.stack.map((layer) => layer.handle)
  }
  for (const [method, path] of [['get', '/me'], ['get', '/perfil'], ['put', '/perfil'], ['get', '/conta'], ['patch', '/conta/nome'], ['post', '/conta/email']]) {
    assert.equal(route(method, path)[0], authenticateToken)
  }
  assert.equal(route('post', '/cadastro')[0], registrationRateLimiter)
  assert.equal(route('post', '/login')[0], loginRateLimiter)
  assert.equal(route('post', '/conta/email')[1], accountLimiters.emailChangeRateLimiter)
  assert.equal(route('post', '/email/confirmar')[0], accountLimiters.emailConfirmationRateLimiter)
  assert.equal(route('post', '/senha/recuperar')[0], accountLimiters.passwordResetRequestRateLimiter)
  assert.equal(route('post', '/senha/redefinir')[0], accountLimiters.passwordResetCompletionRateLimiter)
})
