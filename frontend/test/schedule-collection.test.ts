import { nextTick, ref } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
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
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-11-18T12:00:00Z'))
  })
  afterEach(() => vi.useRealTimers())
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

  it.each(['success', 'failure'])('ignores a stale POST %s after navigation without clearing a newer submission', async (outcome) => {
    let resolveOld!: (value: never) => void
    let rejectOld!: (error: Error) => void
    let resolveNew!: (value: never) => void
    const oldRequest = new Promise((resolve, reject) => { resolveOld = resolve; rejectOld = reject })
    const newRequest = new Promise((resolve) => { resolveNew = resolve })
    const create = vi.fn().mockReturnValueOnce(oldRequest).mockReturnValueOnce(newRequest)
    const id = ref('c')
    const state = useScheduleCollection(id, ref('token'), {
      getCampaign: vi.fn().mockImplementation(async (campaignId: string) => ({ ...campaign, id: campaignId })),
      getProfile: vi.fn().mockResolvedValue(profile), create,
    } as never)
    await settle()
    state.draft.value.collectionDate = '2026-11-20'
    state.draft.value.shift = 'MANHA'
    const oldSubmission = state.submit()
    id.value = 'another'
    await settle()
    const newSubmission = state.submit()
    expect(state.submitting.value).toBe(true)
    if (outcome === 'success') resolveOld({ id: 'old' } as never)
    else rejectOld(new Error('Old request failed'))
    expect(await oldSubmission).toBe(false)
    expect(state.createdSchedule.value).toBeNull()
    expect(state.errorMessage.value).toBe('')
    expect(state.submitting.value).toBe(true)
    resolveNew({ id: 'new' } as never)
    expect(await newSubmission).toBe(true)
    expect(state.createdSchedule.value?.id).toBe('new')
    expect(state.submitting.value).toBe(false)
  })

  it('clears donor data and reloads the profile when the session changes', async () => {
    const token = ref<string | null>('first')
    const getProfile = vi.fn().mockResolvedValueOnce(profile).mockResolvedValueOnce({ ...profile, address: null })
    const state = useScheduleCollection(ref('c'), token, {
      getCampaign: vi.fn().mockResolvedValue(campaign), getProfile,
      create: vi.fn().mockResolvedValue({ id: 'first-confirmation' }),
    } as never)
    await settle()
    state.draft.value.collectionDate = '2026-11-20'
    state.draft.value.shift = 'MANHA'
    state.draft.value.address.street = 'Private street'
    state.draft.value.notes = 'Private note'
    await state.submit()
    token.value = 'second'
    expect(state.profileAddress.value).toBeNull()
    expect(state.createdSchedule.value).toBeNull()
    expect(state.draft.value.address.street).toBe('')
    expect(state.draft.value.notes).toBe('')
    await settle()
    expect(getProfile).toHaveBeenLastCalledWith('second')
    expect(state.draft.value.addressMode).toBe('new')
    token.value = null
    expect(state.campaign.value).toBeNull()
    expect(state.profile.value).toBeNull()
    expect(state.loading.value).toBe(false)
    expect(getProfile).toHaveBeenCalledTimes(2)
  })

  it('ignores a pending profile response after logout', async () => {
    let resolveProfile!: (value: unknown) => void
    const token = ref<string | null>('first')
    const state = useScheduleCollection(ref('c'), token, {
      getCampaign: vi.fn().mockResolvedValue(campaign),
      getProfile: vi.fn().mockImplementation(() => new Promise((resolve) => { resolveProfile = resolve })),
      create: vi.fn(),
    } as never)
    token.value = null
    resolveProfile(profile)
    await settle()
    expect(state.profile.value).toBeNull()
    expect(state.campaign.value).toBeNull()
    expect(state.errorMessage.value).toContain('sessão expirou')
  })

  it.each(['success', 'failure'])('ignores a pending POST %s after an account switch', async (outcome) => {
    let resolvePost!: (value: unknown) => void
    let rejectPost!: (error: Error) => void
    const token = ref<string | null>('first')
    const state = useScheduleCollection(ref('c'), token, {
      getCampaign: vi.fn().mockResolvedValue(campaign), getProfile: vi.fn().mockResolvedValue(profile),
      create: vi.fn().mockImplementation(() => new Promise((resolve, reject) => { resolvePost = resolve; rejectPost = reject })),
    } as never)
    await settle()
    state.draft.value.collectionDate = '2026-11-20'
    state.draft.value.shift = 'MANHA'
    const pending = state.submit()
    token.value = 'second'
    await settle()
    if (outcome === 'success') resolvePost({ id: 'old-confirmation' })
    else rejectPost(new Error('Old session error'))
    expect(await pending).toBe(false)
    expect(state.createdSchedule.value).toBeNull()
    expect(state.errorMessage.value).toBe('')
    expect(state.submitting.value).toBe(false)
  })
})
