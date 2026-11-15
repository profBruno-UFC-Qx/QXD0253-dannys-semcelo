import { describe, expect, it } from 'vitest'
import { inventoryLevel } from '../src/views/inventory'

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
