import express from 'express'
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
app.use(express.json({ limit: jsonBodyLimit }))
app.use('/auth', authRouter)
app.use('/api', campaignRouter)
app.use('/api', catalogRouter)
app.use('/api', inventoryRouter)
app.use('/api', scheduleRouter)
app.use(scheduleRouter)
app.use('/health', healthRouter)

export const errorHandler: ErrorRequestHandler = (error: unknown, _request, response, _next) => {
  const status = typeof error === 'object' && error !== null && 'status' in error
    ? error.status
    : undefined

  if (status === 400 || status === 413) {
    response.status(status).json({ erro: 'Requisição inválida.' })
    return
  }

  response.status(500).json({ erro: 'Erro interno do servidor.' })
}

app.use(errorHandler)
