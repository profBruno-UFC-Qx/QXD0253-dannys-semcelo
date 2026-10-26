import type { NavigationGuard } from 'vue-router'
import type { AuthUser } from '../types/auth'

type AuthSession = {
  user: AuthUser | null
  restoreSession: () => Promise<AuthUser | null>
}

export function createAuthGuard(getAuth: () => AuthSession): NavigationGuard {
  return async (to) => {
    if (!to.meta.requiresAuth) {
      return true
    }

    const auth = getAuth()
    let user = auth.user
    if (!user) {
      try {
        user = await auth.restoreSession()
      } catch {
        return {
          name: 'login',
          query: { returnTo: to.fullPath, reason: 'unavailable' },
        }
      }
    }

    if (!user) {
      return { name: 'login', query: { returnTo: to.fullPath } }
    }

    if (to.meta.roles && !to.meta.roles.includes(user.role)) {
      return { name: 'forbidden' }
    }

    return true
  }
}
