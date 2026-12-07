import { computed, ref, watch, type Ref } from 'vue'
import { getPublicCampaignDetail, CampaignApiError } from '../services/campaign-api'
import { getUserProfile } from '../api/profile'
import { createSchedule } from '../services/schedule-api'
import type { CampaignDetail } from '../types/campaign'
import type { CreateSchedulePayload, CreatedSchedule, ScheduleShift } from '../types/schedule'
import type { UserProfile } from '../api/profile'

export type ScheduleDraft = {
  items: Array<{ itemId: string; quantity: string }>
  addressMode: 'profile' | 'new'
  address: {
    street: string
    number: string
    complement: string
    district: string
    city: string
    state: string
    zipCode: string
    reference: string
  }
  collectionDate: string
  shift: ScheduleShift | ''
  notes: string
}

export type ScheduleItemRowError = {
  itemId?: string
  quantity?: string
}

export type ScheduleAddressFieldErrors = {
  street?: string
  district?: string
  city?: string
  state?: string
  zipCode?: string
}

export type ScheduleFieldErrors = {
  items?: string
  itemRows: Record<number, ScheduleItemRowError>
  addressMode?: string
  address: ScheduleAddressFieldErrors
  collectionDate?: string
  shift?: string
  notes?: string
}

export type ScheduleValidationResult = {
  valid: boolean
  firstError: string | null
  errors: ScheduleFieldErrors
}

export const BRAZILIAN_STATES = new Set([
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG',
  'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
])

export function createEmptyFieldErrors(): ScheduleFieldErrors {
  return { itemRows: {}, address: {} }
}

function createEmptyDraft(): ScheduleDraft {
  return {
    items: [],
    addressMode: 'new',
    address: {
      street: '',
      number: '',
      complement: '',
      district: '',
      city: '',
      state: '',
      zipCode: '',
      reference: '',
    },
    collectionDate: '',
    shift: '',
    notes: '',
  }
}

const decimalPattern = /^(?:0|[1-9]\d{0,8})(?:\.\d{1,3})?$/

export function normalizeScheduleQuantity(value: string): string {
  const cleaned = value.trim().replace(',', '.')
  if (!cleaned) return ''
  if (/^\.\d+$/.test(cleaned)) return `0${cleaned}`
  if (/^0+\d+(?:\.\d+)?$/.test(cleaned)) {
    const [integerPart = '0', fractionalPart] = cleaned.split('.')
    const stripped = integerPart.replace(/^0+/, '') || '0'
    return fractionalPart !== undefined ? `${stripped}.${fractionalPart}` : stripped
  }
  return cleaned
}

export const SHIFT_CUTOFF_HOUR = {
  MANHA: 12,
  TARDE: 17,
} as const

const fortalezaDateTimeFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Fortaleza',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

export function getFortalezaDateTime(now = new Date()): {
  date: string
  hour: number
  minute: number
} {
  const parts = fortalezaDateTimeFormatter.formatToParts(now)
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? '00'
  const year = get('year')
  const month = get('month')
  const day = get('day')
  const hour = Number(get('hour')) % 24
  const minute = Number(get('minute'))
  return { date: `${year}-${month}-${day}`, hour, minute }
}

export function getFortalezaBusinessDate(now = new Date()): string {
  return getFortalezaDateTime(now).date
}

export function getEarliestAvailableDate(now = new Date()): string {
  const current = getFortalezaDateTime(now)
  if (current.hour < SHIFT_CUTOFF_HOUR.TARDE) return current.date
  const next = new Date(`${current.date}T12:00:00Z`)
  next.setUTCDate(next.getUTCDate() + 1)
  return next.toISOString().slice(0, 10)
}

export function isShiftPastForDate(
  collectionDate: string,
  shift: ScheduleShift,
  now = new Date(),
): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(collectionDate)) return false
  const current = getFortalezaDateTime(now)
  if (collectionDate < current.date) return true
  if (collectionDate > current.date) return false
  return current.hour >= SHIFT_CUTOFF_HOUR[shift]
}

export function getCampaignScheduleUnavailability(
  campaign: CampaignDetail | null,
  today = getFortalezaBusinessDate(),
): string | null {
  if (!campaign) return null
  if (campaign.status !== 'ATIVA') {
    return 'Esta campanha não está aberta para novos agendamentos no momento.'
  }
  if (campaign.startsAt > today) {
    return 'Esta campanha ainda não iniciou o período de arrecadação.'
  }
  if (campaign.endsAt && campaign.endsAt < today) {
    return 'O prazo de arrecadação desta campanha foi encerrado.'
  }
  if (campaign.items.length === 0) {
    return 'Esta campanha ainda não possui itens cadastrados para doação.'
  }
  return null
}

