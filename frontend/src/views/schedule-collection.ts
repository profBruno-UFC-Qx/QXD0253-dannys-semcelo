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
  address: { street: string; number: string; complement: string; district: string; city: string; state: string; zipCode: string; reference: string }
  collectionDate: string
  shift: ScheduleShift | ''
  notes: string
}
function createEmptyDraft(): ScheduleDraft {
  return {
    items: [], addressMode: 'new',
    address: { street: '', number: '', complement: '', district: '', city: '', state: '', zipCode: '', reference: '' },
    collectionDate: '', shift: '', notes: '',
  }
}
const decimalPattern = /^(?:0|[1-9]\d{0,8})(?:\.\d{1,3})?$/
export function normalizeScheduleQuantity(value: string): string { return value.trim().replace(',', '.') }
export function validateScheduleDraft(draft: ScheduleDraft, profileAddress: UserProfile['address'], campaign: CampaignDetail | null, today = businessDate()): string | null {
  if (!draft.items.length) return 'Selecione ao menos um item para doar.'
  const ids = new Set<string>()
  for (const item of draft.items) {
    if (!item.itemId) return 'Selecione um item para cada quantidade informada.'
    if (ids.has(item.itemId)) return 'Não repita o mesmo item na solicitação.'
    ids.add(item.itemId)
    const quantity = normalizeScheduleQuantity(item.quantity)
    if (!decimalPattern.test(quantity) || Number(quantity) <= 0) return 'Informe quantidades positivas com até 3 casas decimais.'
  }
  if (draft.addressMode === 'profile' && !profileAddress) return 'Você não possui endereço cadastrado no perfil. Informe um novo endereço.'
  if (draft.addressMode === 'new') {
    const address = draft.address
    if (!address.street.trim() || !address.district.trim() || !address.city.trim() || !/^[A-Za-z]{2}$/.test(address.state.trim()) || !/^\d{8}$/.test(address.zipCode.replace(/\D/g, ''))) return 'Revise os campos obrigatórios do endereço.'
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.collectionDate)) return 'Informe uma data de coleta válida.'
  const date = new Date(`${draft.collectionDate}T00:00:00Z`)
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== draft.collectionDate || draft.collectionDate < today) return 'A data de coleta não pode ser anterior a hoje.'
  if (campaign?.endsAt && draft.collectionDate > campaign.endsAt) return 'A data de coleta não pode ultrapassar o encerramento da campanha.'
  if (draft.shift !== 'MANHA' && draft.shift !== 'TARDE') return 'Selecione um turno para a coleta.'
  if (draft.notes.trim().length > 1000) return 'As observações devem ter até 1000 caracteres.'
  return null
}
function businessDate(): string { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Fortaleza', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()) }
export function formatScheduleShift(shift: ScheduleShift): string { return shift === 'MANHA' ? 'Manhã (08h às 12h)' : 'Tarde (13h às 17h)' }
export function formatScheduleStatus(status: string): string { return status === 'PENDENTE' ? 'Aguardando Confirmação' : status }
export function formatZipCode(zipCode: string): string { const digits = zipCode.replace(/\D/g, ''); return digits.length === 8 ? `${digits.slice(0, 5)}-${digits.slice(5)}` : zipCode }
export function useScheduleCollection(campaignId: Ref<string>, token: Ref<string | null>, dependencies = { getCampaign: getPublicCampaignDetail, getProfile: getUserProfile, create: createSchedule }) {
  const campaign = ref<CampaignDetail | null>(null)
  const profile = ref<UserProfile | null>(null)
  const loading = ref(true)
  const submitting = ref(false)
  const notFound = ref(false)
  const errorMessage = ref('')
  const createdSchedule = ref<CreatedSchedule | null>(null)
  const retry = ref(0)
  const draft = ref<ScheduleDraft>(createEmptyDraft())
  const profileAddress = computed(() => profile.value?.address ?? null)
  let request = 0
  watch([campaignId, token, retry], async ([id, sessionToken], [, previousToken]) => {
    const current = ++request
    loading.value = true
    notFound.value = false
    errorMessage.value = ''
    campaign.value = null
    profile.value = null
    createdSchedule.value = null
    submitting.value = false
    if (sessionToken !== previousToken) draft.value = createEmptyDraft()
    try {
      if (!sessionToken) throw new Error('Sua sessão expirou. Entre novamente.')
      const [loadedCampaign, loadedProfile] = await Promise.all([dependencies.getCampaign(id), dependencies.getProfile(sessionToken)])
      if (request !== current) return
      campaign.value = loadedCampaign; profile.value = loadedProfile
      draft.value.items = loadedCampaign.items.length ? [{ itemId: loadedCampaign.items[0].itemId, quantity: '1' }] : []
      draft.value.addressMode = loadedProfile.address ? 'profile' : 'new'
    } catch (error) {
      if (request !== current) return
      if (error instanceof CampaignApiError && error.status === 404) notFound.value = true
      else errorMessage.value = error instanceof Error ? error.message : 'Não foi possível carregar o formulário.'
    } finally { if (request === current) loading.value = false }
  }, { immediate: true, flush: 'sync' })
  function addItem() { draft.value.items.push({ itemId: '', quantity: '1' }) }
  function removeItem(index: number) { draft.value.items.splice(index, 1) }
  async function submit(): Promise<boolean> {
    if (submitting.value) return false
    errorMessage.value = ''
    const error = validateScheduleDraft(draft.value, profileAddress.value, campaign.value)
    if (error) { errorMessage.value = error; return false }
    if (!token.value || !campaign.value) { errorMessage.value = 'Sua sessão expirou. Entre novamente.'; return false }
    const address = draft.value.address
    const payload: CreateSchedulePayload = {
      campanhaId: campaign.value.id, dataColeta: draft.value.collectionDate, turno: draft.value.shift as ScheduleShift,
      usarEnderecoPerfil: draft.value.addressMode === 'profile',
      ...(draft.value.addressMode === 'new' ? { endereco: { rua: address.street.trim(), numero: address.number.trim() || null, complemento: address.complement.trim() || null, bairro: address.district.trim(), cidade: address.city.trim(), uf: address.state.trim().toUpperCase(), cep: address.zipCode.replace(/\D/g, ''), pontoReferencia: address.reference.trim() || null } } : {}),
      itens: draft.value.items.map((item) => ({ itemId: item.itemId, quantidadePrevista: normalizeScheduleQuantity(item.quantity) })),
      observacoes: draft.value.notes.trim() || null,
    }
    const currentRequest = request
    const submittedCampaignId = campaignId.value
    const sessionToken = token.value
    const isCurrentRequest = () => request === currentRequest
      && campaignId.value === submittedCampaignId && token.value === sessionToken
    submitting.value = true
    try {
      const created = await dependencies.create(sessionToken, payload)
      if (!isCurrentRequest()) return false
      createdSchedule.value = created
      return true
    } catch (error) {
      if (isCurrentRequest()) {
        errorMessage.value = error instanceof Error ? error.message : 'Não foi possível criar o agendamento.'
      }
      return false
    } finally {
      if (isCurrentRequest()) submitting.value = false
    }
  }
  return { campaign, profile, profileAddress, draft, loading, submitting, notFound, errorMessage, createdSchedule, addItem, removeItem, submit, reload: () => { retry.value += 1 } }
}
