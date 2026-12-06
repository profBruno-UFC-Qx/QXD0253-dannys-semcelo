import { withIdempotency } from './idempotency.repository.js'
import { ScheduleValidationError } from '../errors/schedule.errors.js'
import { prisma } from '../database/prisma.js'

import type { ValidatedCreateScheduleInput, ScheduleAddress } from '../types/schedule.js'
import { getBusinessDate, isCollectionPeriodPast } from '../utils/business-date.js'
import { randomUUID } from 'node:crypto'
import { Prisma } from '../generated/prisma-client/client.ts'
import type { UpdateDonorScheduleInput, UpdateScheduleStatusInput, ScheduleListFilters, ScheduleStatus } from '../types/schedule.js'

import { allowedNextStatuses, donorEditableStatuses } from '../domain/schedule-policy.js'

async function lockAcceptedItems(
  transaction: Parameters<Parameters<typeof prisma.$transaction>[0]>[0],
  itemIds: string[],
  campaignId: string | null,
): Promise<boolean> {
  if (itemIds.length === 0) return true
  const items = await transaction.$queryRaw<Array<{ id: string; ativo: boolean; aceito: boolean }>>(Prisma.sql`
    SELECT id, ativo, aceito FROM item
    WHERE id IN (${Prisma.join(itemIds.map((id) => Prisma.sql`${id}::uuid`))})
    ORDER BY id ASC FOR SHARE
  `)
  if (items.length !== itemIds.length || items.some((item) => !item.ativo || !item.aceito)) return false
  if (!campaignId) return true
  const goals = await transaction.campanhaItem.count({ where: { campanhaId: campaignId, itemId: { in: itemIds } } })
  return goals === itemIds.length
}

