import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { defineConfig } from 'cypress'
import {
  clearIssueStore,
  loadIssueStore,
  recordIssueToStore,
  updateRunSummary,
  writeIssuesMarkdownReport,
  type RecordedIssueInput,
} from './cypress/support/issue-reporter'

const frontendRoot = process.cwd()
const repoRoot = path.resolve(frontendRoot, '..')
const backendRoot = path.resolve(repoRoot, 'backend')
const issuesJsonPath = path.resolve(frontendRoot, 'cypress/reports/e2e-issues.json')
const issuesMarkdownPath = path.resolve(repoRoot, 'docs/e2e-problemas-encontrados.md')

const e2eDatabaseUrl =
  process.env.E2E_DATABASE_URL ??
  'postgresql://ong:ong_dev_password@127.0.0.1:5433/ong_e2e'
const devEmailFile =
  process.env.DEV_EMAIL_FILE ?? '/tmp/conecta-sertao-e2e-emails.log'

function runBackendDbHelper(command: 'reset-and-seed' | 'reconcile'): unknown {
  const output = execFileSync(
    process.execPath,
    ['--import', 'tsx', 'src/scripts/e2e-db-helper.ts', command],
    {
      cwd: backendRoot,
      env: {
        ...process.env,
        NODE_ENV: 'development',
        DATABASE_URL: e2eDatabaseUrl,
        SEED_TEST_DATA: '1',
      },
      encoding: 'utf8',
    },
  )
  const lines = output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  const lastJsonLine = [...lines].reverse().find((line) => line.startsWith('{'))
  return lastJsonLine ? JSON.parse(lastJsonLine) : { ok: true }
}

function parseEmailLinkFromLog(
  content: string,
  to: string,
  pathIncludes: string,
): string | null {
  const blocks = content.split(/^(?=Para:\s)/m)
  const normalizedTo = to.trim().toLowerCase()
  const matches: string[] = []

  for (const block of blocks) {
    const toMatch = /^Para:\s*(.+)$/im.exec(block)
    if (!toMatch || toMatch[1]!.trim().toLowerCase() !== normalizedTo) continue
    const urls = block.match(/https?:\/\/[^\s<>"]+/g) ?? []
    for (const url of urls) {
      if (url.includes(pathIncludes)) {
        matches.push(url)
      }
    }
  }

  return matches.length > 0 ? matches[matches.length - 1]! : null
}

async function waitForEmailLink(options: {
  to: string
  pathIncludes: string
  timeoutMs?: number
}): Promise<string> {
  const timeoutMs = options.timeoutMs ?? 25_000
  const deadline = Date.now() + timeoutMs

  while (Date.now() < deadline) {
    if (fs.existsSync(devEmailFile)) {
      const content = fs.readFileSync(devEmailFile, 'utf8')
      const link = parseEmailLinkFromLog(content, options.to, options.pathIncludes)
      if (link) return link
    }
    await new Promise((resolve) => setTimeout(resolve, 400))
  }

  const snapshot = fs.existsSync(devEmailFile)
    ? fs.readFileSync(devEmailFile, 'utf8').slice(-800)
    : '(arquivo de e-mail inexistente)'
  throw new Error(
    `Link "${options.pathIncludes}" para "${options.to}" não encontrado em ${devEmailFile} após ${timeoutMs}ms.\nTrecho final:\n${snapshot}`,
  )
}

export default defineConfig({
  e2e: {
    baseUrl: process.env.CYPRESS_BASE_URL ?? 'http://localhost:5173',
    specPattern: 'cypress/e2e/**/*.cy.ts',
    supportFile: 'cypress/support/e2e.ts',
    viewportWidth: 1280,
    viewportHeight: 800,
    defaultCommandTimeout: 10_000,
    requestTimeout: 15_000,
    responseTimeout: 20_000,
    video: false,
    screenshotOnRunFailure: true,
    screenshotsFolder: 'cypress/screenshots',
    downloadsFolder: 'cypress/downloads',
    expose: {
      apiUrl: process.env.CYPRESS_API_URL ?? 'http://127.0.0.1:3100',
      e2eMode: process.env.CYPRESS_E2E_MODE ?? 'mocked',
    },
    setupNodeEvents(on, config) {
      if (process.env.E2E_RESET_REPORT === '1') {
        clearIssueStore(issuesJsonPath)
      }

      on('task', {
        'db:resetAndSeed'() {
          return runBackendDbHelper('reset-and-seed')
        },
        'db:reconcile'() {
          return runBackendDbHelper('reconcile')
        },
        'email:clear'() {
          if (fs.existsSync(devEmailFile)) {
            fs.writeFileSync(devEmailFile, '', 'utf8')
          }
          return null
        },
        'email:waitForLink'(options: { to: string; pathIncludes: string; timeoutMs?: number }) {
          return waitForEmailLink(options)
        },
        'issues:record'(issue: RecordedIssueInput) {
          const saved = recordIssueToStore(issuesJsonPath, issue)
          writeIssuesMarkdownReport(issuesJsonPath, issuesMarkdownPath)
          return saved
        },
        'issues:list'() {
          return loadIssueStore(issuesJsonPath)
        },
      })

      on('after:spec', (spec, results) => {
        if (!results || !Array.isArray(results.tests)) return
        const screenshotsByAttempt = new Map<string, string>()
        for (const shot of results.screenshots ?? []) {
          if (shot.path) {
            screenshotsByAttempt.set(shot.name || shot.path, path.relative(repoRoot, shot.path))
          }
        }
        const store = loadIssueStore(issuesJsonPath)
        for (const test of results.tests) {
          if (test.state !== 'failed') continue
          const fullTitle = test.title.join(' > ')
          const matchedShot = (results.screenshots ?? []).find((shot) =>
            shot.path?.includes(test.title[test.title.length - 1]?.slice(0, 24) ?? ''),
          )
          const existingForTest = store.issues.find(
            (item) => item.spec === spec.relative && item.testTitle === fullTitle,
          )
          if (existingForTest) {
            if (matchedShot?.path) {
              recordIssueToStore(issuesJsonPath, {
                ...existingForTest,
                screenshot: path.relative(repoRoot, matchedShot.path),
              })
            }
            continue
          }
          recordIssueToStore(issuesJsonPath, {
            signature: `failure::${spec.relative}::${fullTitle}`,
            severity: 'ALTO',
            category: 'ERRO_EXECUCAO',
            spec: spec.relative,
            testTitle: fullTitle,
            summary: `Falha no teste E2E: ${test.title[test.title.length - 1] ?? fullTitle}`,
            expected: 'Todas as asserções do cenário devem passar sem erro.',
            observed: test.displayError?.split('\n')[0] ?? 'Falha durante execução Cypress.',
            evidence: test.displayError ?? undefined,
            screenshot: matchedShot?.path ? path.relative(repoRoot, matchedShot.path) : undefined,
          })
        }
        writeIssuesMarkdownReport(issuesJsonPath, issuesMarkdownPath)
      })

      on('after:run', (results) => {
        if (results && 'totalTests' in results) {
          updateRunSummary(issuesJsonPath, {
            totalTests: results.totalTests,
            totalPassed: results.totalPassed,
            totalFailed: results.totalFailed,
            totalSkipped: results.totalSkipped,
            durationMs: results.totalDuration,
          })
        }
        writeIssuesMarkdownReport(issuesJsonPath, issuesMarkdownPath)
      })

      return config
    },
  },
})
