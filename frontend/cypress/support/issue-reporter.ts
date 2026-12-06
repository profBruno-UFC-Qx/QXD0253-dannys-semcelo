import fs from 'node:fs'
import path from 'node:path'

export type IssueSeverity = 'CRITICO' | 'ALTO' | 'MEDIO' | 'BAIXO'

export type IssueCategory =
  | 'BUG_FUNCIONAL'
  | 'CONTRATO_API'
  | 'SEGURANCA_RBAC'
  | 'INTEGRIDADE_DADOS'
  | 'UX_VALIDACAO'
  | 'ACESSIBILIDADE_VISUAL'
  | 'CONCORRENCIA_IDEMPOTENCIA'
  | 'ERRO_EXECUCAO'

export type IssueStatus = 'ABERTO' | 'CORRIGIDO'

export interface RecordedIssueInput {
  signature?: string
  severity: IssueSeverity
  category: IssueCategory
  caseId?: string
  spec: string
  testTitle: string
  profile?: string
  routeOrEndpoint?: string
  summary: string
  expected: string
  observed: string
  evidence?: string
  suspectedFiles?: string[]
  screenshot?: string
  status?: IssueStatus
}

export interface RecordedIssue extends RecordedIssueInput {
  id: string
  signature: string
  status: IssueStatus
  recordedAt: string
}

export interface IssueStorePayload {
  updatedAt: string
  runSummary?: {
    totalTests: number
    totalPassed: number
    totalFailed: number
    totalSkipped: number
    durationMs: number
  }
  issues: RecordedIssue[]
}

const SEVERITY_ORDER: Record<IssueSeverity, number> = {
  CRITICO: 0,
  ALTO: 1,
  MEDIO: 2,
  BAIXO: 3,
}

const SEVERITY_LABELS: Record<IssueSeverity, string> = {
  CRITICO: 'CRÍTICO',
  ALTO: 'ALTO',
  MEDIO: 'MÉDIO',
  BAIXO: 'BAIXO',
}

function ensureDir(filePath: string): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
}

export function loadIssueStore(jsonPath: string): IssueStorePayload {
  if (!fs.existsSync(jsonPath)) {
    return { updatedAt: new Date().toISOString(), issues: [] }
  }
  try {
    const raw = JSON.parse(fs.readFileSync(jsonPath, 'utf8')) as IssueStorePayload
    if (!Array.isArray(raw.issues)) {
      return { updatedAt: new Date().toISOString(), issues: [] }
    }
    return raw
  } catch {
    return { updatedAt: new Date().toISOString(), issues: [] }
  }
}

export function clearIssueStore(jsonPath: string): void {
  ensureDir(jsonPath)
  const empty: IssueStorePayload = {
    updatedAt: new Date().toISOString(),
    issues: [],
  }
  fs.writeFileSync(jsonPath, JSON.stringify(empty, null, 2) + '\n', 'utf8')
}

function computeSignature(input: RecordedIssueInput): string {
  if (input.signature && input.signature.trim().length > 0) {
    return input.signature.trim()
  }
  return `${input.spec}::${input.testTitle}::${input.category}`.toLowerCase()
}

export function recordIssueToStore(
  jsonPath: string,
  input: RecordedIssueInput,
): RecordedIssue {
  ensureDir(jsonPath)
  const store = loadIssueStore(jsonPath)
  const signature = computeSignature(input)
  const now = new Date().toISOString()

  const existingIndex = store.issues.findIndex((item) => item.signature === signature)
  if (existingIndex >= 0) {
    const current = store.issues[existingIndex]!
    const updated: RecordedIssue = {
      ...current,
      ...input,
      id: current.id,
      signature,
      status: input.status ?? current.status,
      screenshot: input.screenshot ?? current.screenshot,
      suspectedFiles: input.suspectedFiles ?? current.suspectedFiles,
      recordedAt: now,
    }
    store.issues[existingIndex] = updated
    store.updatedAt = now
    fs.writeFileSync(jsonPath, JSON.stringify(store, null, 2) + '\n', 'utf8')
    return updated
  }

  const nextNumber = store.issues.length + 1
  const created: RecordedIssue = {
    ...input,
    id: `E2E-${String(nextNumber).padStart(3, '0')}`,
    signature,
    status: input.status ?? 'ABERTO',
    recordedAt: now,
  }
  store.issues.push(created)
  store.updatedAt = now
  fs.writeFileSync(jsonPath, JSON.stringify(store, null, 2) + '\n', 'utf8')
  return created
}

export function updateRunSummary(
  jsonPath: string,
  runSummary: NonNullable<IssueStorePayload['runSummary']>,
): IssueStorePayload {
  ensureDir(jsonPath)
  const store = loadIssueStore(jsonPath)
  store.runSummary = runSummary
  store.updatedAt = new Date().toISOString()
  fs.writeFileSync(jsonPath, JSON.stringify(store, null, 2) + '\n', 'utf8')
  return store
}

