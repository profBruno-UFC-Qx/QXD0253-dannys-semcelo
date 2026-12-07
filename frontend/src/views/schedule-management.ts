import { ref, watch, type Ref } from 'vue'
import { listSchedules, updateScheduleStatus } from '../services/schedule-api'
import type { CreatedSchedule, ScheduleStatus, OperationalScheduleStatus } from '../types/schedule'

const PAGE_SIZE = 20
const nextStatuses: Record<ScheduleStatus, OperationalScheduleStatus[]> = {
  PENDENTE: ['CONFIRMADO', 'CANCELADO', 'RECUSADO'],
  CONFIRMADO: ['EM_ROTA', 'CANCELADO', 'RECUSADO'],
  EM_ROTA: ['COLETADO', 'CANCELADO', 'RECUSADO'],
  COLETADO: ['CONCLUIDO'],
  CONCLUIDO: [],
  CANCELADO: [],
  RECUSADO: [],
}

export function getAllowedNextStatuses(status: ScheduleStatus): OperationalScheduleStatus[] {
  return nextStatuses[status]
}

export function useScheduleManagement(
  token: Ref<string | null>,
  dependencies = { list: listSchedules, updateStatus: updateScheduleStatus },
) {
  const schedules = ref<CreatedSchedule[]>([])
  const statusFilter = ref<ScheduleStatus | ''>('')
  const campaignFilter = ref('')
  const searchFilter = ref('')
  const page = ref(1)
  const totalPages = ref(0)
  const total = ref(0)
  const loading = ref(false)
  const errorMessage = ref('')
  const updatingId = ref<string | null>(null)
  const updateErrorMessage = ref('')
  let requestId = 0

  async function load() {
    const current = ++requestId
    const session = token.value
    updateErrorMessage.value = ''
    errorMessage.value = ''
    if (!session) {
      schedules.value = []
      total.value = 0
      totalPages.value = 0
      loading.value = false
      return
    }
    loading.value = true
    try {
      const result = await dependencies.list(session, {
        page: page.value,
        limit: PAGE_SIZE,
        ...(statusFilter.value ? { status: statusFilter.value } : {}),
        ...(campaignFilter.value ? { campaignId: campaignFilter.value } : {}),
        ...(searchFilter.value.trim() ? { search: searchFilter.value.trim() } : {}),
      })
      if (current !== requestId || token.value !== session) return
      if (page.value > Math.max(1, result.totalPages)) {
        page.value = Math.max(1, result.totalPages)
        void load()
        return
      }
      schedules.value = result.schedules
      total.value = result.total
      totalPages.value = result.totalPages
    } catch (error) {
      if (current === requestId && token.value === session) {
        errorMessage.value = error instanceof Error ? error.message : 'Não foi possível carregar os agendamentos.'
      }
    } finally {
      if (current === requestId) loading.value = false
    }
  }

  function reloadFilters() {
    page.value = 1
    void load()
  }
  function setStatusFilter(value: ScheduleStatus | '') {
    statusFilter.value = value
    reloadFilters()
  }
  function setCampaignFilter(value: string) {
    campaignFilter.value = value
    reloadFilters()
  }
  function setSearchFilter(value: string) {
    searchFilter.value = value
    reloadFilters()
  }
  function resetFilters() {
    statusFilter.value = ''
    campaignFilter.value = ''
    searchFilter.value = ''
    reloadFilters()
  }
  function setPage(value: number) {
    page.value = value
    void load()
  }

  async function changeScheduleStatus(
    id: string,
    status: OperationalScheduleStatus,
    notes?: string | null,
    items?: Array<{ itemId: string; quantidadeRecebida: string }>,
  ): Promise<boolean> {
    const target = schedules.value.find((item) => item.id === id)
    const session = token.value
    if (!target || !session || updatingId.value || !getAllowedNextStatuses(target.status).includes(status)) return false
    updatingId.value = id
    updateErrorMessage.value = ''
    try {
      const updated = await dependencies.updateStatus(session, id, {
        status,
        ...(items ? { itens: items } : {}),
        ...(notes !== undefined ? { observacoes: notes } : {}),
      })
      if (token.value !== session) return false
      // Invalidate listings started before the status mutation committed.
      const hadPendingListing = loading.value
      ++requestId
      loading.value = false
      const leavesFilter = Boolean(statusFilter.value && statusFilter.value !== updated.status)
      if (leavesFilter) {
        schedules.value = schedules.value.filter((item) => item.id !== id)
        total.value = Math.max(0, total.value - 1)
        totalPages.value = Math.ceil(total.value / PAGE_SIZE)
        page.value = Math.min(page.value, Math.max(1, totalPages.value))
      } else {
        schedules.value = schedules.value.map((item) => item.id === id
          ? { ...item, ...updated, donor: updated.donor ?? item.donor, campaign: updated.campaign ?? item.campaign }
          : item)
      }
      // Refill from the server when removing a row shifts the following pages.
      if (leavesFilter || hadPendingListing) void load()
      return true
    } catch (error) {
      if (token.value === session) {
        updateErrorMessage.value = error instanceof Error ? error.message : 'Não foi possível atualizar o agendamento.'
      }
      return false
    } finally {
      if (token.value === session) updatingId.value = null
    }
  }

  watch(token, () => {
    schedules.value = []
    updatingId.value = null
    reloadFilters()
  }, { immediate: true, flush: 'sync' })

  return {
    schedules, statusFilter, campaignFilter, searchFilter, page, totalPages, total,
    loading, errorMessage, updatingId, updateErrorMessage,
    load, setStatusFilter, setCampaignFilter, setSearchFilter, resetFilters, setPage, changeScheduleStatus,
  }
}