export function validateScheduleFields(
  draft: ScheduleDraft,
  profileAddress: UserProfile['address'],
  campaign: CampaignDetail | null,
  today?: string,
  now = new Date(),
): ScheduleValidationResult {
  const current = getFortalezaDateTime(now)
  const referenceToday = today ?? current.date
  const errors = createEmptyFieldErrors()
  let firstError: string | null = null
  const recordError = (message: string) => {
    if (!firstError) firstError = message
  }

  const unavailability = getCampaignScheduleUnavailability(campaign, referenceToday)
  if (unavailability) {
    errors.items = unavailability
    recordError(unavailability)
  }

  if (!draft.items.length) {
    const msg = 'Selecione ao menos um item para doar.'
    errors.items = errors.items ?? msg
    recordError(msg)
  } else {
    const seenIds = new Set<string>()
    const acceptedIds = campaign ? new Set(campaign.items.map((entry) => entry.itemId)) : null

    draft.items.forEach((item, index) => {
      const rowError: ScheduleItemRowError = {}
      if (!item.itemId) {
        const msg = 'Selecione um item para cada quantidade informada.'
        rowError.itemId = msg
        recordError(msg)
      } else if (acceptedIds && !acceptedIds.has(item.itemId)) {
        const msg = 'Este item não está na lista de doações aceitas desta campanha.'
        rowError.itemId = msg
        recordError(msg)
      } else if (seenIds.has(item.itemId)) {
        const msg = 'Não repita o mesmo item na solicitação.'
        rowError.itemId = msg
        recordError(msg)
      } else {
        seenIds.add(item.itemId)
      }

      const quantity = normalizeScheduleQuantity(item.quantity)
      if (!decimalPattern.test(quantity) || Number(quantity) <= 0) {
        const msg = 'Informe quantidades positivas com até 3 casas decimais.'
        rowError.quantity = msg
        recordError(msg)
      }

      if (rowError.itemId || rowError.quantity) {
        errors.itemRows[index] = rowError
      }
    })
  }

  if (draft.addressMode === 'profile') {
    if (!profileAddress) {
      const msg = 'Você não possui endereço cadastrado no perfil. Informe um novo endereço.'
      errors.addressMode = msg
      recordError(msg)
    }
  } else {
    const address = draft.address
    if (!address.street.trim()) {
      const msg = 'Informe a rua ou logradouro.'
      errors.address.street = msg
      recordError(msg)
    }
    if (!address.district.trim()) {
      const msg = 'Informe o bairro.'
      errors.address.district = msg
      recordError(msg)
    }
    if (!address.city.trim()) {
      const msg = 'Informe a cidade.'
      errors.address.city = msg
      recordError(msg)
    }
    const uf = address.state.trim().toUpperCase()
    if (!BRAZILIAN_STATES.has(uf)) {
      const msg = 'Informe uma UF válida (ex.: CE).'
      errors.address.state = msg
      recordError(msg)
    }
    const zipDigits = address.zipCode.replace(/\D/g, '')
    if (!/^\d{8}$/.test(zipDigits)) {
      const msg = 'Informe um CEP válido com 8 dígitos.'
      errors.address.zipCode = msg
      recordError(msg)
    }
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.collectionDate)) {
    const msg = 'Informe uma data de coleta válida.'
    errors.collectionDate = msg
    recordError(msg)
  } else {
    const date = new Date(`${draft.collectionDate}T00:00:00Z`)
    if (
      !Number.isFinite(date.getTime())
      || date.toISOString().slice(0, 10) !== draft.collectionDate
      || draft.collectionDate < referenceToday
    ) {
      const msg = 'A data de coleta não pode ser anterior a hoje.'
      errors.collectionDate = msg
      recordError(msg)
    } else if (draft.collectionDate === referenceToday && current.hour >= SHIFT_CUTOFF_HOUR.TARDE) {
      const msg = 'Os horários de coleta de hoje já foram encerrados. Escolha uma data a partir de amanhã.'
      errors.collectionDate = msg
      recordError(msg)
    } else if (campaign?.endsAt && draft.collectionDate > campaign.endsAt) {
      const msg = 'A data de coleta não pode ultrapassar o encerramento da campanha.'
      errors.collectionDate = msg
      recordError(msg)
    }
  }

  if (draft.shift !== 'MANHA' && draft.shift !== 'TARDE') {
    const msg = 'Selecione um turno para a coleta.'
    errors.shift = msg
    recordError(msg)
  } else if (
    draft.collectionDate === referenceToday
    && current.hour >= SHIFT_CUTOFF_HOUR[draft.shift]
  ) {
    const msg = draft.shift === 'MANHA'
      ? 'O turno da manhã de hoje já foi encerrado. Selecione o turno da tarde ou outra data.'
      : 'O turno da tarde de hoje já foi encerrado. Selecione outra data.'
    errors.shift = msg
    recordError(msg)
  }

  if (draft.notes.trim().length > 1000) {
    const msg = 'As observações devem ter até 1000 caracteres.'
    errors.notes = msg
    recordError(msg)
  }

  return {
    valid: firstError === null,
    firstError,
    errors,
  }
}

