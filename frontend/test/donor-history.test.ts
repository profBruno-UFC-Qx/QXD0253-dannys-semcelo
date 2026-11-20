import { nextTick, ref } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import { canCancelSchedule, formatScheduleItemsSummary, useDonorHistory } from '../src/views/donor-history'
import type { CreatedSchedule, ScheduleStatus } from '../src/types/schedule'
const schedule = { id: 'id', status: 'PENDENTE', items: [{ name: 'Arroz', unit: 'kg', expectedQuantity: '3' }] } as CreatedSchedule
async function settle() { await Promise.resolve(); await nextTick(); await Promise.resolve() }
describe('donor history', () => {
  it('permits cancellation only while pending and formats items', () => {
    for (const status of ['PENDENTE', 'CONFIRMADO', 'EM_ROTA', 'COLETADO', 'CONCLUIDO', 'CANCELADO', 'RECUSADO'] as ScheduleStatus[]) expect(canCancelSchedule({ status })).toBe(status === 'PENDENTE')
    expect(formatScheduleItemsSummary(schedule.items)).toBe('3 kg de Arroz')
  })
  it('loads schedules, filters and removes a cancelled pending schedule', async () => {
    const list = vi.fn().mockResolvedValue({ schedules: [schedule], total: 1, totalPages: 1 })
    const cancel = vi.fn().mockResolvedValue({ ...schedule, status: 'CANCELADO' })
    const history = useDonorHistory(ref('token'), { list, cancel })
    await settle()
    history.setStatusFilter('PENDENTE')
    await settle()
    expect(list).toHaveBeenLastCalledWith('token', { page: 1, limit: 20, status: 'PENDENTE' })
    expect(await history.cancelPendingSchedule('id')).toBe(true)
    expect(history.schedules.value).toEqual([])
    expect(history.total.value).toBe(0)
    expect(await history.cancelPendingSchedule('id')).toBe(false)
    expect(cancel).toHaveBeenCalledTimes(1)
  })
})
