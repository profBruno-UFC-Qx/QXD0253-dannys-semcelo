import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
const testDatabaseUrl = process.env.TEST_DATABASE_URL
test('schedule API persists donation and appointment atomically', { skip: testDatabaseUrl ? false : 'Configure TEST_DATABASE_URL para habilitar integração.' }, async () => {
  assert.ok(testDatabaseUrl)
  const dbName = decodeURIComponent(new URL(testDatabaseUrl).pathname.slice(1))
  assert.match(dbName, /(?:^|[-_])test$/i, 'TEST_DATABASE_URL deve apontar para banco terminado em _test ou -test')
  process.env.DATABASE_URL = testDatabaseUrl
  process.env.JWT_SECRET ??= 'schedule-integration-secret-at-least-32-bytes'
  const [{ app }, { prisma }, { createAuthToken }, { getBusinessDate }] = await Promise.all([import('../src/app.js'), import('../src/database/prisma.js'), import('../src/services/auth.service.js'), import('../src/utils/business-date.js')])
  const adminId = randomUUID(), donorId = randomUUID(), secondDonorId = randomUUID(), volunteerId = randomUUID()
  const campaignId = randomUUID(), categoryId = randomUUID(), itemId = randomUUID(), unrelatedItemId = randomUUID(), suffix = randomUUID()
  let server: ReturnType<typeof app.listen> | undefined
  try {
    await prisma.usuario.createMany({ data: [
      { id: adminId, nome: 'Admin schedule test', email: `admin-${suffix}@example.test`, senhaHash: 'unused', papel: 'ADMINISTRADOR' },
      { id: donorId, nome: 'Doador schedule test', email: `donor-${suffix}@example.test`, senhaHash: 'unused', papel: 'DOADOR' },
      { id: secondDonorId, nome: 'Segundo doador schedule test', email: `donor-2-${suffix}@example.test`, senhaHash: 'unused', papel: 'DOADOR' },
      { id: volunteerId, nome: 'Voluntário schedule test', email: `volunteer-${suffix}@example.test`, senhaHash: 'unused', papel: 'VOLUNTARIO' },
    ] })
    await prisma.categoria.create({ data: { id: categoryId, nome: `Categoria ${suffix}` } })
    await prisma.item.create({ data: { id: itemId, categoriaId: categoryId, nome: `Item ${suffix}`, unidadeMedida: 'unidade' } })
    await prisma.item.create({ data: { id: unrelatedItemId, categoriaId: categoryId, nome: 'Item fora da campanha', unidadeMedida: 'kg' } })
    const today = getBusinessDate()
    await prisma.campanha.create({ data: { id: campaignId, administradorId: adminId, titulo: 'Campanha de teste', descricao: 'Descrição', inicioEm: today, status: 'ATIVA', metas: { create: { itemId, quantidadeMeta: '100' } } } })
    server = app.listen(0, '127.0.0.1')
    await new Promise<void>((resolve, reject) => { server!.once('listening', resolve); server!.once('error', reject) })
    const address = server.address()
    assert.ok(address && typeof address !== 'string')
    const collectionDate = new Date(today.getTime() + 86400000).toISOString().slice(0, 10)
    const completeInput = { campanhaId: campaignId, dataColeta: collectionDate, turno: 'MANHA', endereco: { rua: 'Rua Teste', bairro: 'Centro', cidade: 'Quixadá', uf: 'CE', cep: '63900000' }, itens: [{ itemId, quantidadePrevista: '2' }] }
    const token = createAuthToken(donorId, 'DOADOR')
    const adminToken = createAuthToken(adminId, 'ADMINISTRADOR')
    const volunteerToken = createAuthToken(volunteerId, 'VOLUNTARIO')
    const secondDonorToken = createAuthToken(secondDonorId, 'DOADOR')
    const donationCountBefore = await prisma.doacao.count({ where: { doadorId: donorId } })
    const unrelatedItem = await fetch(`http://127.0.0.1:${address.port}/api/agendamentos`, {
      method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...completeInput, itens: [{ itemId: unrelatedItemId, quantidadePrevista: '1' }] }),
    })
    assert.equal(unrelatedItem.status, 400)
    assert.equal(await prisma.doacao.count({ where: { doadorId: donorId } }), donationCountBefore)
    const missingCampaignResponse = await fetch(`http://127.0.0.1:${address.port}/api/agendamentos`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...completeInput, campanhaId: randomUUID() }),
    })
    assert.equal(missingCampaignResponse.status, 404)
    assert.deepEqual(await prisma.doacao.count({ where: { doadorId: donorId } }), donationCountBefore)
    assert.equal(await prisma.agendamento.count({ where: { doacao: { doadorId: donorId } } }), 0)
    for (const path of ['/api/agendamentos']) {
      const response = await fetch(`http://127.0.0.1:${address.port}${path}`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(completeInput) })
      assert.equal(response.status, 201)
      const body = await response.json() as { agendamento: {
        doacaoId: string; doadorId: string; status: string
        doador: { nome: string }; campanha: { titulo: string }
      } }
      assert.equal(body.agendamento.doadorId, donorId)
      assert.equal(body.agendamento.status, 'PENDENTE')
      assert.equal(body.agendamento.doador.nome, 'Doador schedule test')
      assert.equal(body.agendamento.campanha.titulo, 'Campanha de teste')
      const donation = await prisma.doacao.findUnique({ where: { id: body.agendamento.doacaoId }, include: { agendamento: true } })
      assert.equal(donation?.doadorId, donorId)
      assert.equal(donation?.efetivadaEm, null)
      assert.equal(donation?.agendamento?.status, 'PENDENTE')
      if (path === '/api/agendamentos') {
        const forbidden = await fetch(`http://127.0.0.1:${address.port}/api/agendamentos/${donation?.agendamento?.id}/status`, {
          method: 'PATCH', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'CONFIRMADO' }),
        })
        assert.equal(forbidden.status, 403)
        const confirmed = await fetch(`http://127.0.0.1:${address.port}/api/agendamentos/${donation?.agendamento?.id}/status`, {
          method: 'PATCH', headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'CONFIRMADO' }),
        })
        assert.equal(confirmed.status, 200)
        const confirmedBody = await confirmed.json() as { agendamento: {
          doador: { id: string }; campanha: { id: string }
        } }
        assert.equal(confirmedBody.agendamento.doador.id, donorId)
        assert.equal(confirmedBody.agendamento.campanha.id, campaignId)
        const routed = await fetch(`http://127.0.0.1:${address.port}/api/agendamentos/${donation?.agendamento?.id}/status`, {
          method: 'PATCH', headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'EM_ROTA' }),
        })
        assert.equal(routed.status, 200)
        await prisma.item.update({ where: { id: itemId }, data: { ativo: false } })
        const movementsBeforeCollection = await prisma.movimentacaoEstoque.count({ where: { itemId, responsavelId: volunteerId } })
        const stockBeforeCollection = (await prisma.item.findUniqueOrThrow({ where: { id: itemId } })).quantidadeAtual
        const collected = await fetch(`http://127.0.0.1:${address.port}/api/agendamentos/${donation?.agendamento?.id}/status`, {
          method: 'PATCH', headers: { Authorization: `Bearer ${volunteerToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'COLETADO' }),
        })
        assert.equal(collected.status, 200)
        assert.equal(String((await prisma.item.findUnique({ where: { id: itemId } }))?.quantidadeAtual), String(stockBeforeCollection))
        const complete = () => fetch(`http://127.0.0.1:${address.port}/api/agendamentos/${donation?.agendamento?.id}/status`, {
          method: 'PATCH', headers: { Authorization: `Bearer ${volunteerToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'CONCLUIDO', itens: [{ itemId, quantidadeRecebida: '1.5' }] }),
        })
        const zeroReceipt = await fetch(`http://127.0.0.1:${address.port}/api/agendamentos/${donation?.agendamento?.id}/status`, {
          method: 'PATCH', headers: { Authorization: `Bearer ${volunteerToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'CONCLUIDO', itens: [{ itemId, quantidadeRecebida: '0' }] }),
        })
        assert.equal(zeroReceipt.status, 400)
        assert.equal((await complete()).status, 409)
        await prisma.item.update({ where: { id: itemId }, data: { ativo: true } })
        assert.equal((await complete()).status, 200)
        const finalizedDonation = await prisma.doacao.findUnique({ where: { id: body.agendamento.doacaoId }, include: { itens: true } })
        assert.equal(finalizedDonation?.status, 'EFETIVADA')
        assert.ok(finalizedDonation?.efetivadaEm)
        assert.equal(String(finalizedDonation?.itens[0].quantidadeRecebida), '1.5')
        assert.equal(String((await prisma.item.findUnique({ where: { id: itemId } }))?.quantidadeAtual), String(stockBeforeCollection.plus('1.5')))
        assert.equal(await prisma.movimentacaoEstoque.count({ where: { itemId, responsavelId: volunteerId } }), movementsBeforeCollection + 1)
        await prisma.item.update({ where: { id: itemId }, data: { ativo: true } })
        const repeated = await fetch(`http://127.0.0.1:${address.port}/api/agendamentos/${donation?.agendamento?.id}/status`, {
          method: 'PATCH', headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'CONCLUIDO', itens: [{ itemId, quantidadeRecebida: '1.5' }] }),
        })
        assert.equal(repeated.status, 409)
      }
    }
    const incomplete = await fetch(`http://127.0.0.1:${address.port}/api/agendamentos`, {
      method: 'POST', headers: { Authorization: `Bearer ${secondDonorToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ campanhaId: campaignId }),
    })
    assert.equal(incomplete.status, 400)
    const secondDonorSchedule = await fetch(`http://127.0.0.1:${address.port}/api/agendamentos`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${secondDonorToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(completeInput),
    })
    assert.equal(secondDonorSchedule.status, 201)
    const secondDonorAppointmentId = (await secondDonorSchedule.json() as { agendamento: { id: string } }).agendamento.id
    const confirmEmpty = await fetch(`http://127.0.0.1:${address.port}/api/agendamentos/${secondDonorAppointmentId}/status`, {
      method: 'PATCH', headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'CONFIRMADO' }),
    })
    assert.equal(confirmEmpty.status, 200)
    const otherDonorUpdate = await fetch(`http://127.0.0.1:${address.port}/api/agendamentos/${secondDonorAppointmentId}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ turno: 'TARDE' }),
    })
    assert.equal(otherDonorUpdate.status, 403)
    const otherDonorCancel = await fetch(`http://127.0.0.1:${address.port}/api/agendamentos/${secondDonorAppointmentId}`, {
      method: 'DELETE', headers: { Authorization: `Bearer ${token}` },
    })
    assert.equal(otherDonorCancel.status, 403)

    await prisma.item.update({ where: { id: itemId }, data: { aceito: false } })
    const rejectedItemUpdate = await fetch(`http://127.0.0.1:${address.port}/api/agendamentos/${secondDonorAppointmentId}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${secondDonorToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ itens: [{ itemId, quantidadePrevista: '5' }] }),
    })
    assert.equal(rejectedItemUpdate.status, 400)
    await prisma.item.update({ where: { id: itemId }, data: { aceito: true } })

    const ownDonorUpdate = await fetch(`http://127.0.0.1:${address.port}/api/agendamentos/${secondDonorAppointmentId}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${secondDonorToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ turno: 'TARDE', observacoes: '  Reagendado  ' }),
    })
    assert.equal(ownDonorUpdate.status, 200)
    const updatedDto = await ownDonorUpdate.json() as { agendamento: { turno: string; observacoes: string } }
    assert.equal(updatedDto.agendamento.turno, 'TARDE')
    assert.equal(updatedDto.agendamento.observacoes, 'Reagendado')

    const ownDonorCancel = await fetch(`http://127.0.0.1:${address.port}/api/agendamentos/${secondDonorAppointmentId}`, {
      method: 'DELETE', headers: { Authorization: `Bearer ${secondDonorToken}` },
    })
    assert.equal(ownDonorCancel.status, 200)
    assert.equal((await ownDonorCancel.json() as { agendamento: { status: string } }).agendamento.status, 'CANCELADO')
    const repeatedCancel = await fetch(`http://127.0.0.1:${address.port}/api/agendamentos/${secondDonorAppointmentId}`, {
      method: 'DELETE', headers: { Authorization: `Bearer ${secondDonorToken}` },
    })
    assert.equal(repeatedCancel.status, 409)

    for (const [roleToken, path] of [
      [adminToken, '/api/agendamentos'],
      [volunteerToken, '/api/agendamentos'],
    ]) {
      const response = await fetch(`http://127.0.0.1:${address.port}${path}?campanhaId=${campaignId}`, {
        headers: { Authorization: `Bearer ${roleToken}` },
      })
      assert.equal(response.status, 200)
      const body = await response.json() as { total: number; agendamentos: Array<{ doadorId: string }> }
      assert.equal(body.total, 2)
      assert.ok(body.agendamentos.some((appointment) => appointment.doadorId === secondDonorId))
    }

    const donorListResponse = await fetch(`http://127.0.0.1:${address.port}/api/agendamentos`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    const donorList = await donorListResponse.json() as { total: number; agendamentos: Array<{ doadorId: string }> }
    assert.equal(donorList.total, 1)
    assert.ok(donorList.agendamentos.every((appointment) => appointment.doadorId === donorId))

    for (const [filter, expectedTotal] of [['status=CONCLUIDO', 1], ['status=PENDENTE', 0], ['', 2]]) {
      const filteredResponse = await fetch(`http://127.0.0.1:${address.port}/api/agendamentos?campanhaId=${campaignId}&${filter}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      })
      assert.equal(filteredResponse.status, 200)
      assert.equal((await filteredResponse.json() as { total: number }).total, expectedTotal)
    }
    await prisma.campanha.update({ where: { id: campaignId }, data: { status: 'ENCERRADA' } })
    const thirdResponse = await prisma.doacao.create({ data: {
      doadorId: secondDonorId, campanhaId: campaignId,
      itens: { create: { itemId, quantidadePrevista: '1' } },
      agendamento: { create: { status: 'COLETADO' } },
    }, include: { agendamento: true } })
    await prisma.item.update({ where: { id: itemId }, data: { quantidadeAtual: 0 } })
    const deactivate = await fetch(`http://127.0.0.1:${address.port}/api/itens/${itemId}`, { method: 'DELETE', headers: { Authorization: `Bearer ${adminToken}` } })
    assert.equal(deactivate.status, 409)
    assert.equal((await deactivate.json() as { codigo: string }).codigo, 'ITEM_EM_COLETA_ABERTA')
    await prisma.agendamento.update({ where: { id: thirdResponse.agendamento!.id }, data: { status: 'CANCELADO' } })
    const exportDonations = await prisma.doacao.createManyAndReturn({
      data: Array.from({ length: 101 }, () => ({ doadorId: donorId, campanhaId: campaignId })),
    })
    await prisma.agendamento.createMany({ data: exportDonations.map((donation) => ({ doacaoId: donation.id })) })
    const report = await fetch(`http://127.0.0.1:${address.port}/api/agendamentos/relatorio?campanhaId=${campaignId}`, {
      headers: { Authorization: `Bearer ${volunteerToken}` },
    })
    assert.equal(report.status, 200)
    assert.match(report.headers.get('content-type') ?? '', /text\/csv/)
    assert.equal(report.headers.get('cache-control'), 'no-store')
    const csv = await report.text()
    const ids = csv.split('\r\n').slice(1).map((line) => line.split(';')[0])
    assert.equal(ids.length, await prisma.agendamento.count({ where: { doacao: { campanhaId: campaignId } } }))
    assert.equal(new Set(ids).size, ids.length)
    const campaignOptionsResponse = await fetch(`http://127.0.0.1:${address.port}/api/agendamentos/campanhas?page=1&limit=100`, {
      headers: { Authorization: `Bearer ${volunteerToken}` },
    })
    assert.equal(campaignOptionsResponse.status, 200)
    const campaignOptions = await campaignOptionsResponse.json() as { campanhas: Array<{ id: string }>; totalPaginas: number }
    const optionIds = campaignOptions.campanhas.map((campaign) => campaign.id)
    for (let page = 2; page <= campaignOptions.totalPaginas && !optionIds.includes(campaignId); page += 1) {
      const nextPage = await fetch(`http://127.0.0.1:${address.port}/api/agendamentos/campanhas?page=${page}&limit=100`, {
        headers: { Authorization: `Bearer ${volunteerToken}` },
      })
      assert.equal(nextPage.status, 200)
      optionIds.push(...(await nextPage.json() as { campanhas: Array<{ id: string }> }).campanhas.map((campaign) => campaign.id))
    }
    assert.ok(optionIds.includes(campaignId), 'Campanhas encerradas com agendamentos devem continuar disponíveis no filtro.')
  } finally {
    if (server) await new Promise<void>((resolve) => server!.close(() => resolve()))
    const donorIds = [donorId, secondDonorId]
    await prisma.agendamento.deleteMany({ where: { doacao: { doadorId: { in: donorIds } } } })
    await prisma.movimentacaoEstoque.deleteMany({ where: { itemId } })
    await prisma.doacaoItem.deleteMany({ where: { doacao: { doadorId: { in: donorIds } } } })
    await prisma.doacao.deleteMany({ where: { doadorId: { in: donorIds } } })
    await prisma.campanha.deleteMany({ where: { id: campaignId } })
    await prisma.item.deleteMany({ where: { id: { in: [itemId, unrelatedItemId] } } })
    await prisma.categoria.deleteMany({ where: { id: categoryId } })
    await prisma.usuario.deleteMany({ where: { id: { in: [adminId, donorId, secondDonorId, volunteerId] } } })
    await prisma.$disconnect()
  }
})
