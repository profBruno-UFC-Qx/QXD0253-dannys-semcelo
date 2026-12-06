import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import jwt from 'jsonwebtoken'

const databaseUrl = process.env.TEST_DATABASE_URL

test('all restricted routes enforce authentication and role authorization', { skip: databaseUrl ? false : 'Configure TEST_DATABASE_URL para habilitar integração.' }, async () => {
  assert.ok(databaseUrl)
  assert.match(decodeURIComponent(new URL(databaseUrl).pathname.slice(1)), /(?:^|[-_])test$/i)
  process.env.DATABASE_URL = databaseUrl
  process.env.JWT_SECRET ??= 'rbac-integration-secret-at-least-32-bytes'
  const [{ app }, { prisma }, { createAuthToken }] = await Promise.all([
    import('../src/app.js'), import('../src/database/prisma.js'), import('../src/services/auth.service.js'),
  ])
  const users = {
    DOADOR: randomUUID(), VOLUNTARIO: randomUUID(), ADMINISTRADOR: randomUUID(),
  } as const
  const id = randomUUID()
  const routes: Array<[string, string, keyof typeof users]> = [
    ['GET', '/auth/me', 'DOADOR'], ['GET', '/auth/perfil', 'DOADOR'], ['PUT', '/auth/perfil', 'DOADOR'],
    ['GET', '/auth/conta', 'DOADOR'], ['PATCH', '/auth/conta/nome', 'DOADOR'], ['POST', '/auth/conta/email', 'DOADOR'],
    ['GET', '/api/admin/campanhas', 'DOADOR'], ['GET', `/api/admin/campanhas/${id}`, 'DOADOR'],
    ['GET', '/api/admin/itens', 'DOADOR'], ['POST', '/api/admin/campanhas', 'DOADOR'],
    ['PATCH', `/api/admin/campanhas/${id}`, 'DOADOR'], ['PUT', `/api/admin/campanhas/${id}`, 'DOADOR'],
    ['DELETE', `/api/admin/campanhas/${id}`, 'DOADOR'], ['GET', '/api/admin/categorias', 'DOADOR'],
    ['POST', '/api/admin/categorias', 'DOADOR'], ['POST', '/api/admin/itens', 'DOADOR'],
    ['POST', '/api/itens', 'DOADOR'], ['PUT', `/api/itens/${id}`, 'DOADOR'], ['DELETE', `/api/itens/${id}`, 'DOADOR'],
    ['GET', '/api/itens', 'DOADOR'], ['POST', `/api/itens/${id}/movimentacao`, 'DOADOR'],
    ['GET', '/api/agendamentos/relatorio', 'DOADOR'], ['GET', '/api/agendamentos/campanhas', 'DOADOR'], ['GET', '/api/agendamentos', 'DOADOR'],
    ['POST', '/api/agendamentos', 'VOLUNTARIO'], ['PATCH', `/api/agendamentos/${id}`, 'VOLUNTARIO'],
    ['DELETE', `/api/agendamentos/${id}`, 'VOLUNTARIO'], ['PATCH', `/api/agendamentos/${id}/status`, 'DOADOR'],
    ['GET', '/api/admin/usuarios', 'VOLUNTARIO'], ['GET', '/api/admin/usuarios/auditoria', 'VOLUNTARIO'],
    ['GET', `/api/admin/usuarios/${id}`, 'DOADOR'], ['POST', '/api/admin/usuarios', 'VOLUNTARIO'],
    ['PATCH', `/api/admin/usuarios/${id}`, 'VOLUNTARIO'], ['PATCH', `/api/admin/usuarios/${id}/papel`, 'VOLUNTARIO'],
    ['PATCH', `/api/admin/usuarios/${id}/status`, 'VOLUNTARIO'], ['POST', `/api/admin/usuarios/${id}/revogar-sessoes`, 'VOLUNTARIO'],
    ['POST', `/api/admin/usuarios/${id}/redefinir-senha`, 'DOADOR'],
  ]
  let server: ReturnType<typeof app.listen> | undefined
  try {
    await prisma.usuario.createMany({ data: Object.entries(users).map(([role, userId]) => ({ id: userId, nome: `RBAC ${role}`, email: `rbac-${userId}@example.test`, senhaHash: 'unused', papel: role as keyof typeof users })) })
    server = app.listen(0, '127.0.0.1')
    await new Promise<void>((resolve, reject) => { server!.once('listening', resolve); server!.once('error', reject) })
    const address = server.address()
    assert.ok(address && typeof address !== 'string')
    for (const [method, path, forbiddenRole] of routes) {
      const url = `http://127.0.0.1:${address.port}${path}`
      const unauthenticated = await fetch(url, { method })
      assert.equal(unauthenticated.status, 401, `${method} ${path} sem token`)
      if (path.startsWith('/auth/') || (method === 'GET' && path === '/api/agendamentos')) continue
      const forbidden = await fetch(url, { method, headers: { Authorization: `Bearer ${createAuthToken(users[forbiddenRole], forbiddenRole)}` } })
      assert.equal(forbidden.status, 403, `${method} ${path} com ${forbiddenRole}`)
    }
    const noneToken = `${Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url')}.${Buffer.from(JSON.stringify({ sub: users.DOADOR })).toString('base64url')}.`
    for (const token of [noneToken, jwt.sign({ id: users.DOADOR, papel: 'DOADOR', versaoSessao: 0 }, process.env.JWT_SECRET!, { subject: users.DOADOR, algorithm: 'HS384', expiresIn: '1m' })]) {
      const response = await fetch(`http://127.0.0.1:${address.port}/auth/me`, { headers: { Authorization: `Bearer ${token}` } })
      assert.equal(response.status, 401)
    }
  } finally {
    if (server) await new Promise<void>((resolve, reject) => server!.close((error) => error ? reject(error) : resolve()))
    await prisma.usuario.deleteMany({ where: { id: { in: Object.values(users) } } })
    await prisma.$disconnect()
  }
})
