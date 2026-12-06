/**
 * Isolated E2E database helper (reset-and-seed + SQL reconciliation).
 * Strictly refuses production environments and any database whose name does
 * not end with `_e2e` or `_test`.
 */
import 'dotenv/config'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '../generated/prisma-client/client.ts'

function assertDisposableE2eDatabase(connectionString: string): string {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('e2e-db-helper não pode ser executado com NODE_ENV=production.')
  }
  const parsed = new URL(connectionString)
  const dbName = parsed.pathname.replace(/^\//, '')
  if (!dbName || (!dbName.endsWith('_e2e') && !dbName.endsWith('_test'))) {
    throw new Error(
      `Banco "${dbName}" recusado pelo e2e-db-helper. Use um banco descartável terminado em _e2e ou _test.`,
    )
  }
  return dbName
}

const databaseUrl = process.env.DATABASE_URL
if (!databaseUrl) {
  throw new Error('DATABASE_URL não foi definida.')
}
assertDisposableE2eDatabase(databaseUrl)

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: databaseUrl, options: '-c timezone=UTC' }),
})

const currentDir = path.dirname(fileURLToPath(import.meta.url))
const backendRoot = path.resolve(currentDir, '../..')

async function resetAndSeed(): Promise<void> {
  await prisma.$executeRawUnsafe(`
    TRUNCATE TABLE
      auditoria_usuario,
      auditoria_campanha,
      email_outbox,
      idempotency_record,
      redefinicao_senha_pendente,
      verificacao_email_pendente,
      movimentacao_estoque,
      agendamento,
      doacao_item,
      doacao,
      campanha_item,
      campanha,
      item,
      categoria,
      usuario,
      endereco
    RESTART IDENTITY CASCADE
  `)

  execFileSync(
    process.execPath,
    ['--import', 'tsx', 'src/scripts/seed-manual-tests.ts'],
    {
      cwd: backendRoot,
      env: {
        ...process.env,
        NODE_ENV: 'development',
        SEED_TEST_DATA: '1',
        DATABASE_URL: databaseUrl,
      },
      stdio: 'pipe',
    },
  )
}

async function reconcile(): Promise<void> {
  const stockMismatches = await prisma.$queryRaw<
    Array<{ nome: string; quantidade_atual: string; saldo_calculado: string }>
  >`
    SELECT i.nome,
           i.quantidade_atual::text AS quantidade_atual,
           COALESCE(SUM(CASE WHEN m.tipo = 'ENTRADA' THEN m.quantidade ELSE -m.quantidade END), 0)::text AS saldo_calculado
    FROM item i
    LEFT JOIN movimentacao_estoque m ON m.item_id = i.id
    GROUP BY i.id
    HAVING i.quantidade_atual <> COALESCE(
      SUM(CASE WHEN m.tipo = 'ENTRADA' THEN m.quantidade ELSE -m.quantidade END), 0
    )
  `

  const statusInconsistencies = await prisma.$queryRaw<
    Array<{ id: string; status: string; status_doacao: string }>
  >`
    SELECT a.id::text AS id, a.status, d.status AS status_doacao
    FROM agendamento a
    JOIN doacao d ON d.id = a.doacao_id
    WHERE (a.status = 'CONCLUIDO' AND d.status <> 'EFETIVADA')
       OR (a.status IN ('CANCELADO', 'RECUSADO') AND d.status <> 'CANCELADA')
       OR (a.status IN ('PENDENTE', 'CONFIRMADO', 'EM_ROTA', 'COLETADO') AND d.status <> 'PENDENTE')
  `

  const campaignReceipts = await prisma.$queryRaw<
    Array<{ titulo: string; nome: string; recebido: string }>
  >`
    SELECT c.titulo, i.nome, SUM(di.quantidade_recebida)::text AS recebido
    FROM campanha c
    JOIN doacao d ON d.campanha_id = c.id AND d.status = 'EFETIVADA'
    JOIN doacao_item di ON di.doacao_id = d.id
    JOIN item i ON i.id = di.item_id
    WHERE c.titulo LIKE '[QA]%'
    GROUP BY c.titulo, i.nome
    ORDER BY c.titulo, i.nome
  `

  const failedOutbox = await prisma.$queryRaw<
    Array<{ id: string; kind: string; attempts: number }>
  >`
    SELECT id::text AS id, kind, attempts
    FROM email_outbox
    WHERE failed_at IS NOT NULL
  `

  const orphanAddresses = await prisma.$queryRaw<Array<{ id: string }>>`
    SELECT e.id::text AS id
    FROM endereco e
    LEFT JOIN usuario u ON u.endereco_id = e.id
    LEFT JOIN agendamento a ON a.endereco_id = e.id
    WHERE u.id IS NULL AND a.id IS NULL
  `

  const userAuditCountRows = await prisma.$queryRaw<Array<{ total: string }>>`
    SELECT COUNT(*)::text AS total FROM auditoria_usuario
  `

  console.log(
    JSON.stringify({
      ok:
        stockMismatches.length === 0 &&
        statusInconsistencies.length === 0 &&
        failedOutbox.length === 0,
      stockMismatches,
      statusInconsistencies,
      campaignReceipts,
      failedOutbox,
      orphanAddressCount: orphanAddresses.length,
      orphanAddressIds: orphanAddresses.map((row) => row.id),
      userAuditCount: Number(userAuditCountRows[0]?.total ?? '0'),
    }),
  )
}

const command = process.argv[2]

async function main() {
  if (command === 'reset-and-seed') {
    await resetAndSeed()
    console.log(JSON.stringify({ ok: true, action: 'reset-and-seed' }))
    return
  }
  if (command === 'reconcile') {
    await reconcile()
    return
  }
  throw new Error(`Comando inválido: ${command ?? '(vazio)'}. Use reset-and-seed ou reconcile.`)
}

try {
  await main()
} finally {
  await prisma.$disconnect()
}
