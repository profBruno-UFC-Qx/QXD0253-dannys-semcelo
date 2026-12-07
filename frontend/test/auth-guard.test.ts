import { describe, expect, it } from 'vitest'
import { createMemoryHistory, createRouter, type RouteRecordRaw } from 'vue-router'
import { createAuthGuard } from '../src/router/auth-guard'
import type { AuthUser } from '../src/types/auth'

const routes: RouteRecordRaw[] = [
  { path: '/', name: 'home', component: {} },
  { path: '/login', name: 'login', component: {} },
  { path: '/403', name: 'forbidden', component: {} },
  {
    path: '/admin',
    name: 'admin',
    component: {},
    meta: { requiresAuth: true, roles: ['ADMINISTRADOR'] },
  },
  {
    path: '/admin/usuarios',
    name: 'admin-users',
    component: {},
    meta: { requiresAuth: true, roles: ['ADMINISTRADOR'] },
  },
  {
    path: '/private',
    name: 'private',
    component: {},
    meta: { requiresAuth: true },
  },
]

function makeRouter(user: AuthUser | null) {
  const restoreSession = async () => user
  const router = createRouter({ history: createMemoryHistory(), routes })
  router.beforeEach(createAuthGuard(() => ({ user, restoreSession })))
  return router
}

describe('router authentication guard', () => {
  it('redirects visitors from protected routes to login and preserves the destination', async () => {
    const router = makeRouter(null)

    await router.push('/private?tab=history')

    expect(router.currentRoute.value.name).toBe('login')
    expect(router.currentRoute.value.query.returnTo).toBe('/private?tab=history')
  })

  it('redirects a donor away from the administrator route', async () => {
    const router = makeRouter({ id: 'donor-1', role: 'DOADOR' })

    await router.push('/admin')

    expect(router.currentRoute.value.name).toBe('forbidden')
  })

  it('allows an administrator through and leaves public routes available', async () => {
    const router = makeRouter({ id: 'admin-1', role: 'ADMINISTRADOR' })

    await router.push('/admin')
    expect(router.currentRoute.value.name).toBe('admin')

    await router.push('/admin/usuarios')
    expect(router.currentRoute.value.name).toBe('admin-users')

    await router.push('/')
    expect(router.currentRoute.value.name).toBe('home')
  })

  it('redirects volunteers away from the user management route', async () => {
    const router = makeRouter({ id: 'volunteer-1', role: 'VOLUNTARIO' })

    await router.push('/admin/usuarios')

    expect(router.currentRoute.value.name).toBe('forbidden')
  })

  it('blocks a protected route after logout while keeping public routes accessible', async () => {
    let user: AuthUser | null = { id: 'admin-1', role: 'ADMINISTRADOR' }
    const router = createRouter({ history: createMemoryHistory(), routes })
    router.beforeEach(createAuthGuard(() => ({
      get user() {
        return user
      },
      restoreSession: async () => user,
    })))

    await router.push('/admin')
    expect(router.currentRoute.value.name).toBe('admin')

    user = null
    await router.push('/')
    expect(router.currentRoute.value.name).toBe('home')

    await router.push('/admin')
    expect(router.currentRoute.value.name).toBe('login')
    expect(router.currentRoute.value.query.returnTo).toBe('/admin')
  })

  it('fails closed and redirects to login when session validation is unavailable', async () => {
    const router = createRouter({ history: createMemoryHistory(), routes })
    router.beforeEach(createAuthGuard(() => ({
      user: null,
      restoreSession: async () => {
        throw new Error('API indisponível')
      },
    })))

    await router.push('/private')

    expect(router.currentRoute.value.name).toBe('login')
    expect(router.currentRoute.value.query.reason).toBe('unavailable')
  })
})
