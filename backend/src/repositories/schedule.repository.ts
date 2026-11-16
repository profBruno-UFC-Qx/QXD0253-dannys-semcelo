import { prisma } from '../database/prisma.js'
import type { CreateScheduleInput, ScheduleAddress } from '../types/schedule.js'
import { getBusinessDate } from '../utils/business-date.js'

export async function createSchedule(donorId: string, input: CreateScheduleInput) {
  return prisma.$transaction(async (transaction) => {
    const campaign = await transaction.campanha.findUnique({ where: { id: input.campanhaId } })
    if (!campaign) return { kind: 'missing' as const }

    const today = getBusinessDate()
    if (campaign.status === 'RASCUNHO') return { kind: 'missing' as const }
    if (
      campaign.status !== 'ATIVA'
      || campaign.inicioEm > today
      || (campaign.encerraEm && campaign.encerraEm < today)
    ) {
      return { kind: 'inactive' as const }
    }
    if (
      input.dataColeta
      && campaign.encerraEm
      && new Date(`${input.dataColeta}T00:00:00.000Z`) > campaign.encerraEm
    ) {
      return { kind: 'date-after-campaign' as const }
    }

    let address: ScheduleAddress | null = input.endereco ?? null
    if (input.usarEnderecoPerfil) {
      const user = await transaction.usuario.findFirst({
        where: { id: donorId, desativadoEm: null },
        include: { endereco: true },
      })
      if (!user?.endereco) return { kind: 'no-address' as const }

      const profileAddress = user.endereco
      address = {
        rua: profileAddress.logradouro,
        numero: profileAddress.numero,
        complemento: profileAddress.complemento,
        bairro: profileAddress.bairro,
        cidade: profileAddress.cidade,
        uf: profileAddress.uf,
        cep: profileAddress.cep,
        pontoReferencia: profileAddress.pontoReferencia,
      }
    }

    const itemIds = input.itens?.map((item) => item.itemId) ?? []
    const acceptedItems = itemIds.length
      ? await transaction.item.findMany({
          where: { id: { in: itemIds }, ativo: true, aceito: true },
        })
      : []
    if (acceptedItems.length !== itemIds.length) return { kind: 'bad-items' as const }

    const addressSnapshot = address
      ? await transaction.endereco.create({
          data: {
            logradouro: address.rua,
            numero: address.numero ?? null,
            complemento: address.complemento ?? null,
            bairro: address.bairro,
            cidade: address.cidade,
            uf: address.uf,
            cep: address.cep,
            pontoReferencia: address.pontoReferencia ?? null,
          },
        })
      : null

    const donation = await transaction.doacao.create({
      data: {
        doadorId: donorId,
        campanhaId: input.campanhaId,
        status: 'PENDENTE',
        itens: {
          create: input.itens?.map((item) => ({
            itemId: item.itemId,
            quantidadePrevista: String(item.quantidadePrevista),
            quantidadeRecebida: 0,
          })),
        },
      },
    })

    const appointment = await transaction.agendamento.create({
      data: {
        doacaoId: donation.id,
        enderecoId: addressSnapshot?.id,
        dataColeta: input.dataColeta
          ? new Date(`${input.dataColeta}T00:00:00.000Z`)
          : null,
        turno: input.turno,
        observacoes: input.observacoes ?? null,
      },
      include: {
        doacao: { include: { itens: { include: { item: true } } } },
      },
    })

    return {
      kind: 'created' as const,
      agendamento: appointment,
      endereco: addressSnapshot,
      doadorId: donorId,
      campanhaId: input.campanhaId,
    }
  })
}
