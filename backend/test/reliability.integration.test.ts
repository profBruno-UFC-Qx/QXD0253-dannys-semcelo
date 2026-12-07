import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'

const databaseUrl = process.env.TEST_DATABASE_URL

test('idempotency and email outbox persist atomically', {
  skip: databaseUrl ? false : 'Configure TEST_DATABASE_URL para habilitar integração.',
}, async () => {
  assert.ok(databaseUrl)
  assert.match(decodeURIComponent(new URL(databaseUrl).pathname.slice(1)), /(?:^|[-_])test$/i)
  process.env.DATABASE_URL = databaseUrl
  process.env.JWT_SECRET ??= 'integration-test-secret-at-least-32-bytes'
  const [{ prisma }, { createSchedule }, { createInventoryMovement }, { saveEmailChange }, { savePasswordResetRequest }, { IdempotencyConflictError, withIdempotency }] = await Promise.all([
    import('../src/database/prisma.js'),
    import('../src/repositories/schedule.repository.js'),
    import('../src/repositories/inventory.repository.js'),
    import('../src/repositories/account.repository.js'),
    import('../src/repositories/password-reset.repository.js'),
    import('../src/repositories/idempotency.repository.js'),
  ])
  const userId = randomUUID(), adminId = randomUUID(), categoryId = randomUUID(), itemId = randomUUID(), campaignId = randomUUID()
  const suffix = randomUUID()
  try {
    await prisma.usuario.createMany({ data: [
      { id: userId, nome: 'Doador', email: `donor-${suffix}@example.test`, senhaHash: 'unused', papel: 'DOADOR' },
      { id: adminId, nome: 'Admin', email: `admin-${suffix}@example.test`, senhaHash: 'unused', papel: 'ADMINISTRADOR' },
    ] })
    await prisma.categoria.create({ data: { id: categoryId, nome: `Categoria ${suffix}` } })
    await prisma.item.create({ data: { id: itemId, nome: 'Item', unidadeMedida: 'unidade', categoriaId: categoryId } })
    await prisma.campanha.create({ data: { id: campaignId, administradorId: adminId, titulo: 'Teste', descricao: 'Teste', inicioEm: new Date('2020-01-01T00:00:00Z'), status: 'ATIVA', metas: { create: { itemId, quantidadeMeta: '100' } } } })

    const scheduleInput = { campanhaId: campaignId, dataColeta: '2099-01-01', turno: 'MANHA' as const, endereco: { rua: 'Rua Teste', bairro: 'Centro', cidade: 'Quixadá', uf: 'CE', cep: '63900000' }, itens: [{ itemId, quantidadePrevista: '2' }] }
    const first = await createSchedule(userId, scheduleInput, 'schedule-test-123')
    const repeated = await createSchedule(userId, scheduleInput, 'schedule-test-123')
    assert.equal(first.kind, 'created')
    assert.equal(repeated.kind, 'created')
    assert.equal(repeated.agendamento.id, first.agendamento.id)
    assert.equal(await prisma.doacao.count({ where: { doadorId: userId } }), 1)
    await assert.rejects(createSchedule(userId, { ...scheduleInput, itens: [{ itemId, quantidadePrevista: '3' }] }, 'schedule-test-123'), IdempotencyConflictError)

    let executions = 0
    const idempotencyOperation = 'canonical-json-test'
    const idempotencyKey = `canonical-${suffix}`
    const firstCanonical = await withIdempotency(userId, idempotencyOperation, idempotencyKey, { outer: { a: 1, b: 2 } }, async () => {
      executions += 1
      return { kind: 'created', result: 'first' }
    })
    const replayedCanonical = await withIdempotency(userId, idempotencyOperation, idempotencyKey, { outer: { b: 2, a: 1 } }, async () => {
      executions += 1
      return { kind: 'created', result: 'wrong' }
    })
    assert.deepEqual(replayedCanonical, firstCanonical)
    assert.equal(executions, 1)
    await prisma.idempotencyRecord.updateMany({ where: { actorId: userId, operation: idempotencyOperation, key: idempotencyKey }, data: { createdAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000) } })
    const refreshed = await withIdempotency(userId, idempotencyOperation, idempotencyKey, { outer: { a: 3 } }, async () => {
      executions += 1
      return { kind: 'created', result: 'new' }
    })
    assert.equal(refreshed.result, 'new')
    assert.equal(executions, 2)

    const movement = { itemId, responsibleId: adminId, type: 'ENTRADA' as const, quantity: '2.000', occurredAt: new Date(), note: null,
      idempotencyPayload: { itemId, type: 'ENTRADA', quantity: '2.000' } }
    const firstMovement = await createInventoryMovement(movement, 'movement-test-123')
    const repeatedMovement = await createInventoryMovement({ ...movement, occurredAt: new Date() }, 'movement-test-123')
    assert.equal(repeatedMovement.id, firstMovement.id)
    assert.equal(await prisma.movimentacaoEstoque.count({ where: { itemId } }), 1)
    assert.equal(String((await prisma.item.findUniqueOrThrow({ where: { id: itemId } })).quantidadeAtual), '2')

    const outboxIdsBefore = new Set((await prisma.emailOutbox.findMany({ select: { id: true } })).map((entry) => entry.id))
    await saveEmailChange({ userId, email: `new-${suffix}@example.test`, tokenHash: 'a'.repeat(64), expiresAt: new Date(Date.now() + 60_000), verificationUrl: 'https://example.test/confirmar?token=secret' })
    const queuedMessages = (await prisma.emailOutbox.findMany({ where: { kind: 'VERIFY_EMAIL' } })).filter((entry) => !outboxIdsBefore.has(entry.id))
    assert.equal(queuedMessages.length, 1)
    const payload = queuedMessages[0]?.payload
    assert.ok(payload)
    assert.equal(payload.includes('secret'), false)
    assert.equal(queuedMessages[0]?.accountId, userId)
    await saveEmailChange({ userId, email: `newer-${suffix}@example.test`, tokenHash: 'b'.repeat(64), expiresAt: new Date(Date.now() + 60_000), verificationUrl: 'https://example.test/confirmar?token=new-secret' })
    const pendingVerification = await prisma.emailOutbox.findMany({ where: { accountId: userId, kind: 'VERIFY_EMAIL', sentAt: null } })
    assert.equal(pendingVerification.length, 1)
    assert.notEqual(pendingVerification[0]?.id, queuedMessages[0]?.id)

    const resetRequestedAt = new Date()
    const resetBase = { userId, sessionVersion: 0, expiresAt: new Date(Date.now() + 60_000), email: `donor-${suffix}@example.test` }
    assert.equal(await savePasswordResetRequest({ ...resetBase, tokenHash: 'c'.repeat(64), requestedAt: resetRequestedAt, cooldownBefore: resetRequestedAt, resetUrl: 'https://example.test/reset?token=old' }), true)
    assert.equal(await savePasswordResetRequest({ ...resetBase, tokenHash: 'd'.repeat(64), requestedAt: new Date(resetRequestedAt.getTime() + 1), cooldownBefore: new Date(resetRequestedAt.getTime() + 1), resetUrl: 'https://example.test/reset?token=new' }), true)
    const pendingReset = await prisma.emailOutbox.findMany({ where: { accountId: userId, kind: 'RESET_PASSWORD', sentAt: null } })
    assert.equal(pendingReset.length, 1)
    assert.equal(await savePasswordResetRequest({ ...resetBase, tokenHash: 'e'.repeat(64), requestedAt: new Date(resetRequestedAt.getTime() + 2), cooldownBefore: new Date(resetRequestedAt.getTime() + 2) }), true)
    assert.equal(await prisma.emailOutbox.count({ where: { accountId: userId, kind: 'RESET_PASSWORD', sentAt: null } }), 0)
  } finally {
    await prisma.verificacaoEmailPendente.deleteMany({ where: { usuarioId: userId } })
    await prisma.redefinicaoSenhaPendente.deleteMany({ where: { usuarioId: userId } })
    await prisma.emailOutbox.deleteMany({ where: { accountId: userId } })
    await prisma.idempotencyRecord.deleteMany({ where: { actorId: { in: [userId, adminId] } } })
    await prisma.agendamento.deleteMany({ where: { doacao: { doadorId: userId } } })
    await prisma.doacaoItem.deleteMany({ where: { doacao: { doadorId: userId } } })
    await prisma.doacao.deleteMany({ where: { doadorId: userId } })
    await prisma.movimentacaoEstoque.deleteMany({ where: { itemId } })
    await prisma.campanha.deleteMany({ where: { id: campaignId } })
    await prisma.item.deleteMany({ where: { id: itemId } })
    await prisma.categoria.deleteMany({ where: { id: categoryId } })
    await prisma.usuario.deleteMany({ where: { id: { in: [userId, adminId] } } })
    await prisma.$disconnect()
  }
})
