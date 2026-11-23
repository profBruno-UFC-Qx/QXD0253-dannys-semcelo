import { createHash, randomUUID } from 'node:crypto'
import { Prisma } from '../generated/prisma-client/client.ts'
import { prisma } from '../database/prisma.js'

export class IdempotencyValidationError extends Error {}
export class IdempotencyConflictError extends Error {}

type Transaction = Parameters<Parameters<typeof prisma.$transaction>[0]>[0]

export function canonicalJson(input: unknown): string {
  return JSON.stringify(input, (_key, value: unknown) => {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0))
    }
    return value
  }) ?? 'null'
}

export async function withIdempotency<T>(
  actorId: string,
  operation: string,
  key: string | undefined,
  input: unknown,
  execute: (transaction: Transaction) => Promise<T>,
): Promise<T> {
  if (!key) return prisma.$transaction(execute)
  if (!/^[A-Za-z0-9._:-]{8,120}$/.test(key)) throw new IdempotencyValidationError('Idempotency-Key deve conter de 8 a 120 caracteres seguros.')
  const hash = createHash('sha256').update(canonicalJson(input)).digest('hex')
  const legacyHash = createHash('sha256').update(JSON.stringify(input)).digest('hex')
  return prisma.$transaction(async (transaction) => {
    await transaction.$executeRaw(Prisma.sql`
      DELETE FROM idempotency_record
      WHERE actor_id = ${actorId}::uuid AND operation = ${operation} AND key = ${key}
        AND created_at < NOW() - INTERVAL '7 days'
    `)
    await transaction.$executeRaw(Prisma.sql`
      INSERT INTO idempotency_record (id, actor_id, operation, key, request_hash, result)
      VALUES (${randomUUID()}::uuid, ${actorId}::uuid, ${operation}, ${key}, ${hash}, '{}'::jsonb)
      ON CONFLICT (actor_id, operation, key) DO NOTHING
    `)
    const records = await transaction.$queryRaw<Array<{ id: string; request_hash: string; result: unknown }>>(Prisma.sql`
      SELECT id, request_hash, result FROM idempotency_record
      WHERE actor_id = ${actorId}::uuid AND operation = ${operation} AND key = ${key}
      FOR UPDATE
    `)
    const record = records[0]
    if (record.request_hash !== hash && record.request_hash !== legacyHash) throw new IdempotencyConflictError('Chave de idempotência reutilizada com dados diferentes.')
    if (record.result && typeof record.result === 'object' && 'kind' in record.result) {
      return JSON.parse(JSON.stringify(record.result), (_field, value) =>
        typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value) ? new Date(value) : value) as T
    }
    const result = await execute(transaction)
    if (result && typeof result === 'object' && 'kind' in result && result.kind !== 'created') {
      await transaction.idempotencyRecord.delete({ where: { id: record.id } })
      return result
    }
    await transaction.idempotencyRecord.update({ where: { id: record.id }, data: { result: JSON.parse(JSON.stringify({ kind: 'value', value: result })) } })
    return result
  }).then((result) => {
    if (result && typeof result === 'object' && 'kind' in result && result.kind === 'value' && 'value' in result) return result.value as T
    return result as T
  })
}
