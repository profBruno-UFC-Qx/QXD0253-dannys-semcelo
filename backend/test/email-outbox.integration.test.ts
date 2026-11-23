import assert from 'node:assert/strict'
import { createCipheriv, createHash, randomBytes, randomUUID } from 'node:crypto'
import { readFile, rm } from 'node:fs/promises'
import { test } from 'node:test'

const databaseUrl = process.env.TEST_DATABASE_URL

test('outbox leases messages, retries failures and cleans old terminal rows', {
  skip: databaseUrl ? false : 'Configure TEST_DATABASE_URL para habilitar integração.',
}, async () => {
  assert.ok(databaseUrl)
  assert.match(decodeURIComponent(new URL(databaseUrl).pathname.slice(1)), /(?:^|[-_])test$/i)
  process.env.DATABASE_URL = databaseUrl
  process.env.JWT_SECRET ??= 'outbox-integration-secret-at-least-32-bytes'
  process.env.OUTBOX_ENCRYPTION_KEY = 'dedicated-outbox-integration-secret-at-least-32-bytes'
  process.env.NODE_ENV = 'test'
  const marker = randomUUID()
  const file = `/tmp/conecta-outbox-${marker}.log`
  process.env.DEV_EMAIL_FILE = file
  const [{ prisma }, { processEmailOutbox, encryptMessage, decryptMessage, cleanupEmailOutbox }] = await Promise.all([
    import('../src/database/prisma.js'), import('../src/services/email-outbox.service.js'),
  ])
  const deliveredId = randomUUID(), failedId = randomUUID()
  try {
    const legacySecret = process.env.JWT_SECRET
    assert.ok(legacySecret)
    const legacyMessage = { kind: 'PASSWORD_CHANGED' as const, email: 'legacy@example.test' }
    const legacyIv = randomBytes(12)
    const legacyCipher = createCipheriv('aes-256-gcm', createHash('sha256').update(legacySecret).digest(), legacyIv)
    const legacyCiphertext = Buffer.concat([legacyCipher.update(JSON.stringify(legacyMessage), 'utf8'), legacyCipher.final()])
    const legacyPayload = [legacyIv, legacyCipher.getAuthTag(), legacyCiphertext].map((part) => part.toString('base64url')).join('.')
    assert.deepEqual(decryptMessage(legacyPayload), legacyMessage)
    assert.deepEqual(decryptMessage(encryptMessage(legacyMessage)), legacyMessage)

    await prisma.emailOutbox.create({ data: {
      id: deliveredId, kind: 'VERIFY_EMAIL',
      payload: encryptMessage({ kind: 'VERIFY_EMAIL', email: 'outbox@example.test', url: `https://example.test/confirmar?token=${marker}` }),
      createdAt: new Date('2020-01-01T00:00:00Z'),
      availableAt: new Date('2020-01-01T00:00:00Z'),
      leaseToken: randomUUID(), leaseUntil: new Date(Date.now() + 60_000),
    } })
    await processEmailOutbox()
    assert.equal((await prisma.emailOutbox.findUniqueOrThrow({ where: { id: deliveredId } })).sentAt, null)
    await prisma.emailOutbox.update({ where: { id: deliveredId }, data: { leaseUntil: new Date(Date.now() - 60_000) } })
    await processEmailOutbox()
    assert.ok((await prisma.emailOutbox.findUniqueOrThrow({ where: { id: deliveredId } })).sentAt)
    assert.match(await readFile(file, 'utf8'), new RegExp(marker))

    await prisma.emailOutbox.create({ data: {
      id: failedId, kind: 'VERIFY_EMAIL', payload: 'corrupted',
      createdAt: new Date('2020-01-01T00:00:01Z'),
      availableAt: new Date('2020-01-01T00:00:01Z'),
    } })
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      await processEmailOutbox()
      const row = await prisma.emailOutbox.findUniqueOrThrow({ where: { id: failedId } })
      assert.equal(row.attempts, attempt)
      assert.equal(Boolean(row.failedAt), attempt === 5)
      assert.equal(row.leaseToken, null)
      if (attempt < 5) await prisma.emailOutbox.update({ where: { id: failedId }, data: { availableAt: new Date(Date.now() - 1) } })
    }
    await prisma.emailOutbox.update({ where: { id: failedId }, data: { failedAt: new Date('2020-01-02T00:00:00Z') } })
    await cleanupEmailOutbox()
    assert.equal(await prisma.emailOutbox.findUnique({ where: { id: failedId } }), null)
  } finally {
    await prisma.emailOutbox.deleteMany({ where: { id: { in: [deliveredId, failedId] } } })
    await prisma.$disconnect()
    await rm(file, { force: true })
  }
})
