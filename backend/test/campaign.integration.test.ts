import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import bcrypt from 'bcryptjs'

const testDatabaseUrl = process.env.TEST_DATABASE_URL

test('campaign API protects administration by role and publishes active records', {
  skip: testDatabaseUrl ? false : 'Configure TEST_DATABASE_URL para habilitar testes HTTP de integração.',
}, async () => {
  assert.ok(testDatabaseUrl)
  const databaseName = decodeURIComponent(new URL(testDatabaseUrl).pathname.slice(1))
  assert.match(databaseName, /(?:^|[-_])test$/i, 'TEST_DATABASE_URL deve apontar para banco terminado em _test ou -test')

  process.env.DATABASE_URL = testDatabaseUrl
  process.env.JWT_SECRET ??= 'campaign-integration-secret-at-least-32-bytes'
  const [{ app }, { prisma }, { createAuthToken }] = await Promise.all([
    import('../src/app.js'),
    import('../src/database/prisma.js'),
    import('../src/services/auth.service.js'),
  ])

  const adminId = randomUUID()
  const donorId = randomUUID()
  const emailSuffix = randomUUID()
  let server: ReturnType<typeof app.listen> | undefined
  let campaignId: string | undefined

  try {
    const passwordHash = await bcrypt.hash('integration-only-password', 4)
    await prisma.usuario.createMany({
      data: [
        { id: adminId, nome: 'Admin de integração', email: `admin-${emailSuffix}@example.test`, senhaHash: passwordHash, papel: 'ADMINISTRADOR' },
        { id: donorId, nome: 'Doador de integração', email: `donor-${emailSuffix}@example.test`, senhaHash: passwordHash, papel: 'DOADOR' },
      ],
    })
    const appServer = app.listen(0, '127.0.0.1')
    server = appServer
    await new Promise<void>((resolve, reject) => {
      appServer.once('listening', resolve)
      appServer.once('error', reject)
    })
    const address = appServer.address()
    assert.ok(address && typeof address !== 'string')
    const baseUrl = `http://127.0.0.1:${address.port}`
    const adminToken = createAuthToken(adminId, 'ADMINISTRADOR')
    const donorToken = createAuthToken(donorId, 'DOADOR')

    const anonymousAdminList = await fetch(`${baseUrl}/api/admin/campanhas`)
    assert.equal(anonymousAdminList.status, 401)

    const donorAdminList = await fetch(`${baseUrl}/api/admin/campanhas`, {
      headers: { Authorization: `Bearer ${donorToken}` },
    })
    assert.equal(donorAdminList.status, 403)

    const today = new Date().toISOString().slice(0, 10)
    const creation = await fetch(`${baseUrl}/api/admin/campanhas`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ titulo: 'Campanha protegida', descricao: 'Teste de integração.', inicioEm: today }),
    })
    assert.equal(creation.status, 201)
    const createdBody = await creation.json() as { campanha: { id: string; status: string } }
    campaignId = createdBody.campanha.id
    assert.equal(createdBody.campanha.status, 'RASCUNHO')

    const publicDraftList = await fetch(`${baseUrl}/api/campanhas`)
    const draftListBody = await publicDraftList.json() as { campanhas: Array<{ id: string }> }
    assert.equal(draftListBody.campanhas.some((campaign) => campaign.id === campaignId), false)

    const activation = await fetch(`${baseUrl}/api/admin/campanhas/${campaignId}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ status: 'ATIVA' }),
    })
    assert.equal(activation.status, 200)

    const publicCampaign = await fetch(`${baseUrl}/api/campanhas/${campaignId}`)
    assert.equal(publicCampaign.status, 200)
    assert.equal((await publicCampaign.json() as { campanha: { status: string } }).campanha.status, 'ATIVA')

    const deletion = await fetch(`${baseUrl}/api/admin/campanhas/${campaignId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    })
    assert.equal(deletion.status, 204)
  } finally {
    if (campaignId) {
      await prisma.campanha.deleteMany({ where: { id: campaignId } })
    }
    await prisma.usuario.deleteMany({ where: { id: { in: [adminId, donorId] } } })
    if (server?.listening) {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve())
      })
    }
    await prisma.$disconnect()
  }
})
