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
  const adminId = randomUUID(), donorId = randomUUID(), campaignId = randomUUID(), suffix = randomUUID()
  let server: ReturnType<typeof app.listen> | undefined
  try {
    await prisma.usuario.createMany({ data: [
      { id: adminId, nome: 'Admin schedule test', email: `admin-${suffix}@example.test`, senhaHash: 'unused', papel: 'ADMINISTRADOR' },
      { id: donorId, nome: 'Doador schedule test', email: `donor-${suffix}@example.test`, senhaHash: 'unused', papel: 'DOADOR' },
    ] })
    const today = getBusinessDate()
    await prisma.campanha.create({ data: { id: campaignId, administradorId: adminId, titulo: 'Campanha de teste', descricao: 'Descrição', inicioEm: today, status: 'ATIVA' } })
    server = app.listen(0, '127.0.0.1')
    await new Promise<void>((resolve, reject) => { server!.once('listening', resolve); server!.once('error', reject) })
    const address = server.address()
    assert.ok(address && typeof address !== 'string')
    const token = createAuthToken(donorId, 'DOADOR')
    const donationCountBefore = await prisma.doacao.count({ where: { doadorId } })
    const missingCampaignResponse = await fetch(`http://127.0.0.1:${address.port}/api/agendamentos`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ campanhaId: randomUUID() }),
    })
    assert.equal(missingCampaignResponse.status, 404)
    assert.deepEqual(await prisma.doacao.count({ where: { doadorId } }), donationCountBefore)
    assert.equal(await prisma.agendamento.count({ where: { doacao: { doadorId } } }), 0)
    for (const path of ['/agendamentos', '/api/agendamentos']) {
      const response = await fetch(`http://127.0.0.1:${address.port}${path}`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ campanhaId }) })
      assert.equal(response.status, 201)
      const body = await response.json() as { agendamento: { doacaoId: string; doadorId: string; status: string } }
      assert.equal(body.agendamento.doadorId, donorId)
      assert.equal(body.agendamento.status, 'PENDENTE')
      const donation = await prisma.doacao.findUnique({ where: { id: body.agendamento.doacaoId }, include: { agendamento: true } })
      assert.equal(donation?.doadorId, donorId)
      assert.equal(donation?.efetivadaEm, null)
      assert.equal(donation?.agendamento?.status, 'PENDENTE')
    }
  } finally {
    if (server) await new Promise<void>((resolve) => server!.close(() => resolve()))
    await prisma.agendamento.deleteMany({ where: { doacao: { doadorId } } })
    await prisma.doacao.deleteMany({ where: { doadorId } })
    await prisma.campanha.deleteMany({ where: { id: campaignId } })
    await prisma.usuario.deleteMany({ where: { id: { in: [adminId, donorId] } } })
  }
})
