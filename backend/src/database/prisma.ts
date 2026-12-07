import { PrismaPg } from '@prisma/adapter-pg'
import { env } from '../config/env.js'
import { PrismaClient } from '../generated/prisma-client/client.ts'

export const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: env.databaseUrl, options: '-c timezone=UTC' }),
})
