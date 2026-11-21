import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'
import { env } from '../config/env.js'
import { prisma } from '../database/prisma.js'
import { sendEmailChangedNotice, sendPasswordResetEmail, sendPasswordResetNotice, sendVerificationEmail } from './email.service.js'

type Message =
  | { kind: 'VERIFY_EMAIL'; email: string; url: string }
  | { kind: 'EMAIL_CHANGED'; previousEmail: string; email: string }
  | { kind: 'RESET_PASSWORD'; email: string; url: string }
  | { kind: 'PASSWORD_CHANGED'; email: string }

const key = createHash('sha256').update(env.jwtSecret).digest()

export function encryptMessage(message: Message): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(message), 'utf8'), cipher.final()])
  return [iv, cipher.getAuthTag(), ciphertext].map((part) => part.toString('base64url')).join('.')
}

export function decryptMessage(payload: string): Message {
  const [iv, tag, ciphertext] = payload.split('.').map((part) => Buffer.from(part, 'base64url'))
  const decipher = createDecipheriv('aes-256-gcm', key, iv)
  decipher.setAuthTag(tag)
  return JSON.parse(Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8')) as Message
}

async function deliver(message: Message): Promise<void> {
  switch (message.kind) {
    case 'VERIFY_EMAIL': return sendVerificationEmail(message.email, message.url)
    case 'EMAIL_CHANGED': return sendEmailChangedNotice(message.previousEmail, message.email)
    case 'RESET_PASSWORD': return sendPasswordResetEmail(message.email, message.url)
    case 'PASSWORD_CHANGED': return sendPasswordResetNotice(message.email)
  }
}

export async function processEmailOutbox(): Promise<void> {
  await prisma.$transaction(async (transaction) => {
    const rows = await transaction.$queryRaw<Array<{ id: string; payload: string; attempts: number }>>`
      SELECT id, payload, attempts FROM email_outbox
      WHERE sent_at IS NULL AND failed_at IS NULL AND available_at <= NOW()
      ORDER BY created_at ASC LIMIT 1 FOR UPDATE SKIP LOCKED
    `
    const row = rows[0]
    if (!row) return
    try {
      await deliver(decryptMessage(row.payload))
      await transaction.emailOutbox.update({ where: { id: row.id }, data: { sentAt: new Date() } })
    } catch (error) {
      const attempts = row.attempts + 1
      await transaction.emailOutbox.update({
        where: { id: row.id },
        data: {
          attempts,
          ...(attempts >= 5
            ? { failedAt: new Date() }
            : { availableAt: new Date(Date.now() + Math.min(60_000 * 2 ** attempts, 3_600_000)) }),
        },
      })
      console.error(JSON.stringify({ event: 'email_delivery_failed', id: row.id, attempts, errorType: error instanceof Error ? error.name : 'unknown' }))
    }
  }, { timeout: 20_000 })
}

export function startEmailOutboxWorker(): () => void {
  const timer = setInterval(() => {
    void processEmailOutbox().catch((error) => console.error(JSON.stringify({ event: 'email_worker_failed', errorType: error instanceof Error ? error.name : 'unknown' })))
  }, 5000)
  timer.unref()
  const cleanup = setInterval(() => {
    const expired = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
    void prisma.idempotencyRecord.deleteMany({ where: { createdAt: { lt: expired } } }).catch(() => {})
    void prisma.emailOutbox.deleteMany({ where: { sentAt: { lt: expired } } }).catch(() => {})
  }, 24 * 60 * 60 * 1000)
  cleanup.unref()
  return () => { clearInterval(timer); clearInterval(cleanup) }
}
