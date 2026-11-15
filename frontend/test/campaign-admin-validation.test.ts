import { describe, expect, it } from 'vitest'
import { applyTextFormat, normalizeGoalQuantity, validateCampaignForm } from '../src/utils/campaign-admin-validation'

const validForm = () => ({
  title: '  Campanha  ', description: 'Descrição', photoUrl: 'https://exemplo.org/foto.png',
  startsAt: '2026-10-26', endsAt: '2026-10-26', goals: [{ itemId: 'item-1', targetQuantity: '1.250' }],
})

describe('validateCampaignForm', () => {
  it('normalizes decimal commas in goal quantities', () => {
    expect(normalizeGoalQuantity(' 12,5 ')).toBe('12.5')
    expect(normalizeGoalQuantity('1,2,3')).toBe('1,2,3')
    expect(validateCampaignForm({ ...validForm(), goals: [{ itemId: 'item-1', targetQuantity: '2,5' }] })).toBeNull()
  })
  it('applies the supported description formats and returns the cursor position', () => {
    expect(applyTextFormat('abc', 0, 3, 'bold')).toEqual({ text: '**abc**', cursor: 7 })
    expect(applyTextFormat('abc', 0, 3, 'italic').text).toBe('*abc*')
    expect(applyTextFormat('a\nb', 0, 3, 'list').text).toBe('- a\n- b')
  })
  it('accepts valid dates, URL and positive decimal goals', () => {
    expect(validateCampaignForm(validForm())).toBeNull()
  })

  it.each([
    [{ ...validForm(), title: '  ' }, 'Informe um título'],
    [{ ...validForm(), startsAt: '2026-02-30' }, 'data de início válida'],
    [{ ...validForm(), endsAt: '2026-10-25' }, 'igual ou posterior'],
    [{ ...validForm(), photoUrl: 'javascript:alert(1)' }, 'URL HTTP ou HTTPS'],
    [{ ...validForm(), goals: [{ itemId: 'item-1', targetQuantity: '0' }] }, 'quantidade positiva'],
    [{ ...validForm(), goals: [{ itemId: 'item-1', targetQuantity: '2' }, { itemId: 'item-1', targetQuantity: '3' }] }, 'Não repita'],
  ])('rejects invalid input with a useful message', (form, message) => {
    expect(validateCampaignForm(form)).toContain(message)
  })
})
