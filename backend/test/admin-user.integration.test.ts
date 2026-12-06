import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import bcrypt from 'bcryptjs'

const databaseUrl = process.env.TEST_DATABASE_URL

test(
  'admin user management enforces RBAC, last-admin protection, session revocation, invite outbox and audit trail',
  { skip: databaseUrl ? false : 'Configure TEST_DATABASE_URL para habilitar integração.' },
  async () => {
    assert.ok(databaseUrl)
    assert.match(decodeURIComponent(new URL(databaseUrl).pathname.slice(1)), /(?:^|[-_])test$/i)
    process.env.DATABASE_URL = databaseUrl
    process.env.JWT_SECRET ??= 'admin-user-integration-secret-at-least-32-bytes'

    const [{ app }, { prisma }, { createAuthToken }] = await Promise.all([
      import('../src/app.js'),
      import('../src/database/prisma.js'),
      import('../src/services/auth.service.js'),
    ])

    const adminPassword = 'AdminPassword@2026!'
    const adminPasswordHash = await bcrypt.hash(adminPassword, 10)
    const adminId = randomUUID()
    const donorId = randomUUID()
    const createdUserIds = [adminId, donorId]
    let server: ReturnType<typeof app.listen> | undefined

    try {
      await prisma.usuario.createMany({
        data: [
          { id: adminId, nome: 'Admin Principal', email: `admin-${adminId}@example.test`, senhaHash: adminPasswordHash, papel: 'ADMINISTRADOR' },
          { id: donorId, nome: 'Doador Teste', email: `donor-${donorId}@example.test`, senhaHash: adminPasswordHash, papel: 'DOADOR', telefone: '88999991111' },
        ],
      })

      server = app.listen(0, '127.0.0.1')
      await new Promise<void>((resolve, reject) => {
        server!.once('listening', resolve)
        server!.once('error', reject)
      })
      const address = server.address()
      assert.ok(address && typeof address !== 'string')
      const baseUrl = `http://127.0.0.1:${address.port}`
      const adminToken = createAuthToken(adminId, 'ADMINISTRADOR', 0)
      const donorToken = createAuthToken(donorId, 'DOADOR', 0)

      // 1. List users with KPI summary
      const listResponse = await fetch(`${baseUrl}/api/admin/usuarios?busca=${encodeURIComponent(donorId)}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      })
      assert.equal(listResponse.status, 200)
      const listBody = await listResponse.json() as { usuarios: Array<{ id: string }>; resumo: { total: number; porPapel: { ADMINISTRADOR: number } } }
      assert.equal(listBody.usuarios.length, 1)
      assert.equal(listBody.usuarios[0]?.id, donorId)
      assert.ok(listBody.resumo.porPapel.ADMINISTRADOR >= 1)

      // 2. Invite new volunteer creates pending reset token, email outbox and audit event
      const inviteEmail = `convidado-${randomUUID()}@example.test`
      const inviteResponse = await fetch(`${baseUrl}/api/admin/usuarios`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nome: 'Voluntário Convidado',
          email: inviteEmail,
          telefone: '(88) 98888-7766',
          papel: 'VOLUNTARIO',
          motivo: 'Reforço de coletas',
        }),
      })
      assert.equal(inviteResponse.status, 201)
      const inviteBody = await inviteResponse.json() as { usuario: { id: string; papel: string; redefinicaoSenhaPendente: boolean } }
      const invitedId = inviteBody.usuario.id
      createdUserIds.push(invitedId)
      assert.equal(inviteBody.usuario.papel, 'VOLUNTARIO')
      assert.equal(inviteBody.usuario.redefinicaoSenhaPendente, true)

      const outboxEntry = await prisma.emailOutbox.findFirst({ where: { accountId: invitedId, kind: 'USER_INVITE' } })
      assert.ok(outboxEntry, 'Convite deve enfileirar e-mail USER_INVITE na EmailOutbox')

      // 3. Promoting donor to ADMINISTRADOR requires admin reauthentication
      const badPasswordRole = await fetch(`${baseUrl}/api/admin/usuarios/${donorId}/papel`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ papel: 'ADMINISTRADOR', senhaAtual: 'SenhaErrada@1' }),
      })
      assert.equal(badPasswordRole.status, 422)

      // 4. Promote donor to VOLUNTARIO immediately invalidates donor's old JWT
      const promoteResponse = await fetch(`${baseUrl}/api/admin/usuarios/${donorId}/papel`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ papel: 'VOLUNTARIO', motivo: 'Passou a atuar nas coletas' }),
      })
      assert.equal(promoteResponse.status, 200)

      const staleTokenMe = await fetch(`${baseUrl}/auth/me`, {
        headers: { Authorization: `Bearer ${donorToken}` },
      })
      assert.equal(staleTokenMe.status, 401, 'Token antigo do usuário deve ser revogado imediatamente após troca de papel')

      // 5. Revoke sessions increments session version
      const freshVolunteerToken = createAuthToken(donorId, 'VOLUNTARIO', 1)
      const validBeforeRevoke = await fetch(`${baseUrl}/auth/me`, {
        headers: { Authorization: `Bearer ${freshVolunteerToken}` },
      })
      assert.equal(validBeforeRevoke.status, 200)

      const revokeResponse = await fetch(`${baseUrl}/api/admin/usuarios/${donorId}/revogar-sessoes`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ motivo: 'Troca de aparelho' }),
      })
      assert.equal(revokeResponse.status, 200)

      const invalidAfterRevoke = await fetch(`${baseUrl}/auth/me`, {
        headers: { Authorization: `Bearer ${freshVolunteerToken}` },
      })
      assert.equal(invalidAfterRevoke.status, 401)

      // 6. Deactivate and reactivate account
      const deactivateResponse = await fetch(`${baseUrl}/api/admin/usuarios/${donorId}/status`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ativo: false, motivo: 'Afastamento temporário' }),
      })
      assert.equal(deactivateResponse.status, 200)

      const roleWhileInactive = await fetch(`${baseUrl}/api/admin/usuarios/${donorId}/papel`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ papel: 'DOADOR' }),
      })
      assert.equal(roleWhileInactive.status, 409)

      const reactivateResponse = await fetch(`${baseUrl}/api/admin/usuarios/${donorId}/status`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ativo: true, motivo: 'Retorno às atividades' }),
      })
      assert.equal(reactivateResponse.status, 200)

      // 7. Update basic user data and trigger password reset
      const updateDataResponse = await fetch(`${baseUrl}/api/admin/usuarios/${donorId}`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ nome: 'Doador Atualizado', telefone: '88999992222', motivo: 'Correção cadastral' }),
      })
      assert.equal(updateDataResponse.status, 200)

      const resetResponse = await fetch(`${baseUrl}/api/admin/usuarios/${donorId}/redefinir-senha`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ motivo: 'Solicitou ajuda para acesso' }),
      })
      assert.equal(resetResponse.status, 202)

      // 8. Detail endpoint includes operational counts and recent audit trail
      const detailResponse = await fetch(`${baseUrl}/api/admin/usuarios/${donorId}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      })
      assert.equal(detailResponse.status, 200)
      const detailBody = await detailResponse.json() as { usuario: { nome: string; auditoriaRecente: Array<{ acao: string }> } }
      assert.equal(detailBody.usuario.nome, 'Doador Atualizado')
      assert.ok(detailBody.usuario.auditoriaRecente.length >= 6)

      // 9. Global audit endpoint lists events and supports action filter
      const auditResponse = await fetch(`${baseUrl}/api/admin/usuarios/auditoria?acao=PAPEL_ALTERADO&usuarioId=${donorId}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      })
      assert.equal(auditResponse.status, 200)
      const auditBody = await auditResponse.json() as { eventos: Array<{ acao: string; motivo: string | null }> }
      assert.equal(auditBody.eventos.length, 1)
      assert.equal(auditBody.eventos[0]?.acao, 'PAPEL_ALTERADO')

      // 10. Promote donor to admin with valid password, then confirm self-deactivation is still blocked
      const promoteToAdmin = await fetch(`${baseUrl}/api/admin/usuarios/${donorId}/papel`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ papel: 'ADMINISTRADOR', senhaAtual: adminPassword, motivo: 'Co-administração' }),
      })
      assert.equal(promoteToAdmin.status, 200)

      const selfDeactivate = await fetch(`${baseUrl}/api/admin/usuarios/${adminId}/status`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ativo: false }),
      })
      assert.equal(selfDeactivate.status, 409)
    } finally {
      if (server) {
        await new Promise<void>((resolve, reject) => server!.close((error) => (error ? reject(error) : resolve())))
      }
      await prisma.emailOutbox.deleteMany({ where: { accountId: { in: createdUserIds } } })
      await prisma.auditoriaUsuario.deleteMany({
        where: { OR: [{ administradorId: { in: createdUserIds } }, { usuarioAlvoId: { in: createdUserIds } }] },
      })
      await prisma.usuario.deleteMany({ where: { id: { in: createdUserIds } } })
      await prisma.$disconnect()
    }
  },
)

test('concurrent administrator demotions use a consistent lock order', {
  skip: databaseUrl ? false : 'Configure TEST_DATABASE_URL para habilitar integração.',
}, async () => {
  assert.ok(databaseUrl)
  assert.match(decodeURIComponent(new URL(databaseUrl).pathname.slice(1)), /(?:^|[-_])test$/i)
  process.env.DATABASE_URL = databaseUrl
  process.env.JWT_SECRET ??= 'admin-user-integration-secret-at-least-32-bytes'
  const { prisma } = await import('../src/database/prisma.js')
  const { updateUserRole } = await import('../src/repositories/admin-user.repository.js')
  const ids = [randomUUID(), randomUUID(), randomUUID()]
  try {
    await prisma.usuario.createMany({ data: ids.map((id) => ({ id, nome: 'Admin concorrência', email: `${id}@example.test`, senhaHash: 'unused', papel: 'ADMINISTRADOR' })) })
    await Promise.all(ids.slice(1).map((targetUserId) => updateUserRole({
      administratorId: ids[0], targetUserId, role: 'VOLUNTARIO', reason: null, now: new Date(),
    })))
    assert.equal(await prisma.usuario.count({ where: { id: { in: ids }, papel: 'ADMINISTRADOR', desativadoEm: null } }), 1)
  } finally {
    await prisma.auditoriaUsuario.deleteMany({ where: { administradorId: { in: ids } } })
    await prisma.usuario.deleteMany({ where: { id: { in: ids } } })
    await prisma.$disconnect()
  }
})
