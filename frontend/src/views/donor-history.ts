import { ref, watch, type Ref } from 'vue'
import { listSchedules, cancelSchedule } from '../services/schedule-api'
import type { CreatedSchedule, ScheduleStatus } from '../types/schedule'
import { formatCampaignQuantity } from './campaign-detail'

const SHORT_MONTHS_PT = [
  'JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN',
  'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ',
]

export function canCancelSchedule(schedule: Pick<CreatedSchedule, 'status'>): boolean {
  return schedule.status === 'PENDENTE' || schedule.status === 'CONFIRMADO'
}

export function formatScheduleItemsSummary(items: CreatedSchedule['items']): string {
  return items
    .map((item) => `${formatCampaignQuantity(item.expectedQuantity)} ${item.unit} de ${item.name}`)
    .join(', ')
}

export function formatCompletedItemsSummary(items: CreatedSchedule['items']): string {
  return items
    .map((item) => `${formatCampaignQuantity(item.receivedQuantity)} ${item.unit} de ${item.name}`)
    .join(', ')
}

export function formatHistoryItemsSummary(
  schedule: Pick<CreatedSchedule, 'status' | 'items'>,
): string {
  return schedule.status === 'CONCLUIDO'
    ? formatCompletedItemsSummary(schedule.items)
    : formatScheduleItemsSummary(schedule.items)
}

export function formatHistoryCardDate(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.slice(0, 10))
  if (!match) return isoDate
  const [, year, monthStr, day] = match
  const monthIndex = Number(monthStr) - 1
  const monthLabel = SHORT_MONTHS_PT[monthIndex]
  if (!monthLabel) return isoDate
  return `${day} ${monthLabel} ${year}`
}

export function useDonorHistory(
  token: Ref<string | null>,
  dependencies = { list: listSchedules, cancel: cancelSchedule },
) {
  const schedules = ref<CreatedSchedule[]>([])
  const statusFilter = ref<'' | ScheduleStatus>('')
  const page = ref(1)
  const totalPages = ref(0)
  const total = ref(0)
  const loading = ref(false)
  const errorMessage = ref('')
  const cancellingId = ref<string | null>(null)
  const cancelErrorMessage = ref('')
  let requestId = 0

  async function load() {
    const request = ++requestId
    cancelErrorMessage.value = ''
    const sessionToken = token.value
    if (!sessionToken) {
      schedules.value = []
      total.value = 0
      totalPages.value = 0
      loading.value = false
      return
    }
    loading.value = true
    errorMessage.value = ''
    try {
      const result = await dependencies.list(sessionToken, {
        page: page.value,
        limit: 20,
        ...(statusFilter.value ? { status: statusFilter.value } : {}),
      })
      if (request !== requestId || token.value !== sessionToken) return
      if (page.value > Math.max(1, result.totalPages)) {
        page.value = Math.max(1, result.totalPages)
        void load()
        return
      }
      schedules.value = result.schedules
      total.value = result.total
      totalPages.value = result.totalPages
    } catch (error) {
      if (request === requestId && token.value === sessionToken) {
        errorMessage.value = error instanceof Error
          ? error.message
          : 'Não foi possível carregar seu histórico.'
      }
    } finally {
      if (request === requestId) loading.value = false
    }
  }

  watch(token, () => {
    schedules.value = []
    cancellingId.value = null
    page.value = 1
    void load()
  }, { immediate: true, flush: 'sync' })

  function setStatusFilter(status: '' | ScheduleStatus) {
    statusFilter.value = status
    page.value = 1
    void load()
  }

  function setPage(next: number) {
    page.value = next
    void load()
  }

  async function cancelOwnSchedule(id: string): Promise<boolean> {
    const target = schedules.value.find((schedule) => schedule.id === id)
    if (!target || !canCancelSchedule(target) || cancellingId.value || !token.value) return false
    const sessionToken = token.value
    cancellingId.value = id
    cancelErrorMessage.value = ''
    try {
      const updated = await dependencies.cancel(sessionToken, id)
      if (token.value !== sessionToken) return false
      const hadPendingListing = loading.value
      const mutationVersion = ++requestId
      loading.value = false
      if (statusFilter.value && statusFilter.value !== updated.status && schedules.value.some((schedule) => schedule.id === id)) {
        schedules.value = schedules.value.filter((schedule) => schedule.id !== id)
        total.value = Math.max(0, total.value - 1)
        totalPages.value = Math.ceil(total.value / 20)
        if (schedules.value.length === 0 && page.value > 1) setPage(page.value - 1)
      } else {
        schedules.value = schedules.value.map((schedule) => (schedule.id === id ? updated : schedule))
      }
      if (requestId === mutationVersion && (hadPendingListing || (statusFilter.value && statusFilter.value !== updated.status))) void load()
      return true
    } catch (error) {
      if (token.value !== sessionToken) return false
      cancelErrorMessage.value = error instanceof Error
        ? error.message
        : 'Não foi possível cancelar o agendamento.'
      return false
    } finally {
      if (token.value === sessionToken) cancellingId.value = null
    }
  }

  return {
    schedules,
    statusFilter,
    page,
    totalPages,
    total,
    loading,
    errorMessage,
    cancellingId,
    cancelErrorMessage,
    setStatusFilter,
    setPage,
    cancelOwnSchedule,
    load,
  }
}
