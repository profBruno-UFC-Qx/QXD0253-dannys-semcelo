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
  const categoryId = randomUUID()
  const itemIds = [randomUUID(), randomUUID(), randomUUID()]
  const emailSuffix = randomUUID()
  let server: ReturnType<typeof app.listen> | undefined
  let campaignId: string | undefined
  let emptyDraftId: string | undefined

  try {
    const passwordHash = await bcrypt.hash('integration-only-password', 4)
    await prisma.usuario.createMany({
      data: [
        { id: adminId, nome: 'Admin de integração', email: `admin-${emailSuffix}@example.test`, senhaHash: passwordHash, papel: 'ADMINISTRADOR' },
        { id: donorId, nome: 'Doador de integração', email: `donor-${emailSuffix}@example.test`, senhaHash: passwordHash, papel: 'DOADOR' },
      ],
    })
    await prisma.categoria.create({ data: { id: categoryId, nome: `Alimentos ${emailSuffix}` } })
    await prisma.item.createMany({
      data: itemIds.map((id, index) => ({
        id,
        categoriaId: categoryId,
        nome: `Item ${index + 1} ${emailSuffix}`,
        unidadeMedida: index === 0 ? 'kg' : 'unidade',
        ativo: index !== 2,
      })),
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
      body: JSON.stringify({
        titulo: 'Campanha protegida',
        descricao: 'Teste de integração.',
        inicioEm: today,
        metas: [
          { itemId: itemIds[0], quantidadeMeta: '500.250' },
          { itemId: itemIds[1], quantidadeMeta: '2' },
        ],
      }),
    })
    assert.equal(creation.status, 201)
    const createdBody = await creation.json() as {
      campanha: {
        id: string
        administradorId: string
        status: string
        metas: Array<{ itemId: string; quantidadeMeta: string }>
      }
    }
    campaignId = createdBody.campanha.id
    assert.equal(createdBody.campanha.status, 'RASCUNHO')
    assert.equal(createdBody.campanha.administradorId, adminId)
    assert.deepEqual(createdBody.campanha.metas.map((goal) => goal.itemId).sort(), [...itemIds].sort())
    const savedGoals = await prisma.campanhaItem.findMany({ where: { campanhaId: campaignId } })
    assert.equal(savedGoals.length, 2)
    assert.equal(savedGoals.find((goal) => goal.itemId === itemIds[0])?.quantidadeMeta.toString(), '500.25')

    const invalidGoalCreation = await fetch(`${baseUrl}/api/admin/campanhas`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        titulo: 'Campanha com item inválido',
        descricao: 'Deve reverter integralmente.',
        inicioEm: today,
        metas: [{ itemId: randomUUID(), quantidadeMeta: '1' }],
      }),
    })
    assert.equal(invalidGoalCreation.status, 400)
    assert.equal(await prisma.campanha.count({ where: { titulo: 'Campanha com item inválido' } }), 0)

    const inactiveGoalCreation = await fetch(`${baseUrl}/api/admin/campanhas`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        titulo: 'Campanha com item inativo',
        descricao: 'Deve ser rejeitada.',
        inicioEm: today,
        metas: [{ itemId: itemIds[2], quantidadeMeta: '1' }],
      }),
    })
    assert.equal(inactiveGoalCreation.status, 400)
    assert.equal(await prisma.campanha.count({ where: { titulo: 'Campanha com item inativo' } }), 0)

    const emptyGoalsCreation = await fetch(`${baseUrl}/api/admin/campanhas`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        titulo: 'Campanha sem metas',
        descricao: 'Rascunho válido sem metas.',
        inicioEm: today,
        metas: [],
      }),
    })
    assert.equal(emptyGoalsCreation.status, 201)
    const emptyDraft = await emptyGoalsCreation.json() as { campanha: { id: string; status: string; metas: unknown[] } }
    emptyDraftId = emptyDraft.campanha.id
    assert.equal(emptyDraft.campanha.status, 'RASCUNHO')
    assert.deepEqual(emptyDraft.campanha.metas, [])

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
    if (emptyDraftId) await prisma.campanha.deleteMany({ where: { id: emptyDraftId } })
    await prisma.usuario.deleteMany({ where: { id: { in: [adminId, donorId] } } })
    await prisma.item.deleteMany({ where: { id: { in: itemIds } } })
    await prisma.categoria.deleteMany({ where: { id: categoryId } })
    if (server?.listening) {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve())
      })
    }
    await prisma.$disconnect()
  }
})
