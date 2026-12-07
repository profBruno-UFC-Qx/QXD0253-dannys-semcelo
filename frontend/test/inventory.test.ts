import { describe, expect, it } from 'vitest'
import { filterMovementItems, inventoryLevel, isHighImpactEntry, normalizeMovementQuantity, validateMovement } from '../src/views/inventory'

describe('inventoryLevel', () => {
  it('classifies stock against the configured minimum', () => {
    expect(inventoryLevel('450.000', '100.000')).toBe('OK')
    expect(inventoryLevel('120.000', '150.000')).toBe('BAIXO')
    expect(inventoryLevel('15.000', '50.000')).toBe('CRITICO')
  })

  it('handles boundaries and missing or zero minimums', () => {
    expect(inventoryLevel('100.000', '100.000')).toBe('OK')
    expect(inventoryLevel('50.000', '100.000')).toBe('BAIXO')
    expect(inventoryLevel('49.999', '100.000')).toBe('CRITICO')
    expect(inventoryLevel('0.000', null)).toBe('SEM_MINIMO')
    expect(inventoryLevel('0.000', '0.000')).toBe('OK')
  })
})

describe('inventory movements', () => {
  const input = { itemId: 'item-1', type: 'SAIDA' as const, quantity: '2,5', date: '2024-02-29', note: '' }
  it('normalizes decimal comma and validates positive quantities', () => {
    expect(normalizeMovementQuantity(' 2,5 ')).toBe('2.5')
    expect(validateMovement(input, '3.000')).toMatchObject({ quantity: '2.5', error: '' })
    expect(validateMovement({ ...input, quantity: '0' }, '3.000').error).toContain('positiva')
  })
  it('blocks withdrawals above stock and accepts exact balance', () => {
    expect(validateMovement({ ...input, quantity: '3.001' }, '3.000').error).toContain('excede')
    expect(validateMovement({ ...input, quantity: '3' }, '3.000').error).toBe('')
  })
  it('blocks entries above the supported capacity', () => {
    expect(validateMovement({ ...input, type: 'ENTRADA', quantity: '0.001' }, '999999999.999').error).toContain('capacidade')
  })
  it('validates civil dates and observations', () => {
    expect(validateMovement({ ...input, date: '2026-02-30' }, '3').error).toContain('data')
    expect(validateMovement({ ...input, note: 'x'.repeat(1001) }, '3').error).toContain('1000')
  })
  it('identifies impactful entries and filters items by name, category or ID', () => {
    expect(isHighImpactEntry('ENTRADA', { currentQuantity: '1', minimumQuantity: '10' })).toBe(true)
    expect(isHighImpactEntry('ENTRADA', { currentQuantity: '10', minimumQuantity: '10' })).toBe(false)
    const items = [{ id: 'abc-123', name: 'Arroz', category: { id: 'food', name: 'Alimentos' } }]
    expect(filterMovementItems(items, 'alimen', '').length).toBe(1)
    expect(filterMovementItems(items, 'abc', 'food').length).toBe(1)
    expect(filterMovementItems(items, 'abc', 'other')).toHaveLength(0)
  })
})
