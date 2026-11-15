import { createLinkedCampaignItem, type LinkedCampaignItem } from '../repositories/campaign-item.repository.js'
import { CampaignConflictError, CampaignNotFoundError } from '../errors/campaign.errors.js'
import { Prisma } from '../generated/prisma-client/client.ts'

export class CampaignItemValidationError extends Error {}

export type CampaignItemRepository = { createLinkedItem: typeof createLinkedCampaignItem }
const defaultRepository: CampaignItemRepository = { createLinkedItem: createLinkedCampaignItem }
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function requireUuid(value: unknown, label: string): string {
  if (typeof value !== 'string' || !uuidPattern.test(value)) throw new CampaignItemValidationError(`${label} inválido.`)
  return value.toLowerCase()
}

function requireText(value: unknown, label: string, maximum: number): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > maximum) {
    throw new CampaignItemValidationError(`${label} deve ter até ${maximum} caracteres.`)
  }
  return value.trim()
}

export async function registerCampaignItem(
  body: { campanhaId?: unknown; categoriaId?: unknown; nome?: unknown; unidadeMedida?: unknown; quantidadeMeta?: unknown },
  administratorId: string,
  expectedVersion: number,
  repository: CampaignItemRepository = defaultRepository,
): Promise<LinkedCampaignItem> {
  const campaignId = requireUuid(body.campanhaId, 'Campanha')
  const categoryId = requireUuid(body.categoriaId, 'Categoria')
  const name = requireText(body.nome, 'Nome', 150)
  const unit = requireText(body.unidadeMedida, 'Unidade de medida', 40)
  if (typeof body.quantidadeMeta !== 'string' || !/^(?:0|[1-9]\d{0,8})(?:\.\d{1,3})?$/.test(body.quantidadeMeta)
    || Number(body.quantidadeMeta) <= 0) throw new CampaignItemValidationError('Meta deve ser positiva, com até três casas decimais.')
  if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1) throw new CampaignItemValidationError('Informe a versão da campanha no cabeçalho If-Match.')
  const responsible = requireUuid(administratorId, 'Administrador')
  try {
    return await repository.createLinkedItem({ campaignId, categoryId, name, unit,
      targetQuantity: new Prisma.Decimal(body.quantidadeMeta).toFixed(3), administratorId: responsible, expectedVersion })
  } catch (error) {
    if (error instanceof Error && error.message === 'CAMPAIGN_NOT_FOUND') throw new CampaignNotFoundError()
    if (error instanceof Error && error.message === 'CAMPAIGN_CLOSED') throw new CampaignConflictError('Campanhas encerradas não podem receber itens.', 'CAMPANHA_ENCERRADA')
    if (error instanceof Error && error.message === 'CAMPAIGN_VERSION_CONFLICT') throw new CampaignConflictError('A campanha foi alterada. Recarregue e tente novamente.', 'EDICAO_CONCORRENTE')
    if (error instanceof Error && error.message === 'CATEGORY_NOT_FOUND') throw new CampaignItemValidationError('Categoria não encontrada.')
    if (typeof error === 'object' && error !== null && 'code' in error && String(error.code) === 'P2003') {
      throw new CampaignItemValidationError('Categoria não encontrada ou campanha inválida.')
    }
    throw error
  }
}
