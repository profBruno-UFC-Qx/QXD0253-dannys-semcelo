import { nextTick, ref } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import type { CampaignDetail } from '../src/types/campaign'
import type { UserProfile } from '../src/api/profile'
import { formatScheduleShift, formatScheduleStatus, formatZipCode, useScheduleCollection, validateScheduleDraft, type ScheduleDraft } from '../src/views/schedule-collection'
const campaign: CampaignDetail = { id: 'c', title: 'Campanha', description: 'Descrição', photoUrl: null, startsAt: '2026-11-01', endsAt: '2026-11-30', status: 'ATIVA', createdAt: '', items: [{ itemId: 'i', name: 'Arroz', unit: 'kg', targetQuantity: '20', receivedQuantity: '0', percentage: 0 }] }
const profile: UserProfile = { phone: null, notificationsActive: true, preferences: [], address: { street: 'Rua', number: null, complement: null, district: 'Centro', city: 'Quixadá', state: 'CE', zipCode: '63900000', reference: null } }
const draft: ScheduleDraft = { items: [{ itemId: 'i', quantity: '2,5' }], addressMode: 'profile', address: { street: '', number: '', complement: '', district: '', city: '', state: '', zipCode: '', reference: '' }, collectionDate: '2026-11-20', shift: 'MANHA', notes: '' }
async function settle() { await Promise.resolve(); await nextTick(); await Promise.resolve() }
describe('schedule collection', () => {
  it('validates quantities and date, and formats confirmation fields', () => {
    expect(validateScheduleDraft(draft, profile.address, campaign, '2026-11-18')).toBeNull()
    expect(validateScheduleDraft({ ...draft, items: [{ itemId: 'i', quantity: '0' }] }, profile.address, campaign, '2026-11-18')).toContain('quantidades positivas')
    expect(validateScheduleDraft({ ...draft, collectionDate: '2026-12-01' }, profile.address, campaign, '2026-11-18')).toContain('encerramento')
    expect(formatScheduleShift('MANHA')).toBe('Manhã (08h às 12h)')
    expect(formatScheduleStatus('PENDENTE')).toBe('Aguardando Confirmação')
    expect(formatZipCode('63900000')).toBe('63900-000')
  })
  it('loads campaign and profile together and submits a profile-address payload', async () => {
    const create = vi.fn().mockResolvedValue({ id: 'schedule' })
    const state = useScheduleCollection(ref('c'), ref('token'), { getCampaign: vi.fn().mockResolvedValue(campaign), getProfile: vi.fn().mockResolvedValue(profile), create } as never)
    await settle()
    expect(state.draft.value.addressMode).toBe('profile')
    state.draft.value.collectionDate = '2026-11-20'; state.draft.value.shift = 'MANHA'
    await state.submit()
    expect(create.mock.calls[0][1]).not.toHaveProperty('endereco')
    expect(state.createdSchedule.value?.id).toBe('schedule')
  })
})
