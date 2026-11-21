import express from 'express'
import { randomUUID } from 'node:crypto'
import type { ErrorRequestHandler } from 'express'
import { jsonBodyLimit, trustedProxyHops } from './config/security.js'
import { campaignRouter } from './routes/campaign.routes.js'
import { catalogRouter } from './routes/catalog.routes.js'
import { authRouter } from './routes/auth.routes.js'
import { healthRouter } from './routes/health.routes.js'
import { inventoryRouter } from './routes/inventory.routes.js'
import { scheduleRouter } from './routes/schedule.routes.js'

export const app = express()

app.set('trust proxy', trustedProxyHops)
app.use((request, response, next) => {
  const requestId = randomUUID()
  const started = performance.now()
  response.setHeader('X-Request-Id', requestId)
  response.on('finish', () => {
    if (response.statusCode >= 500) console.error(JSON.stringify({ event: 'http_error', requestId, method: request.method, path: request.path, status: response.statusCode, durationMs: Math.round(performance.now() - started) }))
  })
  next()
})
app.use(express.json({ limit: jsonBodyLimit }))
app.use('/auth', authRouter)
app.use('/api', campaignRouter)
app.use('/api', catalogRouter)
app.use('/api', inventoryRouter)
app.use('/api', scheduleRouter)
app.use('/health', healthRouter)

export const errorHandler: ErrorRequestHandler = (error: unknown, _request, response, _next) => {
  const status = typeof error === 'object' && error !== null && 'status' in error
    ? error.status
    : undefined

  if (status === 400 || status === 413) {
    response.status(status).json({ erro: 'Requisição inválida.' })
    return
  }

  console.error(JSON.stringify({ evento: 'erro_interno', metodo: _request.method, nome: error instanceof Error ? error.name : 'UnknownError' }))
  response.status(500).json({ erro: 'Erro interno do servidor.' })
}

app.use((_request, response) => {
  response.status(404).json({ erro: 'Recurso não encontrado.', codigo: 'RECURSO_NAO_ENCONTRADO' })
})

app.use(errorHandler)
