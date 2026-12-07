import { nextTick, ref } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CampaignDetail } from '../src/types/campaign'
import type { UserProfile } from '../src/api/profile'
import { CampaignApiError } from '../src/services/campaign-api'
import {
  formatScheduleShift,
  formatScheduleStatus,
  formatZipCode,
  getEarliestAvailableDate,
  isShiftPastForDate,
  normalizeScheduleQuantity,
  useScheduleCollection,
  validateScheduleDraft,
  validateScheduleFields,
  type ScheduleDraft,
} from '../src/views/schedule-collection'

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

  it('normalizes quantities with commas and leading zeros and validates individual fields', () => {
    expect(normalizeScheduleQuantity('05')).toBe('5')
    expect(normalizeScheduleQuantity('00,5')).toBe('0.5')
    expect(normalizeScheduleQuantity('.75')).toBe('0.75')
    expect(normalizeScheduleQuantity('0')).toBe('0')

    const result = validateScheduleFields(
      {
        items: [{ itemId: 'i', quantity: '1.2345' }],
        addressMode: 'new',
        address: {
          street: '',
          number: '',
          complement: '',
          district: '',
          city: '',
          state: 'ZZ',
          zipCode: '63900-',
          reference: '',
        },
        collectionDate: '2026-11-10',
        shift: '',
        notes: 'a'.repeat(1001),
      },
      null,
      campaign,
      '2026-11-18',
    )
    expect(result.valid).toBe(false)
    expect(result.errors.itemRows[0]?.quantity).toContain('quantidades positivas')
    expect(result.errors.address.street).toBeTruthy()
    expect(result.errors.address.district).toBeTruthy()
    expect(result.errors.address.city).toBeTruthy()
    expect(result.errors.address.state).toContain('UF válida')
    expect(result.errors.address.zipCode).toContain('CEP válido')
    expect(result.errors.collectionDate).toContain('anterior a hoje')
    expect(result.errors.shift).toContain('turno')
    expect(result.errors.notes).toContain('1000')
  })

  it('disables already chosen items in other rows and clears errors reactively after fix', async () => {
    const multiItemCampaign: CampaignDetail = {
      ...campaign,
      items: [
        { itemId: 'i1', name: 'Arroz', unit: 'kg', targetQuantity: '20', receivedQuantity: '0', percentage: 0 },
        { itemId: 'i2', name: 'Feijão', unit: 'kg', targetQuantity: '20', receivedQuantity: '0', percentage: 0 },
      ],
    }
    const state = useScheduleCollection(ref('c'), ref('token'), {
      getCampaign: vi.fn().mockResolvedValue(multiItemCampaign),
      getProfile: vi.fn().mockResolvedValue(profile),
      create: vi.fn(),
    } as never)
    await settle()
    state.addItem()
    expect(state.draft.value.items[1].itemId).toBe('i2')
    const optionsRow0 = state.getItemOptionsForRow(0)
    expect(optionsRow0.find((opt) => opt.value === 'i2')?.disable).toBe(true)
    expect(optionsRow0.find((opt) => opt.value === 'i1')?.disable).toBe(false)

    expect(await state.submit()).toBe(false)
    expect(state.fieldErrors.value.collectionDate).toBeTruthy()
    expect(state.fieldErrors.value.shift).toBeTruthy()

    state.draft.value.collectionDate = '2026-11-20'
    state.draft.value.shift = 'MANHA'
    await settle()
    expect(state.fieldErrors.value.collectionDate).toBeUndefined()
    expect(state.fieldErrors.value.shift).toBeUndefined()
    expect(state.errorMessage.value).toBe('')
  })

  it('blocks elapsed shifts on today and advances earliest date after 17:00 Fortaleza time', () => {
    // 11:59 Fortaleza (14:59 UTC): both shifts open today
    const beforeNoon = new Date('2026-11-18T14:59:00Z')
    expect(isShiftPastForDate('2026-11-18', 'MANHA', beforeNoon)).toBe(false)
    expect(isShiftPastForDate('2026-11-18', 'TARDE', beforeNoon)).toBe(false)
    expect(getEarliestAvailableDate(beforeNoon)).toBe('2026-11-18')

    // 15:55 Fortaleza (18:55 UTC): MANHA elapsed today, TARDE still open
    const afternoon = new Date('2026-11-18T18:55:00Z')
    expect(isShiftPastForDate('2026-11-18', 'MANHA', afternoon)).toBe(true)
    expect(isShiftPastForDate('2026-11-18', 'TARDE', afternoon)).toBe(false)
    expect(getEarliestAvailableDate(afternoon)).toBe('2026-11-18')

    const morningResult = validateScheduleFields(
      { ...baseDraft, collectionDate: '2026-11-18', shift: 'MANHA' },
      profile.address,
      campaign,
      '2026-11-18',
      afternoon,
    )
    expect(morningResult.valid).toBe(false)
    expect(morningResult.errors.shift).toContain('turno da manhã de hoje já foi encerrado')

    const afternoonResult = validateScheduleFields(
      { ...baseDraft, collectionDate: '2026-11-18', shift: 'TARDE' },
      profile.address,
      campaign,
      '2026-11-18',
      afternoon,
    )
    expect(afternoonResult.valid).toBe(true)

    // 17:00 Fortaleza (20:00 UTC): both shifts elapsed today, earliest date becomes tomorrow
    const afterFive = new Date('2026-11-18T20:00:00Z')
    expect(isShiftPastForDate('2026-11-18', 'MANHA', afterFive)).toBe(true)
    expect(isShiftPastForDate('2026-11-18', 'TARDE', afterFive)).toBe(true)
    expect(getEarliestAvailableDate(afterFive)).toBe('2026-11-19')

    const closedTodayResult = validateScheduleFields(
      { ...baseDraft, collectionDate: '2026-11-18', shift: 'TARDE' },
      profile.address,
      campaign,
      '2026-11-18',
      afterFive,
    )
    expect(closedTodayResult.valid).toBe(false)
    expect(closedTodayResult.errors.collectionDate).toContain('horários de coleta de hoje já foram encerrados')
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
