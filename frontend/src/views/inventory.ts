export type InventoryLevel = 'OK' | 'BAIXO' | 'CRITICO' | 'SEM_MINIMO'
export type MovementType = 'ENTRADA' | 'SAIDA'
export type MovementInput = { itemId: string; type: MovementType; quantity: string; date: string; note: string }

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

export function normalizeMovementQuantity(value: string): string {
  const trimmed = value.trim()
  return trimmed.includes(',') && !trimmed.includes('.') && (trimmed.match(/,/g) ?? []).length === 1
    ? trimmed.replace(',', '.') : trimmed
}

function validCalendarDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return false
  const [, year, month, day] = match
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)))
  return date.getUTCFullYear() === Number(year) && date.getUTCMonth() + 1 === Number(month) && date.getUTCDate() === Number(day)
}

export function validateMovement(input: MovementInput, currentQuantity?: string): { quantity: string; error: string } {
  const quantity = normalizeMovementQuantity(input.quantity)
  if (!input.itemId) return { quantity, error: 'Selecione um item do estoque.' }
  if (!/^(?:0|[1-9]\d{0,8})(?:\.\d{1,3})?$/.test(quantity) || Number(quantity) <= 0) {
    return { quantity, error: 'Informe uma quantidade positiva com até três casas decimais.' }
  }
  if (!validCalendarDate(input.date)) return { quantity, error: 'Informe uma data válida.' }
  if (input.note.trim().length > 1000) return { quantity, error: 'A observação deve ter até 1000 caracteres.' }
  const amount = thousandths(quantity)
  if (input.type === 'SAIDA' && currentQuantity !== undefined && amount > thousandths(currentQuantity)) {
    return { quantity, error: 'A quantidade solicitada excede o estoque atual deste item.' }
  }
  if (input.type === 'ENTRADA' && currentQuantity !== undefined && amount + thousandths(currentQuantity) > 999999999999) {
    return { quantity, error: 'A quantidade informada excede a capacidade máxima de estoque do item.' }
  }
  return { quantity, error: '' }
}

export function filterMovementItems<T extends { id: string; name: string; category: { id: string; name: string } }>(items: T[], search: string, categoryId: string): T[] {
  const query = search.trim().toLocaleLowerCase('pt-BR')
  return items.filter((item) => (!categoryId || item.category.id === categoryId)
    && (!query || `${item.name} ${item.category.name} ${item.id}`.toLocaleLowerCase('pt-BR').includes(query)))
}

export function isHighImpactEntry(type: MovementType, item?: { currentQuantity: string; minimumQuantity: string | null }): boolean {
  if (type !== 'ENTRADA' || !item) return false
  const level = inventoryLevel(item.currentQuantity, item.minimumQuantity)
  return level === 'BAIXO' || level === 'CRITICO'
}
