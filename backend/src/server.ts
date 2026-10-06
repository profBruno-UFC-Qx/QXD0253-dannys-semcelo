import { app } from './app.js'
import { env } from './config/env.js'
import { prisma } from './database/prisma.js'

const server = app.listen(env.port, '0.0.0.0', () => {
  console.log(`API disponível em http://localhost:${env.port}`)
})

async function shutdown() {
  server.close(async () => {
    await prisma.$disconnect()
  })
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