function escapeCell(value: string): string {
  return value.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim()
}

export function renderIssuesMarkdown(store: IssueStorePayload): string {
  const sorted = [...store.issues].sort((a, b) => {
    if (a.status !== b.status) return a.status === 'ABERTO' ? -1 : 1
    const sevDiff = SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]
    if (sevDiff !== 0) return sevDiff
    return a.id.localeCompare(b.id)
  })

  const openCount = sorted.filter((i) => i.status === 'ABERTO').length
  const fixedCount = sorted.filter((i) => i.status === 'CORRIGIDO').length
  const countsBySev = {
    CRITICO: sorted.filter((i) => i.severity === 'CRITICO').length,
    ALTO: sorted.filter((i) => i.severity === 'ALTO').length,
    MEDIO: sorted.filter((i) => i.severity === 'MEDIO').length,
    BAIXO: sorted.filter((i) => i.severity === 'BAIXO').length,
  }

  const lines: string[] = [
    '# Problemas, Bugs e Inconsistências Encontrados na Suíte E2E — Conecta Sertão',
    '',
    `> Relatório gerado e atualizado automaticamente pela suíte Cypress em \`${store.updatedAt}\`.`,
    '',
    '## Resumo Executivo',
    '',
    `- **Total de registros:** ${sorted.length} (**${openCount}** abertos · **${fixedCount}** corrigidos)`,
    `- **Por severidade:** ${countsBySev.CRITICO} Crítico · ${countsBySev.ALTO} Alto · ${countsBySev.MEDIO} Médio · ${countsBySev.BAIXO} Baixo`,
  ]

  if (store.runSummary) {
    lines.push(
      `- **Última execução Cypress:** ${store.runSummary.totalTests} testes (${store.runSummary.totalPassed} aprovados, ${store.runSummary.totalFailed} falhos, ${store.runSummary.totalSkipped} pulados) em ${(store.runSummary.durationMs / 1000).toFixed(1)}s`,
    )
  }

  lines.push('')

  if (sorted.length === 0) {
    lines.push('Nenhum problema registrado nesta execução.')
    lines.push('')
    return lines.join('\n')
  }

  lines.push(
    '## Tabela Resumo',
    '',
    '| ID | Status | Severidade | Categoria | Caso / Spec | Rota / Endpoint | Resumo |',
    '|---|---|---|---|---|---|---|',
  )

  for (const issue of sorted) {
    const origin = issue.caseId ? `${issue.caseId} (\`${issue.spec}\`)` : `\`${issue.spec}\``
    lines.push(
      `| ${issue.id} | ${issue.status} | ${SEVERITY_LABELS[issue.severity]} | \`${issue.category}\` | ${escapeCell(origin)} | ${escapeCell(issue.routeOrEndpoint ?? '—')} | ${escapeCell(issue.summary)} |`,
    )
  }

  lines.push('', '## Detalhamento dos Problemas', '')

  for (const issue of sorted) {
    lines.push(`### ${issue.id} — ${issue.summary}`)
    lines.push('')
    lines.push(`- **Status:** ${issue.status}`)
    lines.push(`- **Severidade:** ${SEVERITY_LABELS[issue.severity]}`)
    lines.push(`- **Categoria:** \`${issue.category}\``)
    if (issue.caseId) lines.push(`- **Caso de referência:** ${issue.caseId}`)
    lines.push(`- **Spec / Teste:** \`${issue.spec}\` — ${issue.testTitle}`)
    if (issue.profile) lines.push(`- **Perfil:** ${issue.profile}`)
    if (issue.routeOrEndpoint) lines.push(`- **Rota / Endpoint:** \`${issue.routeOrEndpoint}\``)
    lines.push(`- **Esperado:** ${issue.expected}`)
    lines.push(`- **Observado:** ${issue.observed}`)
    if (issue.suspectedFiles && issue.suspectedFiles.length > 0) {
      lines.push(`- **Arquivos relacionados:** ${issue.suspectedFiles.map((f) => `\`${f}\``).join(', ')}`)
    }
    if (issue.screenshot) {
      lines.push(`- **Screenshot:** \`${issue.screenshot}\``)
    }
    if (issue.evidence) {
      lines.push('- **Evidência:**')
      lines.push('```text')
      lines.push(issue.evidence.trim())
      lines.push('```')
    }
    lines.push(`- **Registrado em:** \`${issue.recordedAt}\``)
    lines.push('')
  }

  return lines.join('\n')
}

export function writeIssuesMarkdownReport(jsonPath: string, markdownPath: string): void {
  ensureDir(markdownPath)
  const store = loadIssueStore(jsonPath)
  const content = renderIssuesMarkdown(store)
  fs.writeFileSync(markdownPath, content, 'utf8')
}
