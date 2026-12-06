import { nextTick, ref } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import { getAllowedNextStatuses, useScheduleManagement } from '../src/views/schedule-management'
import type { CreatedSchedule } from '../src/types/schedule'
const schedule = { id: 'id', status: 'PENDENTE', campaign: { id: 'c', title: 'Campanha' }, donor: { id: 'd', name: 'Doador', email: 'd@example.test', phone: null } } as CreatedSchedule
async function settle() { await Promise.resolve(); await nextTick(); await Promise.resolve() }
describe('schedule management', () => {
  it('permits only forward operational transitions', () => {
    expect(getAllowedNextStatuses('PENDENTE')).toEqual(['CONFIRMADO', 'CANCELADO', 'RECUSADO'])
    expect(getAllowedNextStatuses('CONFIRMADO')).not.toContain('CONFIRMADO')
    expect(getAllowedNextStatuses('EM_ROTA')).not.toContain('CONFIRMADO')
    for (const status of ['CONCLUIDO', 'CANCELADO', 'RECUSADO'] as const) expect(getAllowedNextStatuses(status)).toEqual([])
  })
  it('forwards filters and removes items that leave the active status', async () => {
    const list = vi.fn().mockResolvedValue({ schedules: [schedule], total: 1, totalPages: 1 })
    const updateStatus = vi.fn().mockResolvedValue({ ...schedule, status: 'CONFIRMADO' })
    const state = useScheduleManagement(ref('token'), { list, updateStatus })
    await settle()
    state.setCampaignFilter('c'); state.setSearchFilter('Doador'); state.setStatusFilter('PENDENTE')
    await settle()
    expect(list).toHaveBeenLastCalledWith('token', { campaignId: 'c', search: 'Doador', status: 'PENDENTE', page: 1, limit: 20 })
    list.mockResolvedValueOnce({ schedules: [], total: 0, totalPages: 0 })
    expect(await state.changeScheduleStatus('id', 'CONFIRMADO')).toBe(true)
    expect(state.schedules.value).toEqual([])
    expect(state.total.value).toBe(0)
  })

  it.each(['success', 'failure'])('discards stale listing %s after a status update and reloads the current filters', async (outcome) => {
    let resolveOld!: (value: unknown) => void
    let rejectOld!: (error: Error) => void
    let resolveUpdate!: (value: unknown) => void
    let resolveFresh!: (value: unknown) => void
    const list = vi.fn()
      .mockResolvedValueOnce({ schedules: [schedule], total: 1, totalPages: 1 })
      .mockImplementationOnce(() => new Promise((resolve, reject) => { resolveOld = resolve; rejectOld = reject }))
      .mockImplementationOnce(() => new Promise((resolve) => { resolveFresh = resolve }))
    const state = useScheduleManagement(ref('token'), {
      list,
      updateStatus: vi.fn().mockImplementation(() => new Promise((resolve) => { resolveUpdate = resolve })),
    })
    await settle()
    const mutation = state.changeScheduleStatus('id', 'CONFIRMADO')
    state.setCampaignFilter('c')
    resolveUpdate({ ...schedule, status: 'CONFIRMADO' })
    expect(await mutation).toBe(true)
    expect(state.schedules.value[0].status).toBe('CONFIRMADO')
    if (outcome === 'success') resolveOld({ schedules: [schedule], total: 1, totalPages: 1 })
    else rejectOld(new Error('Stale listing failed'))
    await settle()
    expect(state.schedules.value[0].status).toBe('CONFIRMADO')
    expect(state.errorMessage.value).toBe('')
    expect(state.loading.value).toBe(true)
    expect(list).toHaveBeenLastCalledWith('token', { page: 1, limit: 20, campaignId: 'c' })
    resolveFresh({ schedules: [{ ...schedule, status: 'CONFIRMADO' }], total: 1, totalPages: 1 })
    await settle()
    expect(state.loading.value).toBe(false)
    expect(state.schedules.value[0].status).toBe('CONFIRMADO')
  })
})

it('refills a filtered page when a status change removes the last pagination page', async () => {
  const schedules = Array.from({ length: 20 }, (_, index) => ({ ...schedule, id: String(index) }))
  const next = { ...schedule, id: 'next-page' }
  const list = vi.fn().mockResolvedValue({ schedules, total: 21, totalPages: 2 })
  const state = useScheduleManagement(ref('token'), { list, updateStatus: vi.fn().mockResolvedValue({ ...schedules[0], status: 'CONFIRMADO' }) })
  await settle()
  state.setStatusFilter('PENDENTE')
  await settle()
  list.mockResolvedValueOnce({ schedules: [...schedules.slice(1), next], total: 20, totalPages: 1 })
  expect(await state.changeScheduleStatus('0', 'CONFIRMADO')).toBe(true)
  await settle()
  expect(state.schedules.value).toHaveLength(20)
  expect(state.schedules.value.at(-1)?.id).toBe('next-page')
  expect(state.totalPages.value).toBe(1)
})

it('keeps the operational transitions aligned with the backend policy', async () => {
  const { allowedNextStatuses, donorEditableStatuses } = await import('../../backend/src/domain/schedule-policy')
  const { canCancelSchedule } = await import('../src/views/donor-history')
  for (const status of Object.keys(allowedNextStatuses) as Array<keyof typeof allowedNextStatuses>) {
    expect(getAllowedNextStatuses(status)).toEqual(allowedNextStatuses[status])
    expect(canCancelSchedule({ status })).toBe(donorEditableStatuses.includes(status))
  }
})
