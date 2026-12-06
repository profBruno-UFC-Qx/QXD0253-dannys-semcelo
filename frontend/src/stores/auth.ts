import { fetchWithTimeout as fetch } from '../services/http-client'
import { defineStore } from 'pinia'
import { ref } from 'vue'
import { isUserRole, type AuthUser, type RegisteredUser } from '../types/auth'

const tokenStorageKey = 'conecta-sertao-token'

function parseUser(value: unknown): AuthUser | null {
  if (typeof value !== 'object' || value === null || !('id' in value)) {
    return null
  }

  const id = value.id
  const role = ('role' in value ? value.role : undefined)
    ?? ('papel' in value ? value.papel : undefined)
  if (typeof id !== 'string' || id.length === 0 || !isUserRole(role)) {
    return null
  }

  const name = 'nome' in value ? value.nome : undefined
  return { id, role, ...(typeof name === 'string' ? { name } : {}) }
}

function parseRegisteredUser(value: unknown): RegisteredUser | null {
  if (typeof value !== 'object' || value === null) {
    return null
  }

  const user = value as Record<string, unknown>
  const parsedUser = parseUser(user)
  if (
    !parsedUser
    || typeof user.nome !== 'string'
    || typeof user.email !== 'string'
    || typeof user.criadoEm !== 'string'
  ) {
    return null
  }

  return {
    ...parsedUser,
    name: user.nome,
    email: user.email,
    createdAt: user.criadoEm,
  }
}

async function responseError(response: Response, fallback: string): Promise<Error> {
  try {
    const body: unknown = await response.json()
    if (typeof body === 'object' && body !== null && 'erro' in body && typeof body.erro === 'string') {
      return new Error(body.erro)
    }
  } catch {
    // Use the fallback message when the server did not return a JSON error.
  }

  return new Error(fallback)
}

