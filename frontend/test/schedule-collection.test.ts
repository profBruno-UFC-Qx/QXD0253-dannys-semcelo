import { nextTick, ref } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import type { CampaignDetail } from '../src/types/campaign'
import type { UserProfile } from '../src/api/profile'
import { CampaignApiError } from '../src/services/campaign-api'
import { formatScheduleShift, formatScheduleStatus, formatZipCode, useScheduleCollection, validateScheduleDraft, type ScheduleDraft } from '../src/views/schedule-collection'

const campaign: CampaignDetail = {
  id: 'c', title: 'Campanha', description: 'Descrição', photoUrl: null,
  startsAt: '2026-11-01', endsAt: '2026-11-30', status: 'ATIVA', createdAt: '',
  items: [{ itemId: 'i', name: 'Arroz', unit: 'kg', targetQuantity: '20', receivedQuantity: '0', percentage: 0 }],
}
const profile: UserProfile = {
  phone: null, notificationsActive: true, preferences: [],
  address: { street: 'Rua', number: null, complement: null, district: 'Centro', city: 'Quixadá', state: 'CE', zipCode: '63900000', reference: null },
}
const baseDraft: ScheduleDraft = {
  items: [{ itemId: 'i', quantity: '2,5' }], addressMode: 'profile',
  address: { street: '', number: '', complement: '', district: '', city: '', state: '', zipCode: '', reference: '' },
  collectionDate: '2026-11-20', shift: 'MANHA', notes: '',
}
async function settle() { await Promise.resolve(); await nextTick(); await Promise.resolve() }

describe('schedule collection', () => {
  it('validates quantities, duplicate items and campaign dates', () => {
    expect(validateScheduleDraft(baseDraft, profile.address, campaign, '2026-11-18')).toBeNull()
    expect(validateScheduleDraft({ ...baseDraft, items: [{ itemId: 'i', quantity: '0' }] }, profile.address, campaign, '2026-11-18')).toContain('quantidades positivas')
    expect(validateScheduleDraft({ ...baseDraft, items: [...baseDraft.items, { itemId: 'i', quantity: '1' }] }, profile.address, campaign, '2026-11-18')).toContain('Não repita')
    expect(validateScheduleDraft({ ...baseDraft, collectionDate: '2026-12-01' }, profile.address, campaign, '2026-11-18')).toContain('encerramento')
    expect(formatScheduleShift('MANHA')).toBe('Manhã (08h às 12h)')
    expect(formatScheduleStatus('PENDENTE')).toBe('Aguardando Confirmação')
    expect(formatZipCode('63900000')).toBe('63900-000')
  })

  it('loads campaign and profile and submits without duplicating the profile address', async () => {
    const create = vi.fn().mockResolvedValue({ id: 'schedule' })
    const state = useScheduleCollection(ref('c'), ref('token'), {
      getCampaign: vi.fn().mockResolvedValue(campaign), getProfile: vi.fn().mockResolvedValue(profile), create,
    } as never)
    await settle()
    expect(state.draft.value.addressMode).toBe('profile')
    state.draft.value.collectionDate = '2026-11-20'
    state.draft.value.shift = 'MANHA'
    await state.submit()
    expect(create.mock.calls[0][1]).not.toHaveProperty('endereco')
    expect(state.createdSchedule.value?.id).toBe('schedule')
  })

  it('uses new address mode when profile has no address and normalizes address in payload', async () => {
    const create = vi.fn().mockResolvedValue({ id: 'schedule' })
    const state = useScheduleCollection(ref('c'), ref('token'), {
      getCampaign: vi.fn().mockResolvedValue(campaign),
      getProfile: vi.fn().mockResolvedValue({ ...profile, address: null }),
      create,
    } as never)
    await settle()
    expect(state.draft.value.addressMode).toBe('new')
    Object.assign(state.draft.value.address, {
      street: ' Rua ', district: ' Centro ', city: ' Quixadá ', state: 'ce', zipCode: '63900-000',
    })
    state.draft.value.collectionDate = '2026-11-20'
    state.draft.value.shift = 'TARDE'
    await state.submit()
    expect(create.mock.calls[0][1]).toMatchObject({
      usarEnderecoPerfil: false,
      endereco: { rua: 'Rua', bairro: 'Centro', cidade: 'Quixadá', uf: 'CE', cep: '63900000' },
    })
  })

  it('marks missing campaign and reports API failures without creating confirmation', async () => {
    const missing = useScheduleCollection(ref('missing'), ref('token'), {
      getCampaign: vi.fn().mockRejectedValue(new CampaignApiError('missing', 404)),
      getProfile: vi.fn().mockResolvedValue(profile), create: vi.fn(),
    } as never)
    await settle()
    expect(missing.notFound.value).toBe(true)

    const state = useScheduleCollection(ref('c'), ref('token'), {
      getCampaign: vi.fn().mockResolvedValue(campaign), getProfile: vi.fn().mockResolvedValue(profile),
      create: vi.fn().mockRejectedValue(new Error('Campanha indisponível')),
    } as never)
    await settle()
    state.draft.value.collectionDate = '2026-11-20'
    state.draft.value.shift = 'MANHA'
    expect(await state.submit()).toBe(false)
    expect(state.createdSchedule.value).toBeNull()
    expect(state.errorMessage.value).toBe('Campanha indisponível')
  })

  it('clears the prior confirmation when route changes to another campaign', async () => {
    const id = ref('c')
    const create = vi.fn().mockResolvedValue({ id: 'schedule' })
    const getCampaign = vi.fn().mockResolvedValue(campaign)
    const state = useScheduleCollection(id, ref('token'), {
      getCampaign, getProfile: vi.fn().mockResolvedValue(profile), create,
    } as never)
    await settle()
    state.draft.value.collectionDate = '2026-11-20'
    state.draft.value.shift = 'MANHA'
    await state.submit()
    expect(state.createdSchedule.value).not.toBeNull()
    id.value = 'another'
    await settle()
    expect(state.createdSchedule.value).toBeNull()
  })
})
