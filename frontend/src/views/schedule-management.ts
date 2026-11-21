import { ref, watch, type Ref } from 'vue'
import { listSchedules, updateScheduleStatus } from '../services/schedule-api'
import type { CreatedSchedule, ScheduleStatus, OperationalScheduleStatus } from '../types/schedule'
export function getAllowedNextStatuses(status: ScheduleStatus): OperationalScheduleStatus[] {
  if (status === 'PENDENTE') return ['CONFIRMADO', 'CANCELADO', 'RECUSADO']
  if (status === 'CONFIRMADO') return ['EM_ROTA', 'CANCELADO', 'RECUSADO']
  if (status === 'EM_ROTA') return ['COLETADO', 'CANCELADO', 'RECUSADO']
  if (status === 'COLETADO') return ['CONCLUIDO']
  return []
}
export function useScheduleManagement(token: Ref<string | null>, dependencies = { list: listSchedules, updateStatus: updateScheduleStatus }) {
  const schedules = ref<CreatedSchedule[]>([]), statusFilter = ref<ScheduleStatus | ''>(''), campaignFilter = ref(''), searchFilter = ref('')
  const page = ref(1), totalPages = ref(0), total = ref(0), loading = ref(false), errorMessage = ref(''), updatingId = ref<string | null>(null), updateErrorMessage = ref('')
  let requestId = 0
  async function load() {
    const current = ++requestId
    updateErrorMessage.value = ''
    const session = token.value
    if (!session) { schedules.value = []; total.value = 0; totalPages.value = 0; loading.value = false; return }
    loading.value = true; errorMessage.value = ''
    try {
      const result = await dependencies.list(session, { page: page.value, limit: 20, ...(statusFilter.value ? { status: statusFilter.value } : {}), ...(campaignFilter.value ? { campaignId: campaignFilter.value } : {}), ...(searchFilter.value.trim() ? { search: searchFilter.value.trim() } : {}) })
      if (current !== requestId || token.value !== session) return
      schedules.value = result.schedules; total.value = result.total; totalPages.value = result.totalPages
    } catch (error) { if (current === requestId && token.value === session) errorMessage.value = error instanceof Error ? error.message : 'Não foi possível carregar os agendamentos.' }
    finally { if (current === requestId) loading.value = false }
  }
  watch(token, () => { schedules.value = []; page.value = 1; void load() }, { immediate: true, flush: 'sync' })
  function setStatusFilter(value: ScheduleStatus | '') { statusFilter.value = value; page.value = 1; void load() }
  function setCampaignFilter(value: string) { campaignFilter.value = value; page.value = 1; void load() }
  function setSearchFilter(value: string) { searchFilter.value = value; page.value = 1; void load() }
  function resetFilters() { statusFilter.value = ''; campaignFilter.value = ''; searchFilter.value = ''; page.value = 1; void load() }
  function setPage(value: number) { page.value = value; void load() }
  async function changeScheduleStatus(id: string, status: OperationalScheduleStatus, notes?: string | null, itens?: Array<{ itemId: string; quantidadeRecebida: string }>): Promise<boolean> {
    const target = schedules.value.find((item) => item.id === id), session = token.value
    if (!target || !session || updatingId.value || !getAllowedNextStatuses(target.status).includes(status)) return false
    updatingId.value = id; updateErrorMessage.value = ''
    try {
      const updated = await dependencies.updateStatus(session, id, { status, ...(itens ? { itens } : {}), ...(notes !== undefined ? { observacoes: notes } : {}) })
      if (token.value !== session) return false
      // A pending listing may have read the status before this mutation committed.
      const hadPendingListing = loading.value
      const mutationVersion = ++requestId
      loading.value = false
      if (statusFilter.value && statusFilter.value !== updated.status) {
        if (schedules.value.some((item) => item.id === id)) { schedules.value = schedules.value.filter((item) => item.id !== id); total.value = Math.max(0, total.value - 1); totalPages.value = Math.ceil(total.value / 20); if (!schedules.value.length && page.value > 1) setPage(page.value - 1) }
      } else schedules.value = schedules.value.map((item) => item.id === id ? { ...item, ...updated, donor: updated.donor ?? item.donor, campaign: updated.campaign ?? item.campaign } : item)
      if (hadPendingListing && requestId === mutationVersion) void load()
      return true
    } catch (error) { if (token.value === session) updateErrorMessage.value = error instanceof Error ? error.message : 'Não foi possível atualizar o agendamento.'; return false }
    finally { updatingId.value = null }
  }
  return { schedules, statusFilter, campaignFilter, searchFilter, page, totalPages, total, loading, errorMessage, updatingId, updateErrorMessage, load, setStatusFilter, setCampaignFilter, setSearchFilter, resetFilters, setPage, changeScheduleStatus }
}
