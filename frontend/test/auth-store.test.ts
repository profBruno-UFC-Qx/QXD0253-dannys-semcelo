import { afterEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useAuthStore } from '../src/stores/auth'

const session = new Map<string, string>()

function createResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('authentication store', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    session.clear()
  })

  it('logs in, stores the token persistently, and exposes the authenticated role', async () => {
    setActivePinia(createPinia())
    const persistent = new Map<string, string>()
    const fetchMock = vi.fn().mockResolvedValue(createResponse(200, {
      token: 'jwt-token',
      usuario: { id: 'donor-1', nome: 'Ana Doadora', papel: 'DOADOR' },
    }))
    vi.stubGlobal('fetch', fetchMock)
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (key: string) => persistent.get(key) ?? null,
        setItem: (key: string, value: string) => persistent.set(key, value),
        removeItem: (key: string) => persistent.delete(key),
      },
      sessionStorage: {
        getItem: (key: string) => session.get(key) ?? null,
        setItem: (key: string, value: string) => session.set(key, value),
        removeItem: (key: string) => session.delete(key),
      },
    })

    const auth = useAuthStore()
    const user = await auth.login('doador@example.com', 'senha')

    expect(fetchMock).toHaveBeenCalledWith('/auth/login', {
      signal: expect.any(AbortSignal),
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'doador@example.com', senha: 'senha' }),
    })
    expect(persistent.get('conecta-sertao-token')).toBe('jwt-token')
    expect(session.has('conecta-sertao-token')).toBe(false)
    expect(user).toEqual({ id: 'donor-1', name: 'Ana Doadora', role: 'DOADOR' })
    expect(auth.user).toEqual(user)
  })

  it('normalizes login email and clears an existing session when credentials are rejected', async () => {
    setActivePinia(createPinia())
    session.set('conecta-sertao-token', 'old-token')
    const fetchMock = vi.fn().mockResolvedValue(createResponse(401, {
      erro: 'E-mail ou senha inválidos.',
    }))
    vi.stubGlobal('fetch', fetchMock)
    vi.stubGlobal('window', {
      sessionStorage: {
        getItem: (key: string) => session.get(key) ?? null,
        setItem: (key: string, value: string) => session.set(key, value),
        removeItem: (key: string) => session.delete(key),
      },
    })

    const auth = useAuthStore()
    await expect(auth.login('  DOADOR@EXAMPLE.COM ', 'senha')).rejects.toThrow(
      'E-mail ou senha inválidos.',
    )

    expect(fetchMock).toHaveBeenCalledWith('/auth/login', expect.objectContaining({
      body: JSON.stringify({ email: 'doador@example.com', senha: 'senha' }),
    }))
    expect(session.has('conecta-sertao-token')).toBe(false)
    expect(auth.user).toBeNull()
    expect(auth.token).toBeNull()
  })

  it('registers a donor with normalized public fields without creating a session', async () => {
    setActivePinia(createPinia())
    const fetchMock = vi.fn().mockResolvedValue(createResponse(201, {
      usuario: {
        id: 'donor-2',
        nome: 'Ana Silva',
        email: 'ana@example.com',
        papel: 'DOADOR',
        criadoEm: '2026-10-13T12:00:00.000Z',
      },
    }))
    vi.stubGlobal('fetch', fetchMock)
    vi.stubGlobal('window', {
      sessionStorage: {
        getItem: (key: string) => session.get(key) ?? null,
        setItem: (key: string, value: string) => session.set(key, value),
        removeItem: (key: string) => session.delete(key),
      },
    })

    const auth = useAuthStore()
    const registeredUser = await auth.register(' Ana Silva ', ' ANA@EXAMPLE.COM ', 'Senha-forte-123!')

    expect(fetchMock).toHaveBeenCalledWith('/auth/cadastro', {
      signal: expect.any(AbortSignal),
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nome: 'Ana Silva',
        email: 'ana@example.com',
        senha: 'Senha-forte-123!',
      }),
    })
    expect(registeredUser).toEqual({
      id: 'donor-2',
      role: 'DOADOR',
      name: 'Ana Silva',
      email: 'ana@example.com',
      createdAt: '2026-10-13T12:00:00.000Z',
    })
    expect(auth.user).toBeNull()
    expect(auth.token).toBeNull()
    expect(session.has('conecta-sertao-token')).toBe(false)
  })

  it('surfaces registration conflicts and does not create a session', async () => {
    setActivePinia(createPinia())
    const fetchMock = vi.fn().mockResolvedValue(createResponse(409, {
      erro: 'Este e-mail já está cadastrado.',
    }))
    vi.stubGlobal('fetch', fetchMock)
    vi.stubGlobal('window', {
      sessionStorage: {
        getItem: (key: string) => session.get(key) ?? null,
        setItem: (key: string, value: string) => session.set(key, value),
        removeItem: (key: string) => session.delete(key),
      },
    })

    const auth = useAuthStore()
    await expect(auth.register('Ana Silva', 'ana@example.com', 'senha-forte')).rejects.toThrow(
      'Este e-mail já está cadastrado.',
    )
    expect(auth.user).toBeNull()
    expect(auth.token).toBeNull()
    expect(session.has('conecta-sertao-token')).toBe(false)
  })

  it('restores the user from the API and clears an invalid token', async () => {
    setActivePinia(createPinia())
    session.set('conecta-sertao-token', 'expired-token')
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(createResponse(200, {
        usuario: { id: 'admin-1', role: 'ADMINISTRADOR' },
      }))
      .mockResolvedValueOnce(createResponse(401, { erro: 'Token inválido.' }))
    vi.stubGlobal('fetch', fetchMock)
    vi.stubGlobal('window', {
      sessionStorage: {
        getItem: (key: string) => session.get(key) ?? null,
        setItem: (key: string, value: string) => session.set(key, value),
        removeItem: (key: string) => session.delete(key),
      },
    })

    const auth = useAuthStore()
    expect(await auth.restoreSession()).toEqual({ id: 'admin-1', role: 'ADMINISTRADOR' })
    expect(fetchMock).toHaveBeenCalledWith('/auth/me', {
      signal: expect.any(AbortSignal),
      headers: { Authorization: 'Bearer expired-token' },
    })

    auth.logout()
    expect(session.has('conecta-sertao-token')).toBe(false)
    expect(auth.user).toBeNull()

    session.set('conecta-sertao-token', 'invalid-token')
    setActivePinia(createPinia())
    const expiredAuth = useAuthStore()
    expect(await expiredAuth.restoreSession()).toBeNull()
    expect(session.has('conecta-sertao-token')).toBe(false)
  })

  it('refreshes an already initialized session and clears its token when the server revoked it', async () => {
    setActivePinia(createPinia())
    const persistent = new Map<string, string>()
    session.set('conecta-sertao-token', 'revoked-token')
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(createResponse(200, {
        token: 'revoked-token',
        usuario: { id: 'user-1', papel: 'DOADOR' },
      }))
      .mockResolvedValueOnce(createResponse(401, { erro: 'Token inválido.' }))
    vi.stubGlobal('fetch', fetchMock)
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (key: string) => persistent.get(key) ?? null,
        setItem: (key: string, value: string) => persistent.set(key, value),
        removeItem: (key: string) => persistent.delete(key),
      },
      sessionStorage: {
        getItem: (key: string) => session.get(key) ?? null,
        setItem: (key: string, value: string) => session.set(key, value),
        removeItem: (key: string) => session.delete(key),
      },
    })

    const auth = useAuthStore()
    await auth.login('ana@example.com', 'password')
    expect(auth.user).not.toBeNull()

    await expect(auth.refreshSession()).resolves.toBeNull()

    expect(fetchMock).toHaveBeenLastCalledWith('/auth/me', {
      signal: expect.any(AbortSignal),
      headers: { Authorization: 'Bearer revoked-token' },
    })
    expect(auth.user).toBeNull()
    expect(session.has('conecta-sertao-token')).toBe(false)
    expect(persistent.has('conecta-sertao-token')).toBe(false)
  })

  it('clears the in-memory and tab session on logout without calling the API', () => {
    setActivePinia(createPinia())
    session.set('conecta-sertao-token', 'jwt-token')
    vi.stubGlobal('fetch', vi.fn())
    vi.stubGlobal('window', {
      sessionStorage: {
        getItem: (key: string) => session.get(key) ?? null,
        setItem: (key: string, value: string) => session.set(key, value),
        removeItem: (key: string) => session.delete(key),
      },
    })

    const auth = useAuthStore()
    auth.user = { id: 'admin-1', role: 'ADMINISTRADOR' }
    auth.token = 'jwt-token'
    auth.initialized = true
    auth.sessionUnavailable = true

    auth.logout()

    expect(auth.user).toBeNull()
    expect(auth.sessionInvalidation).toBe(0)
    expect(auth.token).toBeNull()
    expect(auth.initialized).toBe(true)
    expect(auth.sessionUnavailable).toBe(false)
    expect(session.has('conecta-sertao-token')).toBe(false)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('marks a session removed in another tab for redirect without marking a voluntary logout', () => {
    setActivePinia(createPinia())
    const persistent = new Map<string, string>([['conecta-sertao-token', 'jwt-token']])
    let storageListener: ((event: StorageEvent) => void) | undefined
    const localStorage = {
      getItem: (key: string) => persistent.get(key) ?? null,
      setItem: (key: string, value: string) => persistent.set(key, value),
      removeItem: (key: string) => persistent.delete(key),
    }
    vi.stubGlobal('window', {
      localStorage,
      sessionStorage: {
        getItem: (key: string) => session.get(key) ?? null,
        setItem: (key: string, value: string) => session.set(key, value),
        removeItem: (key: string) => session.delete(key),
      },
      addEventListener: (name: string, listener: (event: StorageEvent) => void) => {
        if (name === 'storage') storageListener = listener
      },
    })
    const auth = useAuthStore()
    auth.user = { id: 'admin-1', role: 'ADMINISTRADOR' }
    auth.token = 'jwt-token'
    auth.logout()
    expect(auth.sessionInvalidation).toBe(0)

    auth.user = { id: 'admin-1', role: 'ADMINISTRADOR' }
    auth.token = 'jwt-token'
    persistent.delete('conecta-sertao-token')
    storageListener?.({ storageArea: localStorage, key: 'conecta-sertao-token' } as StorageEvent)
    expect(auth.user).toBeNull()
    expect(auth.sessionInvalidation).toBe(1)
  })
})

it('bounds authentication requests and reports session restoration timeouts', async () => {
  setActivePinia(createPinia())
  const persistent = new Map<string, string>([['conecta-sertao-token', 'slow-session']])
  const storage = { getItem: (key: string) => persistent.get(key) ?? null, setItem: (key: string, value: string) => persistent.set(key, value), removeItem: (key: string) => persistent.delete(key) }
  vi.stubGlobal('window', { localStorage: storage, sessionStorage: { getItem: () => null, removeItem: () => undefined } })
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new DOMException('timeout', 'TimeoutError')))
  try {
    const auth = useAuthStore()
    await expect(auth.restoreSession()).rejects.toThrow('A requisição demorou demais.')
    expect(auth.sessionUnavailable).toBe(true)
    await expect(auth.login('a@example.test', 'password')).rejects.toThrow('A requisição demorou demais.')
  } finally { vi.unstubAllGlobals() }
})
