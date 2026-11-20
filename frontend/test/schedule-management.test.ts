import { nextTick, ref } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import { getAllowedNextStatuses, useScheduleManagement } from '../src/views/schedule-management'
import type { CreatedSchedule } from '../src/types/schedule'
const schedule = { id: 'id', status: 'PENDENTE', campaign: { id: 'c', title: 'Campanha' }, donor: { id: 'd', name: 'Doador', email: 'd@example.test', phone: null } } as CreatedSchedule
async function settle() { await Promise.resolve(); await nextTick(); await Promise.resolve() }
describe('schedule management', () => {
  it('permits only forward operational transitions', () => {
    expect(getAllowedNextStatuses('PENDENTE')).toEqual(['CONFIRMADO', 'EM_ROTA', 'COLETADO', 'CANCELADO', 'RECUSADO'])
    expect(getAllowedNextStatuses('CONFIRMADO')).not.toContain('CONFIRMADO')
    expect(getAllowedNextStatuses('EM_ROTA')).not.toContain('CONFIRMADO')
    for (const status of ['COLETADO', 'CONCLUIDO', 'CANCELADO', 'RECUSADO'] as const) expect(getAllowedNextStatuses(status)).toEqual([])
  })
  it('forwards filters and removes items that leave the active status', async () => {
    const list = vi.fn().mockResolvedValue({ schedules: [schedule], total: 1, totalPages: 1 })
    const updateStatus = vi.fn().mockResolvedValue({ ...schedule, status: 'CONFIRMADO' })
    const state = useScheduleManagement(ref('token'), { list, updateStatus })
    await settle()
    state.setCampaignFilter('c'); state.setSearchFilter('Doador'); state.setStatusFilter('PENDENTE')
    await settle()
    expect(list).toHaveBeenLastCalledWith('token', { campaignId: 'c', search: 'Doador', status: 'PENDENTE', page: 1, limit: 20 })
    expect(await state.changeScheduleStatus('id', 'CONFIRMADO')).toBe(true)
    expect(state.schedules.value).toEqual([])
    expect(state.total.value).toBe(0)
  })
})
