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
  let categoryId = randomUUID()
  const itemIds = [randomUUID(), randomUUID(), randomUUID()]
  const emailSuffix = randomUUID()
  let server: ReturnType<typeof app.listen> | undefined
  let campaignId: string | undefined
  let emptyDraftId: string | undefined
  let historyDonationId: string | undefined
  let historyDonationItemId: string | undefined
  let unconfirmedDonationId: string | undefined
  let unconfirmedDonationItemId: string | undefined
  let appointmentId: string | undefined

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

    const donorCategoryCreation = await fetch(`${baseUrl}/api/admin/categorias`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${donorToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ nome: 'Sem acesso' }),
    })
    assert.equal(donorCategoryCreation.status, 403)
    const categoryCreation = await fetch(`${baseUrl}/api/admin/categorias`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ nome: `Alimentos ${emailSuffix}` }),
    })
    assert.equal(categoryCreation.status, 201)
    categoryId = (await categoryCreation.json() as { categoria: { id: string } }).categoria.id
    const duplicateCategory = await fetch(`${baseUrl}/api/admin/categorias`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ nome: `Alimentos ${emailSuffix}` }),
    })
    assert.equal(duplicateCategory.status, 409)
    for (const [index] of itemIds.entries()) {
      const itemCreation = await fetch(`${baseUrl}/api/admin/itens`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ nome: `Item ${index + 1} ${emailSuffix}`, unidadeMedida: index === 0 ? 'kg' : 'unidade', categoriaId: categoryId }),
      })
      assert.equal(itemCreation.status, 201)
      itemIds[index] = (await itemCreation.json() as { item: { id: string } }).item.id
    }
    const unknownCategoryItem = await fetch(`${baseUrl}/api/admin/itens`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ nome: 'Sem categoria', unidadeMedida: 'unidade', categoriaId: randomUUID() }),
    })
    assert.equal(unknownCategoryItem.status, 400)
    await prisma.item.update({ where: { id: itemIds[2] }, data: { ativo: false } })
    const adminCategories = await fetch(`${baseUrl}/api/admin/categorias`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    })
    assert.equal(adminCategories.status, 200)
    assert.ok((await adminCategories.json() as { categorias: Array<{ id: string }> }).categorias.some((category) => category.id === categoryId))

    const anonymousAdminList = await fetch(`${baseUrl}/api/admin/campanhas`)
    assert.equal(anonymousAdminList.status, 401)

    const donorAdminList = await fetch(`${baseUrl}/api/admin/campanhas`, {
      headers: { Authorization: `Bearer ${donorToken}` },
    })
    assert.equal(donorAdminList.status, 403)

    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Fortaleza' }).format(new Date())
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
        versao: number
        metas: Array<{ itemId: string; quantidadeMeta: string }>
      }
    }
    campaignId = createdBody.campanha.id
    assert.equal(createdBody.campanha.status, 'RASCUNHO')
    assert.equal(createdBody.campanha.administradorId, adminId)
    assert.equal(createdBody.campanha.versao, 1)
    assert.deepEqual(createdBody.campanha.metas.map((goal) => goal.itemId).sort(), itemIds.slice(0, 2).sort())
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
    const emptyDraft = await emptyGoalsCreation.json() as { campanha: { id: string; status: string; versao: number; metas: unknown[] } }
    emptyDraftId = emptyDraft.campanha.id
    assert.equal(emptyDraft.campanha.status, 'RASCUNHO')
    assert.deepEqual(emptyDraft.campanha.metas, [])
    const publishWithoutGoals = await fetch(`${baseUrl}/api/admin/campanhas/${emptyDraftId}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json', 'If-Match': '"1"' },
      body: JSON.stringify({ status: 'ATIVA' }),
    })
    assert.equal(publishWithoutGoals.status, 409)
    assert.equal((await publishWithoutGoals.json() as { codigo: string }).codigo, 'METAS_OBRIGATORIAS')

    const completeRepresentation = {
      titulo: 'Campanha protegida editada',
      descricao: 'Planejamento revisado.',
      inicioEm: today,
      encerraEm: null,
      fotoUrl: null,
      metas: [
        { itemId: itemIds[0], quantidadeMeta: '500.250' },
        { itemId: itemIds[1], quantidadeMeta: '2' },
      ],
    }
    const anonymousPut = await fetch(`${baseUrl}/api/admin/campanhas/${campaignId}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json', 'If-Match': '"1"' }, body: JSON.stringify(completeRepresentation),
    })
    const donorPut = await fetch(`${baseUrl}/api/admin/campanhas/${campaignId}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${donorToken}`, 'Content-Type': 'application/json', 'If-Match': '"1"' },
      body: JSON.stringify(completeRepresentation),
    })
    const donorDelete = await fetch(`${baseUrl}/api/admin/campanhas/${campaignId}`, {
      method: 'DELETE', headers: { Authorization: `Bearer ${donorToken}` },
    })
    assert.equal(anonymousPut.status, 401)
    assert.equal(donorPut.status, 403)
    assert.equal(donorDelete.status, 403)

    const beforeActivation = await prisma.campanha.findUniqueOrThrow({ where: { id: campaignId } })
    const activation = await fetch(`${baseUrl}/api/admin/campanhas/${campaignId}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
        'If-Match': '"1"',
      },
      body: JSON.stringify({
        status: 'ATIVA',
        titulo: '  Campanha publicada  ',
        descricao: '  Descrição revisada.  ',
        fotoUrl: '  https://example.test/campanha.jpg  ',
      }),
    })
    assert.equal(activation.status, 200)
    let campaignVersion = (await activation.json() as { campanha: { versao: number } }).campanha.versao
    const afterActivation = await prisma.campanha.findUniqueOrThrow({ where: { id: campaignId } })
    assert.equal(afterActivation.titulo, 'Campanha publicada')
    assert.equal(afterActivation.descricao, 'Descrição revisada.')
    assert.equal(afterActivation.fotoUrl, 'https://example.test/campanha.jpg')
    const activationAudits = await prisma.auditoriaCampanha.findMany({
      where: { campanhaIdSnapshot: campaignId, acao: 'EDICAO' },
    })
    assert.equal(activationAudits.length, 1)
    const activationAudit = activationAudits[0]
    assert.equal(activationAudit.administradorId, adminId)
    assert.equal(activationAudit.resultado, 'SUCESSO')
    const snapshot = (record: typeof afterActivation) => ({
      titulo: record.titulo,
      descricao: record.descricao,
      fotoUrl: record.fotoUrl,
      inicioEm: record.inicioEm.toISOString(),
      encerraEm: record.encerraEm?.toISOString() ?? null,
      status: record.status,
    })
    assert.deepEqual(activationAudit.detalhes, {
      campos: ['title', 'description', 'photoUrl', 'status'],
      antes: snapshot(beforeActivation),
      depois: snapshot(afterActivation),
      versaoAnterior: 1,
      versaoNova: campaignVersion,
    })
    const stalePatch = await fetch(`${baseUrl}/api/admin/campanhas/${campaignId}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json', 'If-Match': '"1"' },
      body: JSON.stringify({ titulo: 'Alteração antiga' }),
    })
    assert.equal(stalePatch.status, 409)

    const publicCategoriesResponse = await fetch(`${baseUrl}/api/categorias`)
    assert.equal(publicCategoriesResponse.status, 200)
    const publicCategoriesBody = await publicCategoriesResponse.json() as {
      categorias: Array<{ id: string; nome: string }>
    }
    assert.ok(publicCategoriesBody.categorias.some((category) => category.id === categoryId))
    const filteredPublicList = await fetch(`${baseUrl}/api/campanhas?page=1&limit=20&categoriaId=${categoryId}`)
    assert.equal(filteredPublicList.status, 200)
    const filteredPublicListBody = await filteredPublicList.json() as {
      campanhas: Array<{ id: string }>
      total: number
    }
    assert.ok(filteredPublicListBody.campanhas.some((publicCampaign) => publicCampaign.id === campaignId))
    assert.ok(filteredPublicListBody.total >= filteredPublicListBody.campanhas.length)
    const invalidCategoryFilter = await fetch(`${baseUrl}/api/campanhas?categoriaId=invalid`)
    assert.equal(invalidCategoryFilter.status, 400)

    const staleReplacement = await fetch(`${baseUrl}/api/admin/campanhas/${campaignId}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json', 'If-Match': '"1"' },
      body: JSON.stringify(completeRepresentation),
    })
    assert.equal(staleReplacement.status, 409)
    assert.equal((await staleReplacement.json() as { codigo: string }).codigo, 'EDICAO_CONCORRENTE')
    assert.equal((await prisma.campanha.findUniqueOrThrow({ where: { id: campaignId } })).versao, campaignVersion)

    const activeWithoutGoals = await fetch(`${baseUrl}/api/admin/campanhas/${campaignId}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json', 'If-Match': `"${campaignVersion}"` },
      body: JSON.stringify({ ...completeRepresentation, metas: [] }),
    })
    assert.equal(activeWithoutGoals.status, 409)
    assert.equal((await activeWithoutGoals.json() as { codigo: string }).codigo, 'METAS_OBRIGATORIAS')

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const replacement = await fetch(`${baseUrl}/api/admin/campanhas/${campaignId}`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json', 'If-Match': `"${campaignVersion}"` },
        body: JSON.stringify(completeRepresentation),
      })
      assert.equal(replacement.status, 200)
      campaignVersion = (await replacement.json() as { campanha: { versao: number } }).campanha.versao
    }
    assert.equal(await prisma.campanhaItem.count({ where: { campanhaId: campaignId } }), 2)

    const endedDraft = await fetch(`${baseUrl}/api/admin/campanhas/${emptyDraftId}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json', 'If-Match': '"1"' },
      body: JSON.stringify({ status: 'ENCERRADA' }),
    })
    assert.equal(endedDraft.status, 200)
    const endedVersion = (await endedDraft.json() as { campanha: { versao: number } }).campanha.versao
    const endedPatch = await fetch(`${baseUrl}/api/admin/campanhas/${emptyDraftId}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json', 'If-Match': `"${endedVersion}"` },
      body: JSON.stringify({ titulo: 'Não deve alterar' }),
    })
    assert.equal(endedPatch.status, 409)
    const endedPut = await fetch(`${baseUrl}/api/admin/campanhas/${emptyDraftId}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json', 'If-Match': `"${endedVersion}"` },
      body: JSON.stringify({ ...completeRepresentation, metas: [] }),
    })
    assert.equal(endedPut.status, 409)

    historyDonationId = randomUUID()
    historyDonationItemId = randomUUID()
    appointmentId = randomUUID()
    await prisma.doacao.create({
      data: {
        id: historyDonationId,
        doadorId: donorId,
        campanhaId: campaignId,
        status: 'EFETIVADA',
        efetivadaEm: new Date(),
        itens: {
          create: {
            id: historyDonationItemId,
            itemId: itemIds[0],
            quantidadePrevista: '1',
            quantidadeRecebida: '320.16',
          },
        },
      },
    })
    await prisma.agendamento.create({
      data: { id: appointmentId, doacaoId: historyDonationId, status: 'CONCLUIDO' },
    })
    unconfirmedDonationId = randomUUID()
    unconfirmedDonationItemId = randomUUID()
    await prisma.doacao.create({
      data: {
        id: unconfirmedDonationId,
        doadorId: donorId,
        campanhaId: campaignId,
        status: 'PENDENTE',
        itens: {
          create: {
            id: unconfirmedDonationItemId,
            itemId: itemIds[0],
            quantidadePrevista: '900',
            quantidadeRecebida: '900',
          },
        },
      },
    })

    const publicDetailResponse = await fetch(`${baseUrl}/api/campanhas/${campaignId}`)
    assert.equal(publicDetailResponse.status, 200)
    const publicDetailBody = await publicDetailResponse.json() as {
      campanha: {
        itens: Array<{
          itemId: string
          nome: string
          unidadeMedida: string
          quantidadeMeta: string
          quantidadeRecebida: string
          percentual: number
        }>
        administradorId?: string
      }
    }
    assert.equal('administradorId' in publicDetailBody.campanha, false)
    const riceProgress = publicDetailBody.campanha.itens.find((item) => item.itemId === itemIds[0])
    assert.ok(riceProgress)
    assert.equal(riceProgress.nome, 'Item 1 ' + emailSuffix)
    assert.equal(riceProgress.unidadeMedida, 'kg')
    assert.equal(riceProgress.quantidadeMeta, '500.25')
    assert.equal(riceProgress.quantidadeRecebida, '320.16')
    assert.equal(riceProgress.percentual, 64)
    const unitProgress = publicDetailBody.campanha.itens.find((item) => item.itemId === itemIds[1])
    assert.equal(unitProgress?.quantidadeRecebida, '0')
    assert.equal(unitProgress?.percentual, 0)

    const removeReceivedGoal = await fetch(`${baseUrl}/api/admin/campanhas/${campaignId}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json', 'If-Match': `"${campaignVersion}"` },
      body: JSON.stringify({ ...completeRepresentation, metas: [completeRepresentation.metas[1]] }),
    })
    assert.equal(removeReceivedGoal.status, 409)
    assert.equal((await removeReceivedGoal.json() as { codigo: string }).codigo, 'META_VINCULADA')
    assert.equal(await prisma.campanhaItem.count({ where: { campanhaId: campaignId } }), 2)

    const retainedReceivedGoal = await fetch(`${baseUrl}/api/admin/campanhas/${campaignId}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json', 'If-Match': `"${campaignVersion}"` },
      body: JSON.stringify({ ...completeRepresentation, metas: [
        { itemId: itemIds[0], quantidadeMeta: '600' },
        completeRepresentation.metas[1],
      ] }),
    })
    assert.equal(retainedReceivedGoal.status, 200)
    campaignVersion = (await retainedReceivedGoal.json() as { campanha: { versao: number } }).campanha.versao
    assert.equal(await prisma.auditoriaCampanha.count({ where: { campanhaIdSnapshot: campaignId, acao: 'EDICAO' } }), 4)

    const publicActiveList = await fetch(`${baseUrl}/api/campanhas`)
    const publicListBody = await publicActiveList.json() as {
      campanhas: Array<Record<string, unknown> & { id: string }>
      pagina: number
      limite: number
      total: number
      totalPaginas: number
    }
    assert.equal(publicListBody.campanhas.some((campaign) => campaign.id === campaignId), true)
    assert.equal(publicListBody.campanhas.some((campaign) => campaign.id === emptyDraftId), false)
    assert.equal(publicListBody.pagina, 1)
    assert.equal(publicListBody.limite, 20)
    assert.equal(publicListBody.totalPaginas, Math.ceil(publicListBody.total / publicListBody.limite))
    assert.equal(publicListBody.campanhas.every((publicCampaign) => !('administradorId' in publicCampaign)), true)

    const beyondLastPublicPage = await fetch(`${baseUrl}/api/campanhas?page=9007199254740991&limit=100`)
    assert.equal(beyondLastPublicPage.status, 400)

    const emptyPublicPage = await fetch(`${baseUrl}/api/campanhas?page=999999&limit=100`)
    const emptyPublicPageBody = await emptyPublicPage.json() as {
      campanhas: unknown[]
      pagina: number
      limite: number
      total: number
      totalPaginas: number
    }
    assert.equal(emptyPublicPage.status, 200)
    assert.deepEqual(emptyPublicPageBody.campanhas, [])
    assert.equal(emptyPublicPageBody.pagina, 999999)
    assert.equal(emptyPublicPageBody.totalPaginas, Math.ceil(emptyPublicPageBody.total / 100))

    const publicCampaign = await fetch(`${baseUrl}/api/campanhas/${campaignId}`)
    assert.equal(publicCampaign.status, 200)
    const latestPublicDetail = await publicCampaign.json() as { campanha: { status: string; itens: Array<{ percentual: number }> } }
    assert.equal(latestPublicDetail.campanha.status, 'ATIVA')
    const expectedProgress = Math.round(latestPublicDetail.campanha.itens.reduce((sum, item) => sum + Math.min(100, item.percentual), 0) / latestPublicDetail.campanha.itens.length)
    assert.equal(publicListBody.campanhas.find((campaign) => campaign.id === campaignId)?.progressoMedio, expectedProgress)
    const adminProgressList = await fetch(`${baseUrl}/api/admin/campanhas?limit=100`, { headers: { Authorization: `Bearer ${adminToken}` } })
    assert.equal(adminProgressList.status, 200)
    const adminProgressBody = await adminProgressList.json() as {
      campanhas: Array<{ id: string; progressoMedio: number | null }>
      total: number
      resumo: { total: number; ativas: number; rascunhos: number; encerradas: number; prazosProximos: number }
    }
    assert.equal(adminProgressBody.campanhas.find((campaign) => campaign.id === campaignId)?.progressoMedio, expectedProgress)
    assert.equal(adminProgressBody.resumo.total, adminProgressBody.total)
    assert.equal(
      adminProgressBody.resumo.ativas + adminProgressBody.resumo.rascunhos + adminProgressBody.resumo.encerradas,
      adminProgressBody.resumo.total,
    )
    assert.ok(adminProgressBody.resumo.ativas >= 1)
    assert.ok(adminProgressBody.resumo.encerradas >= 1)

    const adminActiveOnly = await fetch(`${baseUrl}/api/admin/campanhas?status=ATIVA&limit=100`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    })
    assert.equal(adminActiveOnly.status, 200)
    const adminActiveOnlyBody = await adminActiveOnly.json() as {
      total: number
      resumo: { total: number; ativas: number; rascunhos: number; encerradas: number; prazosProximos: number }
    }
    assert.equal(adminActiveOnlyBody.total, adminProgressBody.resumo.ativas)
    assert.deepEqual(adminActiveOnlyBody.resumo, adminProgressBody.resumo)

    const adminClosedOnly = await fetch(`${baseUrl}/api/admin/campanhas?status=ENCERRADA&busca=sem-resultados-xyz`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    })
    assert.equal(adminClosedOnly.status, 200)
    const adminClosedOnlyBody = await adminClosedOnly.json() as {
      campanhas: unknown[]
      total: number
      resumo: { total: number; ativas: number; rascunhos: number; encerradas: number; prazosProximos: number }
    }
    assert.deepEqual(adminClosedOnlyBody.campanhas, [])
    assert.equal(adminClosedOnlyBody.total, 0)
    assert.deepEqual(adminClosedOnlyBody.resumo, adminProgressBody.resumo)

    const deletion = await fetch(`${baseUrl}/api/admin/campanhas/${campaignId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    })
    assert.equal(deletion.status, 409)
    const deleteConflict = await deletion.json() as { codigo: string }
    assert.equal(deleteConflict.codigo, 'CAMPANHA_VINCULADA')
    assert.equal(await prisma.campanha.count({ where: { id: campaignId } }), 1)
    assert.equal(await prisma.agendamento.count({ where: { id: appointmentId } }), 1)

    await prisma.agendamento.delete({ where: { id: appointmentId } })
    appointmentId = undefined
    const donationWithoutAppointmentDelete = await fetch(`${baseUrl}/api/admin/campanhas/${campaignId}`, {
      method: 'DELETE', headers: { Authorization: `Bearer ${adminToken}` },
    })
    assert.equal(donationWithoutAppointmentDelete.status, 409)
    assert.equal((await donationWithoutAppointmentDelete.json() as { codigo: string }).codigo, 'CAMPANHA_VINCULADA')
    await prisma.doacaoItem.delete({ where: { id: historyDonationItemId } })
    await prisma.doacao.delete({ where: { id: historyDonationId } })
    historyDonationItemId = undefined
    historyDonationId = undefined
    await prisma.doacaoItem.delete({ where: { id: unconfirmedDonationItemId } })
    await prisma.doacao.delete({ where: { id: unconfirmedDonationId } })
    unconfirmedDonationItemId = undefined
    unconfirmedDonationId = undefined

    const successfulDeletion = await fetch(`${baseUrl}/api/admin/campanhas/${campaignId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    })
    assert.equal(successfulDeletion.status, 204)
    assert.equal(await prisma.campanha.count({ where: { id: campaignId } }), 0)
    assert.equal(await prisma.auditoriaCampanha.count({ where: { campanhaIdSnapshot: campaignId, acao: 'EXCLUSAO' } }), 1)
    const repeatedDeletion = await fetch(`${baseUrl}/api/admin/campanhas/${campaignId}`, {
      method: 'DELETE', headers: { Authorization: `Bearer ${adminToken}` },
    })
    assert.equal(repeatedDeletion.status, 404)
  } finally {
    if (appointmentId) await prisma.agendamento.deleteMany({ where: { id: appointmentId } })
    if (historyDonationItemId) await prisma.doacaoItem.deleteMany({ where: { id: historyDonationItemId } })
    if (historyDonationId) await prisma.doacao.deleteMany({ where: { id: historyDonationId } })
    if (unconfirmedDonationItemId) await prisma.doacaoItem.deleteMany({ where: { id: unconfirmedDonationItemId } })
    if (unconfirmedDonationId) await prisma.doacao.deleteMany({ where: { id: unconfirmedDonationId } })
    await prisma.auditoriaCampanha.deleteMany({ where: { campanhaIdSnapshot: { in: [campaignId, emptyDraftId].filter(Boolean) as string[] } } })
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