export async function createSchedule(donorId: string, input: ValidatedCreateScheduleInput, key?: string) {
  return withIdempotency(donorId, 'schedule-create', key, input, async (transaction) => {
    const lockedCampaign = await transaction.$queryRaw<Array<{ id: string }>>(Prisma.sql`
      SELECT id FROM campanha WHERE id = ${input.campanhaId}::uuid FOR SHARE
    `)
    if (!lockedCampaign.length) return { kind: 'missing' as const }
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
    if (!await lockAcceptedItems(transaction, itemIds, input.campanhaId)) return { kind: 'bad-items' as const }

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
      include: donorScheduleInclude(),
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

export async function updateScheduleStatus(
  scheduleId: string,
  actorId: string,
  input: UpdateScheduleStatusInput,
) {
  return prisma.$transaction(async (transaction) => {
    const lockedSchedules = await transaction.$queryRaw<Array<{ id: string; status: string }>>(Prisma.sql`
      SELECT id, status FROM agendamento WHERE id = ${scheduleId}::uuid FOR UPDATE
    `)
    const lockedSchedule = lockedSchedules[0]
    if (!lockedSchedule) return { kind: 'not-found' as const }
    if (!allowedNextStatuses[lockedSchedule.status as ScheduleStatus]?.includes(input.status)) {
      return { kind: 'invalid-transition' as const }
    }

    const appointmentWithDonation = await transaction.agendamento.findUnique({
      where: { id: scheduleId },
      include: {
        doacao: {
          include: {
            itens: { orderBy: { itemId: 'asc' } },
          },
        },
      },
    })
    if (!appointmentWithDonation) return { kind: 'not-found' as const }
    const donation = appointmentWithDonation.doacao
    if (donation.itens.length === 0 && ['CONFIRMADO', 'EM_ROTA', 'COLETADO'].includes(input.status)) {
      return { kind: 'invalid-transition' as const }
    }

    if (input.status === 'CANCELADO' || input.status === 'RECUSADO') {
      await transaction.doacao.update({
        where: { id: donation.id },
        data: { status: 'CANCELADA' },
      })
    }

    if (input.status === 'CONCLUIDO') {
      if (donation.status === 'EFETIVADA') return { kind: 'invalid-transition' as const }
      const received = new Map(input.itens?.map((item) => [item.itemId, item.quantidadeRecebida]))
      if (!donation.itens.length || received.size !== donation.itens.length
        || donation.itens.some((item) => !received.has(item.itemId))) {
        throw new ScheduleValidationError('Confira exatamente os itens desta doação.')
      }
      if (!donation.itens.some((item) => new Prisma.Decimal(received.get(item.itemId)!).greaterThan(0))) {
        throw new ScheduleValidationError('Informe ao menos uma quantidade efetivamente recebida.')
      }
      const occurredAt = new Date()
      await transaction.doacao.update({
        where: { id: donation.id },
        data: { status: 'EFETIVADA', efetivadaEm: occurredAt },
      })
      for (const donationItem of donation.itens) {
        const inventoryRows = await transaction.$queryRaw<Array<{ quantidade_atual: Prisma.Decimal; ativo: boolean }>>(Prisma.sql`
          SELECT quantidade_atual, ativo FROM item WHERE id = ${donationItem.itemId}::uuid FOR UPDATE
        `)
        const inventory = inventoryRows[0]
        if (!inventory || !inventory.ativo) throw new Error('SCHEDULE_ITEM_UNAVAILABLE')
        const expectedQuantity = new Prisma.Decimal(received.get(donationItem.itemId)!)
        if (inventory.quantidade_atual.plus(expectedQuantity).greaterThan('999999999.999')) {
          throw new Error('SCHEDULE_INVENTORY_CAPACITY_EXCEEDED')
        }
        await transaction.$queryRaw(Prisma.sql`
          UPDATE item
          SET quantidade_atual = quantidade_atual + ${expectedQuantity}
          WHERE id = ${donationItem.itemId}::uuid
        `)
        if (expectedQuantity.greaterThan(0)) await transaction.$queryRaw(Prisma.sql`
          INSERT INTO movimentacao_estoque
            (id, item_id, responsavel_id, tipo, quantidade, ocorrida_em, observacao)
          VALUES (
            ${randomUUID()}::uuid,
            ${donationItem.itemId}::uuid,
            ${actorId}::uuid,
            'ENTRADA',
            ${expectedQuantity},
            ${occurredAt},
            'Entrada via conclusão de agendamento de coleta'
          )
        `)
        await transaction.doacaoItem.update({
          where: { id: donationItem.id },
          data: { quantidadeRecebida: expectedQuantity },
        })
      }
    }

    const appointment = await transaction.agendamento.update({
      where: { id: scheduleId },
      data: {
        status: input.status,
        ...(input.observacoes !== undefined ? { observacoes: input.observacoes } : {}),
      },
      include: donorScheduleInclude(),
    })
    return { kind: 'updated' as const, agendamento: appointment }
  })
}

function scheduleWhere(filters: ScheduleListFilters): Prisma.AgendamentoWhereInput {
  return {
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.donorId || filters.campaignId
      ? {
          doacao: {
            is: {
              ...(filters.donorId ? { doadorId: filters.donorId } : {}),
              ...(filters.campaignId ? { campanhaId: filters.campaignId } : {}),
            },
          },
        }
      : {}),
    ...(filters.search
      ? {
          OR: [
            {
              doacao: {
                is: {
                  doador: {
                    is: { nome: { contains: filters.search, mode: 'insensitive' } },
                  },
                },
              },
            },
            {
              doacao: {
                is: {
                  doador: {
                    is: { telefone: { contains: filters.search, mode: 'insensitive' } },
                  },
                },
              },
            },
            { endereco: { is: { logradouro: { contains: filters.search, mode: 'insensitive' } } } },
            { endereco: { is: { bairro: { contains: filters.search, mode: 'insensitive' } } } },
            {
              doacao: {
                is: {
                  campanha: {
                    is: { titulo: { contains: filters.search, mode: 'insensitive' } },
                  },
                },
              },
            },
          ],
        }
      : {}),
  }

}

export async function listSchedules(filters: ScheduleListFilters) {
  const where = scheduleWhere(filters)
  return prisma.$transaction(async (transaction) => {
    const schedules = await transaction.agendamento.findMany({
      where,
      orderBy: [{ criadoEm: 'desc' }, { id: 'desc' }],
      skip: (filters.page - 1) * filters.limit,
      take: filters.limit,
      include: {
        endereco: true,
        doacao: {
          include: {
            doador: { select: { id: true, nome: true, email: true, telefone: true } },
            campanha: { select: { id: true, titulo: true } },
            itens: {
              include: { item: true },
              orderBy: { itemId: 'asc' },
            },
          },
        },
      },
    })
    const total = await transaction.agendamento.count({ where })
    return { agendamentos: schedules, total }
  }, { isolationLevel: 'RepeatableRead' })
}

export async function exportSchedules(filters: ScheduleListFilters) {
  return prisma.$transaction(async (transaction) => transaction.agendamento.findMany({
    where: scheduleWhere(filters),
    orderBy: [{ criadoEm: 'desc' }, { id: 'desc' }],
    include: donorScheduleInclude(),
  }), { isolationLevel: 'RepeatableRead' })
}

async function lockDonorSchedule(
  transaction: Parameters<Parameters<typeof prisma.$transaction>[0]>[0],
  scheduleId: string,
  donorId: string,
) {
  const lockedRows = await transaction.$queryRaw<Array<{ id: string; status: string }>>(Prisma.sql`
    SELECT id, status FROM agendamento WHERE id = ${scheduleId}::uuid FOR UPDATE
  `)
  if (!lockedRows.length) return { kind: 'not-found' as const }

  const appointment = await transaction.agendamento.findUnique({
    where: { id: scheduleId },
    include: {
      doacao: {
        include: {
          campanha: true,
          doador: { select: { id: true, nome: true, email: true, telefone: true } },
          itens: { include: { item: true }, orderBy: { itemId: 'asc' } },
        },
      },
    },
  })
  if (!appointment) return { kind: 'not-found' as const }
  if (appointment.doacao.doadorId !== donorId) return { kind: 'forbidden' as const }
  if (!donorEditableStatuses.includes(lockedRows[0].status as ScheduleStatus)) return { kind: 'invalid-transition' as const }
  return { kind: 'locked' as const, appointment }
}

function donorScheduleInclude() {
  return {
    endereco: true,
    doacao: {
      include: {
        doador: { select: { id: true, nome: true, email: true, telefone: true } },
        campanha: { select: { id: true, titulo: true } },
        itens: { include: { item: true }, orderBy: { itemId: 'asc' as const } },
      },
    },
  }
}

export async function updateDonorSchedule(
  scheduleId: string,
  donorId: string,
  input: UpdateDonorScheduleInput,
) {
  return prisma.$transaction(async (transaction) => {
    const locked = await lockDonorSchedule(transaction, scheduleId, donorId)
    if (locked.kind !== 'locked') return locked

    if (
      input.dataColeta
      && locked.appointment.doacao.campanha?.encerraEm
      && new Date(`${input.dataColeta}T00:00:00.000Z`) > locked.appointment.doacao.campanha.encerraEm
    ) {
      return { kind: 'date-after-campaign' as const }
    }

    const effectiveDate = input.dataColeta ?? locked.appointment.dataColeta?.toISOString().slice(0, 10)
    const effectiveShift = input.turno ?? (locked.appointment.turno as 'MANHA' | 'TARDE' | null)
    if ((input.dataColeta !== undefined || input.turno !== undefined) && effectiveDate && isCollectionPeriodPast(effectiveDate, effectiveShift)) {
      return { kind: 'past-period' as const }
    }

    if (input.itens !== undefined) {
      const itemIds = input.itens.map((item) => item.itemId)
      if (!await lockAcceptedItems(transaction, itemIds, locked.appointment.doacao.campanhaId)) return { kind: 'bad-items' as const }
    }

    let addressId: string | undefined
    if (input.usarEnderecoPerfil) {
      const donor = await transaction.usuario.findFirst({
        where: { id: donorId, desativadoEm: null },
        include: { endereco: true },
      })
      if (!donor?.endereco) return { kind: 'no-address' as const }
      const profileAddress = donor.endereco
      const snapshot = await transaction.endereco.create({
        data: {
          logradouro: profileAddress.logradouro,
          numero: profileAddress.numero,
          complemento: profileAddress.complemento,
          bairro: profileAddress.bairro,
          cidade: profileAddress.cidade,
          uf: profileAddress.uf,
          cep: profileAddress.cep,
          pontoReferencia: profileAddress.pontoReferencia,
        },
      })
      addressId = snapshot.id
    } else if (input.endereco) {
      const snapshot = await transaction.endereco.create({
        data: {
          logradouro: input.endereco.rua,
          numero: input.endereco.numero ?? null,
          complemento: input.endereco.complemento ?? null,
          bairro: input.endereco.bairro,
          cidade: input.endereco.cidade,
          uf: input.endereco.uf,
          cep: input.endereco.cep,
          pontoReferencia: input.endereco.pontoReferencia ?? null,
        },
      })
      addressId = snapshot.id
    }

    if (input.itens !== undefined) {
      await transaction.doacaoItem.deleteMany({ where: { doacaoId: locked.appointment.doacaoId } })
      await transaction.doacaoItem.createMany({
        data: input.itens.map((item) => ({
          doacaoId: locked.appointment.doacaoId,
          itemId: item.itemId,
          quantidadePrevista: String(item.quantidadePrevista),
          quantidadeRecebida: 0,
        })),
      })
    }

    if (input.status === 'CANCELADO') {
      await transaction.doacao.update({
        where: { id: locked.appointment.doacaoId },
        data: { status: 'CANCELADA' },
      })
    }

    const previousAddressId = locked.appointment.enderecoId
    const updatedAppointment = await transaction.agendamento.update({
      where: { id: scheduleId },
      data: {
        ...(input.dataColeta !== undefined ? { dataColeta: new Date(`${input.dataColeta}T00:00:00.000Z`) } : {}),
        ...(input.turno !== undefined ? { turno: input.turno } : {}),
        ...(input.observacoes !== undefined ? { observacoes: input.observacoes } : {}),
        ...(addressId ? { enderecoId: addressId } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
      },
      include: donorScheduleInclude(),
    })

    if (addressId && previousAddressId && previousAddressId !== addressId) {
      const [userRefs, scheduleRefs] = await Promise.all([
        transaction.usuario.count({ where: { enderecoId: previousAddressId } }),
        transaction.agendamento.count({ where: { enderecoId: previousAddressId } }),
      ])
      if (userRefs === 0 && scheduleRefs === 0) {
        await transaction.endereco.deleteMany({ where: { id: previousAddressId } })
      }
    }

    return { kind: 'updated' as const, agendamento: updatedAppointment }
  })
}

export async function cancelDonorSchedule(scheduleId: string, donorId: string) {
  return prisma.$transaction(async (transaction) => {
    const locked = await lockDonorSchedule(transaction, scheduleId, donorId)
    if (locked.kind !== 'locked') return locked
    await transaction.doacao.update({
      where: { id: locked.appointment.doacaoId },
      data: { status: 'CANCELADA' },
    })
    const updatedAppointment = await transaction.agendamento.update({
      where: { id: scheduleId },
      data: { status: 'CANCELADO' },
      include: donorScheduleInclude(),
    })
    return { kind: 'cancelled' as const, agendamento: updatedAppointment }
  })
}

export async function listScheduleCampaigns(page: number, limit: number) {
  const where = { doacoes: { some: { agendamento: { isNot: null } } } }
  return prisma.$transaction(async (transaction) => {
    const campaigns = await transaction.campanha.findMany({
      where, select: { id: true, titulo: true },
      orderBy: [{ titulo: 'asc' }, { id: 'asc' }], skip: (page - 1) * limit, take: limit,
    })
    const total = await transaction.campanha.count({ where })
    return { campaigns, total }
  }, { isolationLevel: 'RepeatableRead' })
}
