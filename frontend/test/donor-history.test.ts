import { nextTick, ref } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import {
  canCancelSchedule,
  formatCompletedItemsSummary,
  formatHistoryCardDate,
  formatHistoryItemsSummary,
  formatScheduleItemsSummary,
  useDonorHistory,
} from '../src/views/donor-history'
import type { CreatedSchedule, ScheduleStatus } from '../src/types/schedule'
const schedule = { id: 'id', status: 'PENDENTE', items: [{ name: 'Arroz', unit: 'kg', expectedQuantity: '3' }] } as CreatedSchedule
async function settle() { await Promise.resolve(); await nextTick(); await Promise.resolve() }
describe('donor history', () => {
  it('discards a pending listing after cancellation and refreshes the active filter', async () => {
    let finishOld!: (value: unknown) => void
    let finishCancel!: (value: unknown) => void
    const list = vi.fn().mockResolvedValueOnce({ schedules: [schedule], total: 1, totalPages: 1 })
      .mockImplementationOnce(() => new Promise((resolve) => { finishOld = resolve }))
      .mockResolvedValueOnce({ schedules: [], total: 0, totalPages: 0 })
    const history = useDonorHistory(ref('token'), {
      list, cancel: vi.fn().mockImplementation(() => new Promise((resolve) => { finishCancel = resolve })),
    })
    await settle()
    const cancellation = history.cancelOwnSchedule('id')
    history.setStatusFilter('PENDENTE')
    finishCancel({ ...schedule, status: 'CANCELADO' })
    expect(await cancellation).toBe(true)
    await settle()
    finishOld({ schedules: [schedule], total: 1, totalPages: 1 })
    await settle()
    expect(history.schedules.value).toEqual([])
    expect(history.total.value).toBe(0)
    expect(list).toHaveBeenCalledTimes(3)
  })
  it('permits cancellation while pending or confirmed and formats items', () => {
    for (const status of ['PENDENTE', 'CONFIRMADO', 'EM_ROTA', 'COLETADO', 'CONCLUIDO', 'CANCELADO', 'RECUSADO'] as ScheduleStatus[]) expect(canCancelSchedule({ status })).toBe(status === 'PENDENTE' || status === 'CONFIRMADO')
    expect(formatScheduleItemsSummary(schedule.items)).toBe('3 kg de Arroz')
    const completed = {
      status: 'CONCLUIDO' as ScheduleStatus,
      items: [{ itemId: '1', name: 'Arroz', unit: 'kg', expectedQuantity: '10', receivedQuantity: '8' }],
    }
    expect(formatCompletedItemsSummary(completed.items)).toBe('8 kg de Arroz')
    expect(formatHistoryItemsSummary(completed)).toBe('8 kg de Arroz')
    expect(formatHistoryItemsSummary({ ...completed, status: 'PENDENTE' })).toBe('10 kg de Arroz')
    expect(formatHistoryCardDate('2026-07-12')).toBe('12 JUL 2026')
    expect(formatHistoryCardDate('2026-05-05')).toBe('05 MAI 2026')
  })
  it('loads schedules, filters and removes a cancelled pending schedule', async () => {
    const list = vi.fn().mockResolvedValue({ schedules: [schedule], total: 1, totalPages: 1 })
    const cancel = vi.fn().mockResolvedValue({ ...schedule, status: 'CANCELADO' })
    const history = useDonorHistory(ref('token'), { list, cancel })
    await settle()
    history.setStatusFilter('PENDENTE')
    await settle()
    expect(list).toHaveBeenLastCalledWith('token', { page: 1, limit: 20, status: 'PENDENTE' })
    list.mockResolvedValueOnce({ schedules: [], total: 0, totalPages: 0 })
    expect(await history.cancelOwnSchedule('id')).toBe(true)
    expect(history.schedules.value).toEqual([])
    expect(history.total.value).toBe(0)
    expect(await history.cancelOwnSchedule('id')).toBe(false)
    expect(cancel).toHaveBeenCalledTimes(1)
  })
  it('keeps cancelled items in the unfiltered view and rejects nonpending items', async () => {
    const confirmed = { ...schedule, id: 'confirmed', status: 'EM_ROTA' } as CreatedSchedule
    const list = vi.fn().mockResolvedValue({ schedules: [schedule, confirmed], total: 2, totalPages: 1 })
    const cancel = vi.fn().mockResolvedValue({ ...schedule, status: 'CANCELADO' })
    const history = useDonorHistory(ref('token'), { list, cancel })
    await settle()
    expect(await history.cancelOwnSchedule('confirmed')).toBe(false)
    expect(cancel).not.toHaveBeenCalled()
    expect(await history.cancelOwnSchedule('id')).toBe(true)
    expect(history.schedules.value[0].status).toBe('CANCELADO')
    expect(history.schedules.value).toHaveLength(2)
  })
  it('discards an older filter response', async () => {
    let resolveOld!: (value: unknown) => void
    const list = vi.fn()
      .mockResolvedValueOnce({ schedules: [], total: 0, totalPages: 0 })
      .mockImplementationOnce(() => new Promise((resolve) => { resolveOld = resolve }))
      .mockResolvedValueOnce({ schedules: [{ ...schedule, status: 'CONFIRMADO' }], total: 1, totalPages: 1 })
    const history = useDonorHistory(ref('token'), { list, cancel: vi.fn() })
    await settle()
    history.setStatusFilter('PENDENTE')
    history.setStatusFilter('CONFIRMADO')
    await settle()
    resolveOld({ schedules: [schedule], total: 1, totalPages: 1 })
    await settle()
    expect(history.schedules.value[0].status).toBe('CONFIRMADO')
  })
  it('reports list and cancel failures and clears the cancellation error on reload', async () => {
    const list = vi.fn().mockRejectedValueOnce(new Error('Lista indisponível'))
      .mockResolvedValue({ schedules: [schedule], total: 1, totalPages: 1 })
    const cancel = vi.fn().mockRejectedValue(new Error('Falha ao cancelar'))
    const history = useDonorHistory(ref('token'), { list, cancel })
    await settle()
    expect(history.errorMessage.value).toBe('Lista indisponível')
    await history.load()
    expect(await history.cancelOwnSchedule('id')).toBe(false)
    expect(history.cancelErrorMessage.value).toBe('Falha ao cancelar')
    history.setStatusFilter('PENDENTE')
    expect(history.cancelErrorMessage.value).toBe('')
    await settle()
  })
  it('returns to the preceding page after cancelling its last pending item', async () => {
    const list = vi.fn().mockImplementation(async (_token, options) => ({
      schedules: options.page === 2 ? [schedule] : [{ ...schedule, id: 'first' }],
      total: 21, totalPages: 2,
    }))
    const history = useDonorHistory(ref('token'), { list, cancel: vi.fn().mockResolvedValue({ ...schedule, status: 'CANCELADO' }) })
    await settle()
    history.setStatusFilter('PENDENTE')
    await settle()
    history.setPage(2)
    await settle()
    expect(await history.cancelOwnSchedule('id')).toBe(true)
    await settle()
    expect(history.page.value).toBe(1)
    expect(list).toHaveBeenLastCalledWith('token', { page: 1, limit: 20, status: 'PENDENTE' })
    expect(history.schedules.value[0].id).toBe('first')
  })
})