export function validateScheduleDraft(
  draft: ScheduleDraft,
  profileAddress: UserProfile['address'],
  campaign: CampaignDetail | null,
  today?: string,
  now = new Date(),
): string | null {
  return validateScheduleFields(draft, profileAddress, campaign, today, now).firstError
}

export function formatScheduleShift(shift: ScheduleShift): string {
  return shift === 'MANHA' ? 'Manhã (08h às 12h)' : 'Tarde (13h às 17h)'
}

export function formatScheduleStatus(status: string): string {
  return status === 'PENDENTE' ? 'Aguardando Confirmação' : status
}

export function formatZipCode(zipCode: string): string {
  const digits = zipCode.replace(/\D/g, '')
  return digits.length === 8 ? `${digits.slice(0, 5)}-${digits.slice(5)}` : zipCode
}

export function useScheduleCollection(
  campaignId: Ref<string>,
  token: Ref<string | null>,
  dependencies = {
    getCampaign: getPublicCampaignDetail,
    getProfile: getUserProfile,
    create: createSchedule,
  },
) {
  const campaign = ref<CampaignDetail | null>(null)
  const profile = ref<UserProfile | null>(null)
  const loading = ref(true)
  const submitting = ref(false)
  const notFound = ref(false)
  const errorMessage = ref('')
  const fieldErrors = ref<ScheduleFieldErrors>(createEmptyFieldErrors())
  const hasSubmitted = ref(false)
  const createdSchedule = ref<CreatedSchedule | null>(null)
  const retry = ref(0)
  const draft = ref<ScheduleDraft>(createEmptyDraft())
  const profileAddress = computed(() => profile.value?.address ?? null)
  const today = computed(() => getFortalezaBusinessDate())
  const earliestDate = computed(() => getEarliestAvailableDate())
  const campaignUnavailableReason = computed(() =>
    getCampaignScheduleUnavailability(campaign.value, today.value),
  )

  function isShiftUnavailable(shift: ScheduleShift): boolean {
    return isShiftPastForDate(draft.value.collectionDate, shift)
  }

  let request = 0

  watch([campaignId, token, retry], async ([id, sessionToken], [, previousToken]) => {
    const current = ++request
    loading.value = true
    notFound.value = false
    errorMessage.value = ''
    fieldErrors.value = createEmptyFieldErrors()
    hasSubmitted.value = false
    campaign.value = null
    profile.value = null
    createdSchedule.value = null
    submitting.value = false
    if (sessionToken !== previousToken) draft.value = createEmptyDraft()
    try {
      if (!sessionToken) throw new Error('Sua sessão expirou. Entre novamente.')
      const [loadedCampaign, loadedProfile] = await Promise.all([
        dependencies.getCampaign(id),
        dependencies.getProfile(sessionToken),
      ])
      if (request !== current) return
      campaign.value = loadedCampaign
      profile.value = loadedProfile
      draft.value.items = loadedCampaign.items.length
        ? [{ itemId: loadedCampaign.items[0].itemId, quantity: '1' }]
        : []
      draft.value.addressMode = loadedProfile.address ? 'profile' : 'new'
    } catch (error) {
      if (request !== current) return
      if (error instanceof CampaignApiError && error.status === 404) notFound.value = true
      else {
        errorMessage.value = error instanceof Error
          ? error.message
          : 'Não foi possível carregar o formulário.'
      }
    } finally {
      if (request === current) loading.value = false
    }
  }, { immediate: true, flush: 'sync' })

  // Se a data mudar para hoje após o encerramento do turno escolhido, limpa o turno inválido
  watch(
    () => draft.value.collectionDate,
    (nextDate) => {
      if (draft.value.shift && isShiftPastForDate(nextDate, draft.value.shift)) {
        draft.value.shift = ''
      }
    },
  )

  // Revalida em tempo real após primeira tentativa de envio para feedback imediato
  watch(
    draft,
    () => {
      if (!hasSubmitted.value || !campaign.value) return
      const validation = validateScheduleFields(
        draft.value,
        profileAddress.value,
        campaign.value,
      )
      fieldErrors.value = validation.errors
      errorMessage.value = validation.firstError ?? ''
    },
    { deep: true },
  )

  function getItemOptionsForRow(rowIndex: number) {
    const items = campaign.value?.items ?? []
    const usedElsewhere = new Set(
      draft.value.items
        .filter((_, idx) => idx !== rowIndex)
        .map((entry) => entry.itemId)
        .filter(Boolean),
    )
    return items.map((entry) => ({
      label: `${entry.name} (${entry.unit})`,
      value: entry.itemId,
      disable: usedElsewhere.has(entry.itemId),
    }))
  }

  function addItem() {
    const used = new Set(draft.value.items.map((entry) => entry.itemId).filter(Boolean))
    const nextAvailable = campaign.value?.items.find((entry) => !used.has(entry.itemId))
    draft.value.items.push({ itemId: nextAvailable?.itemId ?? '', quantity: '1' })
  }

  function removeItem(index: number) {
    draft.value.items.splice(index, 1)
  }

  async function submit(): Promise<boolean> {
    if (submitting.value) return false
    hasSubmitted.value = true
    errorMessage.value = ''
    const validation = validateScheduleFields(
      draft.value,
      profileAddress.value,
      campaign.value,
    )
    fieldErrors.value = validation.errors
    if (!validation.valid) {
      errorMessage.value = validation.firstError ?? 'Revise os campos do formulário.'
      return false
    }
    if (!token.value || !campaign.value) {
      errorMessage.value = 'Sua sessão expirou. Entre novamente.'
      return false
    }

    const address = draft.value.address
    const payload: CreateSchedulePayload = {
      campanhaId: campaign.value.id,
      dataColeta: draft.value.collectionDate,
      turno: draft.value.shift as ScheduleShift,
      usarEnderecoPerfil: draft.value.addressMode === 'profile',
      ...(draft.value.addressMode === 'new'
        ? {
            endereco: {
              rua: address.street.trim(),
              numero: address.number.trim() || null,
              complemento: address.complement.trim() || null,
              bairro: address.district.trim(),
              cidade: address.city.trim(),
              uf: address.state.trim().toUpperCase(),
              cep: address.zipCode.replace(/\D/g, ''),
              pontoReferencia: address.reference.trim() || null,
            },
          }
        : {}),
      itens: draft.value.items.map((item) => ({
        itemId: item.itemId,
        quantidadePrevista: normalizeScheduleQuantity(item.quantity),
      })),
      observacoes: draft.value.notes.trim() || null,
    }

    const currentRequest = request
    const submittedCampaignId = campaignId.value
    const sessionToken = token.value
    const isCurrentRequest = () =>
      request === currentRequest
      && campaignId.value === submittedCampaignId
      && token.value === sessionToken

    submitting.value = true
    try {
      const created = await dependencies.create(sessionToken, payload)
      if (!isCurrentRequest()) return false
      createdSchedule.value = created
      fieldErrors.value = createEmptyFieldErrors()
      hasSubmitted.value = false
      return true
    } catch (error) {
      if (isCurrentRequest()) {
        errorMessage.value = error instanceof Error
          ? error.message
          : 'Não foi possível criar o agendamento.'
      }
      return false
    } finally {
      if (isCurrentRequest()) submitting.value = false
    }
  }

  return {
    campaign,
    profile,
    profileAddress,
    draft,
    loading,
    submitting,
    notFound,
    errorMessage,
    fieldErrors,
    hasSubmitted,
    today,
    earliestDate,
    campaignUnavailableReason,
    createdSchedule,
    isShiftUnavailable,
    getItemOptionsForRow,
    addItem,
    removeItem,
    submit,
    reload: () => {
      retry.value += 1
    },
  }
}
