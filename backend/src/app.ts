import express from 'express'
import { authRouter } from './routes/auth.routes.js'
import { healthRouter } from './routes/health.routes.js'

export const app = express()

app.use(express.json())
app.use('/auth', authRouter)
app.use('/health', healthRouter)
