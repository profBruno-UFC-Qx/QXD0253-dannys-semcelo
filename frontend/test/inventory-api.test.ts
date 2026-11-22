import { beforeEach, describe, expect, it, vi } from 'vitest'
import { deactivateInventoryItem, InventoryApiError, listAllInventoryItems, listInventory, registerMovement, updateInventoryItem } from '../src/services/inventory-api'

const item = { id: 'item-1', nome: 'Arroz', unidadeMedida: 'kg', categoria: { id: 'cat-1', nome: 'Alimentos' }, quantidadeAtual: '12.500', quantidadeMinima: '5.000' }
function response(status: number, body: unknown) {
  return { ok: status >= 200 && status < 300, status, json: vi.fn().mockResolvedValue(body) }
}

describe('inventory API client', () => {
  beforeEach(() => vi.unstubAllGlobals())

  it('sends search, category, pagination and token, then maps the response', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response(200, { itens: [{ ...item, quantidadeMeta: '20.000' }], page: 1, limit: 20, total: 1, totalPaginas: 1 }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(listInventory('jwt', { search: ' Arroz ', categoryId: 'cat-1', campaignId: 'campaign-1' })).resolves.toMatchObject({ items: [{ name: 'Arroz', minimumQuantity: '5.000', targetQuantity: '20.000' }] })
    expect(fetchMock).toHaveBeenCalledWith('/api/itens?page=1&limit=20&busca=Arroz&categoria=cat-1&campanhaId=campaign-1', { signal: expect.any(AbortSignal), headers: { Authorization: 'Bearer jwt' } })
  })

  it('loads every page for the movement item selector', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response(200, { itens: [item], page: 1, limit: 100, total: 2, totalPaginas: 2 }))
      .mockResolvedValueOnce(response(200, { itens: [{ ...item, id: 'item-2', nome: 'Feijão' }], page: 2, limit: 100, total: 2, totalPaginas: 2 }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(listAllInventoryItems('jwt')).resolves.toHaveLength(2)
  })

  it('sends movement, item update and deactivation with the expected contracts', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response(201, { movimentacao: { id: 'move-1', itemId: 'item-1', tipo: 'SAIDA', quantidade: '2.000', quantidadeAtual: '10.500' } }))
      .mockResolvedValue(response(204, null))
    vi.stubGlobal('fetch', fetchMock)
    await expect(registerMovement('jwt', 'item-1', { type: 'SAIDA', quantity: ' 2 ', date: '2026-11-15', note: ' destino ' })).resolves.toMatchObject({ currentQuantity: '10.500' })
    await updateInventoryItem('jwt', 'item-1', { name: 'Arroz', unit: 'kg', categoryId: 'cat-1', minimumQuantity: '3' })
    await deactivateInventoryItem('jwt', 'item-1')
    expect(fetchMock.mock.calls[0]).toEqual(['/api/itens/item-1/movimentacao', expect.objectContaining({ method: 'POST', body: JSON.stringify({ tipo: 'SAIDA', quantidade: '2', ocorridaEm: '2026-11-15', observacao: 'destino' }) })])
    expect(fetchMock.mock.calls[1][1]).toMatchObject({ method: 'PUT', body: JSON.stringify({ nome: 'Arroz', unidadeMedida: 'kg', categoriaId: 'cat-1', quantidadeMinima: '3' }) })
    expect(fetchMock.mock.calls[2][1]).toMatchObject({ method: 'DELETE' })
  })

  it('reuses the movement key when the response is lost', async () => {
    const fetchMock = vi.fn().mockRejectedValueOnce(new TypeError('network lost'))
      .mockResolvedValue(response(201, { movimentacao: { id: 'move-retry', itemId: 'item-1', tipo: 'ENTRADA', quantidade: '1.000', quantidadeAtual: '13.500' } }))
    vi.stubGlobal('fetch', fetchMock)
    const input = { type: 'ENTRADA' as const, quantity: '1', date: '2026-11-21', note: '' }
    await expect(registerMovement('retry-token', 'item-1', input)).rejects.toThrow('Não foi possível conectar ao servidor.')
    await registerMovement('retry-token', 'item-1', input)
    expect(fetchMock.mock.calls[1][1].headers['Idempotency-Key']).toBe(fetchMock.mock.calls[0][1].headers['Idempotency-Key'])
  })
  it('preserves API errors and rejects malformed quantities in payloads', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(409, { erro: 'Estoque insuficiente.' })))
    await expect(deactivateInventoryItem('jwt', 'item-1')).rejects.toMatchObject<Partial<InventoryApiError>>({ status: 409, message: 'Estoque insuficiente.' })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(200, { itens: [{ ...item, quantidadeAtual: 'NaN' }], page: 1, limit: 20, total: 1, totalPaginas: 1 })))
    await expect(listInventory('jwt')).rejects.toThrow('Resposta inválida do inventário.')
  })
})
