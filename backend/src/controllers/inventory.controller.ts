import { IdempotencyConflictError, IdempotencyValidationError } from '../repositories/idempotency.repository.js'
import type { RequestHandler } from 'express'
import { InventoryCapacityError, InventoryConflictError, InventoryNotFoundError, InventoryValidationError, registerMovement } from '../services/inventory.service.js'

export function createMovementHandler(): RequestHandler {
  return async (request, response) => {
    try {
      const body = request.body as Record<string, unknown>
      if (!body || typeof body !== 'object' || Array.isArray(body)
        || Object.keys(body).some((key) => !['tipo', 'quantidade', 'ocorridaEm', 'observacao'].includes(key))) {
        response.status(400).json({ erro: 'Corpo da movimentação inválido.' }); return
      }
      const itemId = request.params.id
      if (typeof itemId !== 'string') { response.status(400).json({ erro: 'Identificador do item inválido.' }); return }
      if (!request.user) { response.status(401).json({ erro: 'Autenticação obrigatória.' }); return }
      const movement = await registerMovement(itemId, request.user.id, body, undefined, request.get?.('Idempotency-Key'))
      response.status(201).json({ movimentacao: {
        id: movement.id, itemId: movement.itemId, responsavelId: movement.responsibleId,
        tipo: movement.type, quantidade: movement.quantity, ocorridaEm: movement.occurredAt,
        observacao: movement.note, quantidadeAtual: movement.quantityAfter,
      } })
    } catch (error) {
      if (error instanceof IdempotencyValidationError) response.status(400).json({ erro: error.message, codigo: 'IDEMPOTENCIA_INVALIDA' })
      else if (error instanceof IdempotencyConflictError) response.status(409).json({ erro: error.message, codigo: 'IDEMPOTENCIA_CONFLITO' })
      else if (error instanceof InventoryValidationError) response.status(400).json({ erro: error.message || 'Dados inválidos.' })
      else if (error instanceof InventoryNotFoundError) response.status(404).json({ erro: 'Item não encontrado ou inativo.' })
      else if (error instanceof InventoryConflictError) response.status(409).json({ erro: 'Estoque insuficiente.', codigo: 'ESTOQUE_INSUFICIENTE' })
      else if (error instanceof InventoryCapacityError) response.status(409).json({ erro: 'Limite do saldo de estoque excedido.', codigo: 'LIMITE_ESTOQUE_EXCEDIDO' })
      else if (typeof error === 'object' && error !== null && 'code' in error
        && ['P2034', '40P01'].includes(String(error.code))) {
        response.status(409).json({ erro: 'Conflito de movimentação. Tente novamente.', codigo: 'MOVIMENTACAO_CONCORRENTE' })
      }
      else response.status(500).json({ erro: 'Não foi possível registrar a movimentação.' })
    }
  }
}
