import { prisma } from '../database/prisma.js'
import type { BootstrapAdministrator, BootstrapResult } from '../types/admin-bootstrap.js'

export async function createFirstAdministrator(
  administrator: BootstrapAdministrator,
): Promise<BootstrapResult> {
  try {
    return await prisma.$transaction(async (transaction) => {
      await transaction.$queryRaw`WITH lock AS MATERIALIZED (SELECT pg_advisory_xact_lock(20261026, 1)) SELECT 1 AS locked FROM lock`

      const administratorCount = await transaction.usuario.count({
        where: { papel: 'ADMINISTRADOR' },
      })
      if (administratorCount > 0) {
        return { kind: 'administrator-exists' }
      }

      const existingUser = await transaction.usuario.findUnique({
        where: { email: administrator.email },
        select: { id: true },
      })
      if (existingUser) {
        return { kind: 'email-in-use' }
      }

      const created = await transaction.usuario.create({
        data: {
          nome: administrator.name,
          email: administrator.email,
          senhaHash: administrator.passwordHash,
          papel: 'ADMINISTRADOR',
        },
        select: { id: true, email: true },
      })
      return { kind: 'created', id: created.id, email: created.email }
    })
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002') {
      return { kind: 'email-in-use' }
    }
    throw error
  }
}
