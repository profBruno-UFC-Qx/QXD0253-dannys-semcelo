import type { RequestHandler } from 'express'
import { isDatabaseAvailable } from '../services/health.service.js'

export const getHealth: RequestHandler = (_request, response) => {
  response.json({ status: 'ok' })
}

export const getDatabaseHealth: RequestHandler = async (_request, response) => {
  if (!(await isDatabaseAvailable())) {
    response.status(503).json({ status: 'error', database: 'unavailable' })
    return
  }

  response.json({ status: 'ok', database: 'ok' })
}
