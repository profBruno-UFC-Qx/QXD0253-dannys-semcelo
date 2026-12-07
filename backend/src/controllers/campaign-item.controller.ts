import type { RequestHandler } from 'express'
import { CampaignConflictError, CampaignNotFoundError } from '../errors/campaign.errors.js'
import { CampaignItemValidationError, registerCampaignItem } from '../services/campaign-item.service.js'

export function createCampaignItemHandler(): RequestHandler {
  return async (request, response) => {
    try {
      const body: unknown = request.body
      if (!body || typeof body !== 'object' || Array.isArray(body)
        || Object.keys(body).some((field) => !['campanhaId', 'categoriaId', 'nome', 'unidadeMedida', 'quantidadeMeta'].includes(field))) {
        response.status(400).json({ erro: 'Dados do item inválidos.' }); return
      }
      const fields = body as Record<string, unknown>
      const match = /^"([1-9]\d*)"$/.exec(request.get('If-Match') ?? '')
      const version = match ? Number(match[1]) : NaN
      if (!Number.isSafeInteger(version)) {
        response.status(400).json({ erro: 'Informe a versão da campanha no cabeçalho If-Match.' }); return
      }
      if (!request.user) { response.status(401).json({ erro: 'Autenticação obrigatória.' }); return }
      const item = await registerCampaignItem(fields, request.user.id, version)
      response.set('ETag', `"${item.campaignVersion}"`)
      response.status(201).json({ item: {
        id: item.itemId, campanhaId: item.campaignId, campanhaItemId: item.campaignItemId,
        nome: item.name, unidadeMedida: item.unit,
        categoriaId: item.categoryId, quantidadeMeta: item.targetQuantity,
      }, versaoCampanha: item.campaignVersion })
    } catch (error) {
      if (error instanceof CampaignItemValidationError) response.status(400).json({ erro: error.message })
      else if (error instanceof CampaignNotFoundError) response.status(404).json({ erro: error.message })
      else if (error instanceof CampaignConflictError) response.status(409).json({ erro: error.message, codigo: error.code })
      else if (typeof error === 'object' && error !== null && 'code' in error && String(error.code) === 'P2034') {
        response.status(409).json({ erro: 'A campanha foi alterada. Recarregue e tente novamente.', codigo: 'EDICAO_CONCORRENTE' })
      } else response.status(500).json({ erro: 'Não foi possível cadastrar o item da campanha.' })
    }
  }
}
