import { app } from './app.js'
import { env } from './config/env.js'
import { prisma } from './database/prisma.js'
import { startEmailOutboxWorker } from './services/email-outbox.service.js'

const server = app.listen(env.port, '0.0.0.0', () => {
  console.log(`API disponível em http://localhost:${env.port}`)
})

const stopEmailWorker = startEmailOutboxWorker()
let shuttingDown = false
function shutdown() {
  if (shuttingDown) return
  shuttingDown = true
  stopEmailWorker()
  const deadline = setTimeout(() => {
    server.closeAllConnections()
    process.exit(1)
  }, 10000)
  deadline.unref()
  server.close(() => {
    void prisma.$disconnect().then(() => clearTimeout(deadline)).catch(() => {
      process.exitCode = 1
    })
  })
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
