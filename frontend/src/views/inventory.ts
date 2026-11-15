export type InventoryLevel = 'OK' | 'BAIXO' | 'CRITICO' | 'SEM_MINIMO'

function thousandths(value: string): number {
  if (!/^(?:0|[1-9]\d{0,8})(?:\.\d{1,3})?$/.test(value)) throw new Error('Quantidade inválida no inventário.')
  const [whole, fraction = ''] = value.split('.')
  return Number(whole) * 1000 + Number(fraction.padEnd(3, '0'))
}

export function inventoryLevel(current: string, minimum: string | null): InventoryLevel {
  if (minimum === null) return 'SEM_MINIMO'
  const stock = thousandths(current)
  const threshold = thousandths(minimum)
  if (threshold === 0 || stock >= threshold) return 'OK'
  return stock * 2 < threshold ? 'CRITICO' : 'BAIXO'
}
