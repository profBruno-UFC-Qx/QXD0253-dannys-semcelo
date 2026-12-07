import { Prisma } from '../generated/prisma-client/client.ts'
import { prisma } from '../database/prisma.js'

export type LinkedCampaignItem = {
  itemId: string; campaignItemId: string; campaignVersion: number
  campaignId: string; categoryId: string; name: string; unit: string; targetQuantity: string
}
export type CreateLinkedCampaignItemInput = {
  campaignId: string; categoryId: string; name: string; unit: string; targetQuantity: string
  administratorId: string; expectedVersion: number
}

export async function createLinkedCampaignItem(input: CreateLinkedCampaignItemInput): Promise<LinkedCampaignItem> {
  return prisma.$transaction(async (transaction) => {
    const campaign = await transaction.campanha.findUnique({ where: { id: input.campaignId }, select: { status: true, versao: true } })
    if (!campaign) throw new Error('CAMPAIGN_NOT_FOUND')
    if (campaign.status === 'ENCERRADA') throw new Error('CAMPAIGN_CLOSED')
    if (campaign.versao !== input.expectedVersion) throw new Error('CAMPAIGN_VERSION_CONFLICT')

    const category = await transaction.categoria.findUnique({ where: { id: input.categoryId }, select: { id: true } })
    if (!category) throw new Error('CATEGORY_NOT_FOUND')

    const updated = await transaction.campanha.updateMany({
      where: { id: input.campaignId, versao: input.expectedVersion, status: { not: 'ENCERRADA' } },
      data: { versao: { increment: 1 } },
    })
    if (!updated.count) throw new Error('CAMPAIGN_VERSION_CONFLICT')

    const item = await transaction.item.create({
      data: { nome: input.name, unidadeMedida: input.unit, categoriaId: input.categoryId }, select: { id: true },
    })
    const link = await transaction.campanhaItem.create({
      data: { campanhaId: input.campaignId, itemId: item.id, quantidadeMeta: new Prisma.Decimal(input.targetQuantity) }, select: { id: true },
    })
    await transaction.auditoriaCampanha.create({
      data: { administradorId: input.administratorId, campanhaIdSnapshot: input.campaignId, acao: 'EDICAO', resultado: 'SUCESSO',
        detalhes: { itemId: item.id, campanhaItemId: link.id, quantidadeMeta: input.targetQuantity, acao: 'ITEM_ADICIONADO' } },
    })
    return { itemId: item.id, campaignItemId: link.id, campaignVersion: input.expectedVersion + 1,
      campaignId: input.campaignId, categoryId: input.categoryId, name: input.name,
      unit: input.unit, targetQuantity: new Prisma.Decimal(input.targetQuantity).toFixed(3) }
  })
}
