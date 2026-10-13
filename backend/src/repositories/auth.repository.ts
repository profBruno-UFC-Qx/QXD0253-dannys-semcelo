import { prisma } from '../database/prisma.js'

export async function findUserByEmail(email: string): Promise<boolean> {
  const existingUser = await prisma.usuario.findUnique({
    where: { email },
    select: { id: true },
  })
  return existingUser !== null
}

export async function createDonor(data: {
  name: string
  email: string
  passwordHash: string
}) {
  const user = await prisma.usuario.create({
    data: {
      nome: data.name,
      email: data.email,
      senhaHash: data.passwordHash,
      papel: 'DOADOR',
    },
    select: {
      id: true,
      nome: true,
      email: true,
      papel: true,
      criadoEm: true,
    },
  })

  return {
    id: user.id,
    name: user.nome,
    email: user.email,
    role: 'DOADOR' as const,
    createdAt: user.criadoEm,
  }
}
