export type CampaignFormValues = {
  title: string
  description: string
  photoUrl: string
  startsAt: string
  endsAt: string
  goals: Array<{ itemId: string; targetQuantity: string; itemName?: string; unit?: string }>
}

export function normalizeGoalQuantity(value: string): string {
  const trimmed = value.trim()
  return trimmed.includes(',') && !trimmed.includes('.') && (trimmed.match(/,/g) ?? []).length === 1 ? trimmed.replace(',', '.') : trimmed
}

export function applyTextFormat(text: string, selectionStart: number, selectionEnd: number, format: 'bold' | 'italic' | 'list'): { text: string; cursor: number } {
  const selected = text.slice(selectionStart, selectionEnd)
  if (format === 'list') {
    const content = selected || 'item'
    const replacement = content.split('\n').map((line) => `- ${line}`).join('\n')
    const result = `${text.slice(0, selectionStart)}${replacement}${text.slice(selectionEnd)}`
    return { text: result, cursor: selectionStart + replacement.length }
  }
  const marker = format === 'bold' ? '**' : '*'
  const replacement = `${marker}${selected || 'texto'}${marker}`
  return { text: `${text.slice(0, selectionStart)}${replacement}${text.slice(selectionEnd)}`, cursor: selectionStart + replacement.length }
}

function isCivilDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export function validateCampaignForm(values: CampaignFormValues): string | null {
  if (!values.title.trim() || values.title.trim().length > 255) return 'Informe um título com até 255 caracteres.'
  if (!values.description.trim()) return 'Informe a descrição da campanha.'
  if (!isCivilDate(values.startsAt)) return 'Informe uma data de início válida.'
  if (values.endsAt && !isCivilDate(values.endsAt)) return 'Informe uma data de encerramento válida.'
  if (values.endsAt && values.endsAt < values.startsAt) return 'A data de encerramento deve ser igual ou posterior à data de início.'
  if (values.photoUrl.trim()) {
    if (values.photoUrl.trim().length > 2048) return 'A URL da imagem pode ter até 2048 caracteres.'
    try {
      const url = new URL(values.photoUrl.trim())
      if (!['http:', 'https:'].includes(url.protocol)) return 'Informe uma URL HTTP ou HTTPS válida.'
    } catch {
      return 'Informe uma URL HTTP ou HTTPS válida.'
    }
  }
  const ids = new Set<string>()
  for (const goal of values.goals) {
    if (!goal.itemId) return 'Selecione um item para cada meta.'
    if (ids.has(goal.itemId)) return 'Não repita o mesmo item nas metas.'
    ids.add(goal.itemId)
    const quantity = normalizeGoalQuantity(goal.targetQuantity)
    if (!/^(?:0|[1-9]\d{0,8})(?:\.\d{1,3})?$/.test(quantity) || Number(quantity) <= 0) {
      return 'Informe uma quantidade positiva com até 9 dígitos inteiros e 3 decimais.'
    }
  }
  return null
}