export const useAuthStore = defineStore('auth', () => {
  const user = ref<AuthUser | null>(null)
  const token = ref<string | null>(null)
  const initialized = ref(false)
  const sessionUnavailable = ref(false)
  const sessionInvalidation = ref(0)
  let sessionRevision = 0
  let restorePromise: Promise<AuthUser | null> | null = null
  let restorePromiseToken: string | null = null

  function tokenStorage(): Storage {
    return window.localStorage ?? window.sessionStorage
  }

  function readStoredToken(): string | null {
    const persistentStorage = window.localStorage
    if (!persistentStorage) return window.sessionStorage.getItem(tokenStorageKey)

    const storage = tokenStorage()
    const persistedToken = storage.getItem(tokenStorageKey)
    const legacyToken = window.sessionStorage.getItem(tokenStorageKey)
    window.sessionStorage.removeItem(tokenStorageKey)

    if (persistedToken) return persistedToken
    if (!legacyToken) return null

    storage.setItem(tokenStorageKey, legacyToken)
    return legacyToken
  }

  function clearSession(removeStoredToken = true) {
    sessionRevision += 1
    restorePromise = null
    restorePromiseToken = null
    if (removeStoredToken) tokenStorage().removeItem(tokenStorageKey)
    window.sessionStorage.removeItem(tokenStorageKey)
    user.value = null
    token.value = null
    initialized.value = true
    sessionUnavailable.value = false
  }

  async function validateStoredSession(storedToken: string, revision: number): Promise<AuthUser | null> {
    const isCurrentSession = () => sessionRevision === revision
      && tokenStorage().getItem(tokenStorageKey) === storedToken

    try {
      const response = await fetch('/auth/me', {
        headers: { Authorization: `Bearer ${storedToken}` },
      })
      if (!isCurrentSession()) return null
      if (response.status === 401) {
        clearSession()
        sessionInvalidation.value += 1
        return null
      }
      if (!response.ok) {
        throw await responseError(response, 'Não foi possível validar sua sessão.')
      }

      const body: unknown = await response.json()
      if (!isCurrentSession()) return null
      const currentUser = typeof body === 'object' && body !== null && 'usuario' in body
        ? parseUser(body.usuario)
        : null
      if (!currentUser) {
        clearSession()
        sessionInvalidation.value += 1
        return null
      }

      user.value = currentUser
      initialized.value = true
      sessionUnavailable.value = false
      return currentUser
    } catch (error) {
      if (!isCurrentSession()) return null
      sessionUnavailable.value = true
      throw error
    }
  }

  async function restoreSession(): Promise<AuthUser | null> {
    if (initialized.value) {
      return user.value
    }

    const storedToken = readStoredToken()
    if (!storedToken) {
      clearSession(false)
      return null
    }

    token.value = storedToken
    if (restorePromise && restorePromiseToken === storedToken) return restorePromise

    const revision = ++sessionRevision
    restorePromiseToken = storedToken
    const pendingRestore = validateStoredSession(storedToken, revision)
    restorePromise = pendingRestore
    try {
      return await pendingRestore
    } finally {
      if (restorePromise === pendingRestore) {
        restorePromise = null
        restorePromiseToken = null
      }
    }
  }

  async function refreshSession(): Promise<AuthUser | null> {
    sessionRevision += 1
    restorePromise = null
    restorePromiseToken = null
    initialized.value = false
    return restoreSession()
  }

  function synchronizeStorage(event: StorageEvent) {
    if (event.storageArea !== window.localStorage
      || (event.key !== tokenStorageKey && event.key !== null)) return

    window.sessionStorage.removeItem(tokenStorageKey)
    const latestToken = tokenStorage().getItem(tokenStorageKey)
    if (!latestToken) {
      clearSession(false)
      sessionInvalidation.value += 1
      return
    }
    if (latestToken === token.value && user.value) return

    sessionRevision += 1
    restorePromise = null
    restorePromiseToken = null
    token.value = latestToken
    user.value = null
    initialized.value = false
    sessionUnavailable.value = false
    void restoreSession().catch(() => undefined)
  }

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('storage', synchronizeStorage)
  }

  async function login(email: string, password: string): Promise<AuthUser> {
    const response = await fetch('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.trim().toLowerCase(), senha: password }),
    })
    if (!response.ok) {
      if (response.status === 401) {
        clearSession()
      }
      throw await responseError(response, 'Não foi possível entrar. Tente novamente.')
    }

    let body: unknown
    try {
      body = await response.json()
    } catch {
      clearSession()
      throw new Error('Resposta inválida do servidor de autenticação.')
    }
    if (
      typeof body !== 'object'
      || body === null
      || !('token' in body)
      || typeof body.token !== 'string'
      || body.token.length === 0
      || !('usuario' in body)
    ) {
      clearSession()
      throw new Error('Resposta inválida do servidor de autenticação.')
    }

    const authenticatedUser = parseUser(body.usuario)
    if (!authenticatedUser) {
      clearSession()
      throw new Error('Resposta inválida do servidor de autenticação.')
    }

    sessionRevision += 1
    restorePromise = null
    restorePromiseToken = null
    tokenStorage().setItem(tokenStorageKey, body.token)
    window.sessionStorage.removeItem(tokenStorageKey)
    token.value = body.token
    user.value = authenticatedUser
    initialized.value = true
    sessionUnavailable.value = false
    return authenticatedUser
  }

  async function register(name: string, email: string, password: string): Promise<RegisteredUser> {
    const response = await fetch('/auth/cadastro', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nome: name.trim(),
        email: email.trim().toLowerCase(),
        senha: password,
      }),
    })
    if (!response.ok) {
      throw await responseError(response, 'Não foi possível concluir o cadastro. Tente novamente.')
    }

    let body: unknown
    try {
      body = await response.json()
    } catch {
      throw new Error('Resposta inválida do servidor de cadastro.')
    }

    const registeredUser = typeof body === 'object' && body !== null && 'usuario' in body
      ? parseRegisteredUser(body.usuario)
      : null
    if (!registeredUser || registeredUser.role !== 'DOADOR') {
      throw new Error('Resposta inválida do servidor de cadastro.')
    }

    return registeredUser
  }

  function logout() {
    clearSession()
  }

  return {
    user,
    token,
    initialized,
    sessionUnavailable,
    sessionInvalidation,
    restoreSession,
    refreshSession,
    login,
    register,
    logout,
  }
})
