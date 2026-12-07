import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from 'node:crypto'
import { env } from '../config/env.js'
import { prisma } from '../database/prisma.js'
import { sendEmailChangedNotice, sendPasswordResetEmail, sendPasswordResetNotice, sendUserInviteEmail, sendVerificationEmail } from './email.service.js'

type Message =
  | { kind: 'VERIFY_EMAIL'; email: string; url: string }
  | { kind: 'EMAIL_CHANGED'; previousEmail: string; email: string }
  | { kind: 'RESET_PASSWORD'; email: string; url: string }
  | { kind: 'PASSWORD_CHANGED'; email: string }
  | { kind: 'USER_INVITE'; email: string; name: string; roleLabel: string; url: string }

const key = createHash('sha256').update(env.outboxEncryptionSecret ?? env.jwtSecret).digest()
const legacyKey = createHash('sha256').update(env.jwtSecret).digest()

export function encryptMessage(message: Message): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(message), 'utf8'), cipher.final()])
  return [iv, cipher.getAuthTag(), ciphertext].map((part) => part.toString('base64url')).join('.')
}

export function decryptMessage(payload: string): Message {
  const [iv, tag, ciphertext] = payload.split('.').map((part) => Buffer.from(part, 'base64url'))
  for (const candidate of key.equals(legacyKey) ? [key] : [key, legacyKey]) {
    try {
      const decipher = createDecipheriv('aes-256-gcm', candidate, iv)
      decipher.setAuthTag(tag)
      return JSON.parse(Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8')) as Message
    } catch { /* Older queued messages may still use the JWT-derived key. */ }
  }
  throw new Error('Mensagem da outbox inválida ou chave de criptografia incorreta.')
}

async function deliver(message: Message): Promise<void> {
  switch (message.kind) {
    case 'VERIFY_EMAIL': return sendVerificationEmail(message.email, message.url)
    case 'EMAIL_CHANGED': return sendEmailChangedNotice(message.previousEmail, message.email)
    case 'RESET_PASSWORD': return sendPasswordResetEmail(message.email, message.url)
    case 'PASSWORD_CHANGED': return sendPasswordResetNotice(message.email)
    case 'USER_INVITE': return sendUserInviteEmail(message.email, message.name, message.roleLabel, message.url)
  }
}

export async function processEmailOutbox(): Promise<void> {
  const leaseToken = randomUUID()
  const rows = await prisma.$queryRaw<Array<{ id: string; payload: string; attempts: number }>>`
    UPDATE email_outbox AS target
    SET lease_token = ${leaseToken}::uuid, lease_until = NOW() + INTERVAL '30 seconds'
    WHERE target.id = (
      SELECT id FROM email_outbox
      WHERE sent_at IS NULL AND failed_at IS NULL AND available_at <= NOW()
        AND (lease_until IS NULL OR lease_until <= NOW())
      ORDER BY created_at ASC LIMIT 1 FOR UPDATE SKIP LOCKED
    )
    RETURNING target.id, target.payload, target.attempts
  `
  const row = rows[0]
  if (!row) return
  try {
    await deliver(decryptMessage(row.payload))
    await prisma.emailOutbox.updateMany({ where: { id: row.id, leaseToken }, data: { sentAt: new Date(), leaseToken: null, leaseUntil: null } })
  } catch (error) {
    const attempts = row.attempts + 1
    await prisma.emailOutbox.updateMany({
      where: { id: row.id, leaseToken },
      data: {
        attempts,
        leaseToken: null,
        leaseUntil: null,
        ...(attempts >= 5
          ? { failedAt: new Date() }
          : { availableAt: new Date(Date.now() + Math.min(60_000 * 2 ** attempts, 3_600_000)) }),
      },
    })
    console.error(JSON.stringify({ event: 'email_delivery_failed', id: row.id, attempts, errorType: error instanceof Error ? error.name : 'unknown' }))
  }
}

export async function cleanupEmailOutbox(now = new Date()): Promise<void> {
  const expired = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)
  await prisma.idempotencyRecord.deleteMany({ where: { createdAt: { lt: expired } } })
  await prisma.emailOutbox.deleteMany({ where: { OR: [{ sentAt: { lt: expired } }, { failedAt: { lt: expired } }] } })
}

export function startEmailOutboxWorker(): () => void {
  let running = false
  const timer = setInterval(() => {
    if (running) return
    running = true
    void processEmailOutbox().catch((error) => console.error(JSON.stringify({ event: 'email_worker_failed', errorType: error instanceof Error ? error.name : 'unknown' }))).finally(() => { running = false })
  }, 5000)
  timer.unref()
  void cleanupEmailOutbox().catch((error) => console.error(JSON.stringify({ event: 'email_cleanup_failed', errorType: error instanceof Error ? error.name : 'unknown' })))
  const cleanup = setInterval(() => {
    void cleanupEmailOutbox().catch((error) => console.error(JSON.stringify({ event: 'email_cleanup_failed', errorType: error instanceof Error ? error.name : 'unknown' })))
  }, 24 * 60 * 60 * 1000)
  cleanup.unref()
  return () => { clearInterval(timer); clearInterval(cleanup) }
}
