import { prisma } from '../database/prisma.js'
import type { Profile, ProfileAddress } from '../types/profile.js'

function mapAddress(address: {
  logradouro: string
  numero: string | null
  complemento: string | null
  bairro: string
  cidade: string
  uf: string
  cep: string
  pontoReferencia: string | null
} | null): ProfileAddress | null {
  if (!address) return null
  return {
    street: address.logradouro,
    number: address.numero,
    complement: address.complemento,
    district: address.bairro,
    city: address.cidade,
    state: address.uf,
    zipCode: address.cep,
    reference: address.pontoReferencia,
  }
}

function mapProfile(user: {
  telefone: string | null
  notificacoesAtivas: boolean
  endereco: Parameters<typeof mapAddress>[0]
}, preferences: string[]): Profile {
  return {
    phone: user.telefone,
    notificationsActive: user.notificacoesAtivas,
    preferences: preferences as Profile['preferences'],
    address: mapAddress(user.endereco),
  }
}

const profileSelection = {
  telefone: true,
  notificacoesAtivas: true,
  endereco: {
    select: {
      logradouro: true,
      numero: true,
      complemento: true,
      bairro: true,
      cidade: true,
      uf: true,
      cep: true,
      pontoReferencia: true,
    },
  },
} as const

export async function findProfileByUserId(userId: string): Promise<Profile | null> {
  const [user, preferences] = await Promise.all([
    prisma.usuario.findFirst({
      where: { id: userId, desativadoEm: null },
      select: profileSelection,
    }),
    prisma.$queryRaw<{ preferenciasNotificacao: string[] }[]>`
      SELECT preferencias_notificacao AS "preferenciasNotificacao"
      FROM usuario
      WHERE id = ${userId}::uuid AND desativado_em IS NULL
    `,
  ])
  return user ? mapProfile(user, preferences[0]?.preferenciasNotificacao ?? []) : null
}

export async function updateProfileByUserId(
  userId: string,
  input: Profile,
): Promise<Profile | null> {
  return prisma.$transaction(async (transaction) => {
    const existingUser = await transaction.usuario.findFirst({
      where: { id: userId, desativadoEm: null },
      select: { enderecoId: true },
    })
    if (!existingUser) return null

    let addressId = existingUser.enderecoId
    if (input.address) {
      const addressData = {
        logradouro: input.address.street,
        numero: input.address.number,
        complemento: input.address.complement,
        bairro: input.address.district,
        cidade: input.address.city,
        uf: input.address.state,
        cep: input.address.zipCode,
        pontoReferencia: input.address.reference,
      }
      const addressUserCount = addressId
        ? await transaction.usuario.count({ where: { enderecoId: addressId } })
        : 0

      if (addressId && addressUserCount === 1) {
        await transaction.endereco.update({ where: { id: addressId }, data: addressData })
      } else {
        const address = await transaction.endereco.create({
          data: addressData,
          select: { id: true },
        })
        addressId = address.id
      }
    } else {
      addressId = null
    }

    const data = {
      telefone: input.phone,
      notificacoesAtivas: input.notificationsActive,
      enderecoId: addressId,
    }

    const user = await transaction.usuario.update({
      where: { id: userId, desativadoEm: null },
      data,
      select: profileSelection,
    })
    await transaction.$executeRaw`
      UPDATE usuario
      SET preferencias_notificacao = ${input.preferences}::text[]
      WHERE id = ${userId}::uuid
    `
    if (!input.address && existingUser.enderecoId) {
      await transaction.$executeRaw`
        DELETE FROM endereco
        WHERE id = ${existingUser.enderecoId}::uuid
          AND NOT EXISTS (
            SELECT 1 FROM usuario WHERE endereco_id = ${existingUser.enderecoId}::uuid
          )
      `
    }
    return mapProfile(user, input.preferences)
  })
}
