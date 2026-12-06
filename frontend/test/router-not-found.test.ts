import { describe, expect, it, vi } from 'vitest'

vi.mock('../src/views/NotFoundView.vue', () => ({ default: { template: '<div>404</div>' } }))

vi.mock('vue-router', async (importOriginal) => {
  const router = await importOriginal<typeof import('vue-router')>()
  return { ...router, createWebHistory: () => router.createMemoryHistory() }
})

import router from '../src/router'

describe('rotas inexistentes', () => {
  it.each(['/pagina-inexistente', '/admin/inexistente', '/campanhas/123/inexistente'])(
    'exibe a página 404 para %s',
    async (path) => {
      await router.push(path)
      expect(router.currentRoute.value.name).toBe('not-found')
      expect(router.currentRoute.value.path).toBe(path)
      expect(router.currentRoute.value.meta.requiresAuth).toBeUndefined()
    },
  )

  it('preserva a resolução das rotas existentes', () => {
    expect(router.resolve('/').matched).toHaveLength(1)
    expect(router.resolve('/campanhas/123').name).toBe('campaign-detail')
    expect(router.resolve('/admin').name).toBe('admin')
    expect(router.resolve('/admin/agendamentos').name).toBe('schedule-management')
  })
})
