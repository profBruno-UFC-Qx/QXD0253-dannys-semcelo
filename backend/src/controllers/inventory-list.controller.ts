import type { RequestHandler } from 'express'
import { InventoryCampaignNotFoundError, InventoryListValidationError, listInventoryItems } from '../services/inventory-list.service.js'

export function createInventoryListHandler(): RequestHandler {
  return async (request, response) => {
    try {
      if (Object.keys(request.query).some((key) => !['categoria', 'campanhaId', 'busca', 'page', 'limit'].includes(key))) {
        response.status(400).json({ erro: 'Filtro de itens inválido.' }); return
      }
      const result = await listInventoryItems(request.query)
      response.status(200).json({
        itens: result.items.map((item) => ({
          id: item.id, nome: item.name, unidadeMedida: item.unit,
          categoria: { id: item.categoryId, nome: item.categoryName },
          quantidadeAtual: item.currentQuantity,
          quantidadeMinima: item.minimumQuantity,
          ...(item.targetQuantity !== undefined ? { quantidadeMeta: item.targetQuantity } : {}),
        })),
        page: result.page, limit: result.limit, total: result.total, totalPaginas: result.totalPages,
      })
    } catch (error) {
      if (error instanceof InventoryListValidationError) response.status(400).json({ erro: error.message })
      else if (error instanceof InventoryCampaignNotFoundError) response.status(404).json({ erro: 'Campanha não encontrada.' })
      else response.status(500).json({ erro: 'Não foi possível listar os itens em estoque.' })
    }
  }
}
