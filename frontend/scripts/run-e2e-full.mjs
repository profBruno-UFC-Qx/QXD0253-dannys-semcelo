#!/usr/bin/env node
/**
 * Isolated full-stack E2E runner:
 * - Uses disposable database `ong_e2e` (never touches `ong`)
 * - Automatically binds free local ports for API and Vite frontend
 * - Writes transactional dev emails to `/tmp/conecta-sertao-e2e-emails.log`
 * - Runs Cypress (Chrome headless by default) and updates `docs/e2e-problemas-encontrados.md`
 */
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const currentDir = path.dirname(fileURLToPath(import.meta.url))
const frontendRoot = path.resolve(currentDir, '..')
const repoRoot = path.resolve(frontendRoot, '..')
const backendRoot = path.resolve(repoRoot, 'backend')

const DATABASE_URL =
  process.env.E2E_DATABASE_URL ??
  'postgresql://ong:ong_dev_password@127.0.0.1:5433/ong_e2e'
const DEV_EMAIL_FILE =
  process.env.DEV_EMAIL_FILE ?? '/tmp/conecta-sertao-e2e-emails.log'
const JWT_SECRET =
  process.env.E2E_JWT_SECRET ??
  'conecta-sertao-e2e-jwt-secret-key-min-32-bytes-2026'

const extraArgs = process.argv.slice(2).filter((arg) => arg !== '--')
const hasSpecArg = extraArgs.some((arg) => arg === '--spec' || arg.startsWith('--spec='))
const hasBrowserArg = extraArgs.some((arg) => arg === '--browser' || arg === '-b' || arg.startsWith('--browser='))

function findFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer()
    server.unref()
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      if (!address || typeof address === 'string') {
        server.close(() => reject(new Error('Não foi possível alocar porta livre.')))
        return
      }
      const { port } = address
      server.close(() => resolve(port))
    })
  })
}

async function waitForHttp(url, child, name, timeoutMs = 45_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`Processo ${name} encerrou prematuramente com código ${child.exitCode}.`)
    }
    try {
      const response = await fetch(url)
      if (response.ok) return
    } catch {
      // retry
    }
    await new Promise((resolve) => setTimeout(resolve, 300))
  }
  throw new Error(`Serviço ${name} não respondeu em ${url} dentro de ${timeoutMs}ms.`)
}

function stopChild(child) {
  if (!child || child.exitCode !== null) return
  try {
    child.kill('SIGTERM')
  } catch {
    // ignore
  }
}

async function main() {
  const apiPort = process.env.E2E_API_PORT ? Number(process.env.E2E_API_PORT) : await findFreePort()
  const webPort = process.env.E2E_WEB_PORT ? Number(process.env.E2E_WEB_PORT) : await findFreePort()
  const apiUrl = `http://127.0.0.1:${apiPort}`
  const webUrl = `http://localhost:${webPort}`

  console.log('[E2E] Aplicando migrations e preparando banco descartável ong_e2e...')
  execFileSync('pnpm', ['db:deploy'], {
    cwd: backendRoot,
    env: { ...process.env, DATABASE_URL },
    stdio: 'inherit',
  })

  execFileSync(
    process.execPath,
    ['--import', 'tsx', 'src/scripts/e2e-db-helper.ts', 'reset-and-seed'],
    {
      cwd: backendRoot,
      env: { ...process.env, NODE_ENV: 'development', DATABASE_URL, SEED_TEST_DATA: '1' },
      stdio: 'inherit',
    },
  )

  fs.writeFileSync(DEV_EMAIL_FILE, '', 'utf8')

  console.log(`[E2E] Subindo API dedicada em ${apiUrl}...`)
  const apiProcess = spawn(process.execPath, ['--import', 'tsx', 'src/server.ts'], {
    cwd: backendRoot,
    env: {
      ...process.env,
      NODE_ENV: 'development',
      PORT: String(apiPort),
      DATABASE_URL,
      JWT_SECRET,
      FRONTEND_URL: webUrl,
      RESEND_API_KEY: '',
      DEV_EMAIL_FILE,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  apiProcess.stderr.on('data', (chunk) => process.stderr.write(`[API] ${chunk}`))

  console.log(`[E2E] Subindo Frontend Vite em ${webUrl}...`)
  const webProcess = spawn(
    'pnpm',
    ['exec', 'vite', '--host', '127.0.0.1', '--port', String(webPort), '--strictPort'],
    {
      cwd: frontendRoot,
      env: {
        ...process.env,
        VITE_PROXY_TARGET: apiUrl,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  )
  webProcess.stderr.on('data', (chunk) => process.stderr.write(`[WEB] ${chunk}`))

  try {
    await waitForHttp(`${apiUrl}/health/db`, apiProcess, 'API')
    await waitForHttp(`${webUrl}/`, webProcess, 'Frontend')
    console.log('[E2E] Stack pronta! Executando suíte Cypress...')

    const cypressArgs = [
      'exec',
      'cypress',
      'run',
      ...(hasBrowserArg ? [] : ['--browser', 'chrome', '--headless']),
      ...(hasSpecArg ? [] : ['--spec', 'cypress/e2e/real/**/*.cy.ts,cypress/e2e/mocked/**/*.cy.ts']),
      ...extraArgs,
    ]

    const cypressExit = await new Promise((resolve) => {
      const runner = spawn('pnpm', cypressArgs, {
        cwd: frontendRoot,
        env: {
          ...process.env,
          CYPRESS_BASE_URL: webUrl,
          CYPRESS_API_URL: apiUrl,
          CYPRESS_E2E_MODE: 'full',
          E2E_DATABASE_URL: DATABASE_URL,
          DEV_EMAIL_FILE,
        },
        stdio: 'inherit',
      })
      runner.on('exit', (code) => resolve(code ?? 1))
    })

    process.exitCode = Number(cypressExit)
  } finally {
    stopChild(webProcess)
    stopChild(apiProcess)
    await new Promise((resolve) => setTimeout(resolve, 600))
  }
}

await main()
