import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, httpFetch, readJson, setUnauthorizedHandler } from '../src/services/http-client'

afterEach(() => { vi.unstubAllGlobals(); setUnauthorizedHandler(() => undefined) })

describe('HTTP client', () => {
  it('translates network failures', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    await expect(httpFetch('/api/itens')).rejects.toMatchObject<Partial<ApiError>>({ message: 'Não foi possível conectar ao servidor. Verifique sua conexão.' })
  })

  it('handles unauthorized authenticated requests once', async () => {
    const unauthorized = vi.fn()
    setUnauthorizedHandler(unauthorized)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 401 })))
    await httpFetch('/api/itens', { headers: { Authorization: 'Bearer token' } })
    expect(unauthorized).toHaveBeenCalledOnce()
    await httpFetch('/auth/login', { method: 'POST' })
    expect(unauthorized).toHaveBeenCalledOnce()
  })

  it('translates timeouts', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new DOMException('Timed out', 'TimeoutError')))
    await expect(httpFetch('/api/itens')).rejects.toThrow('A requisição demorou demais. Tente novamente.')
  })

  it('maps a non-JSON successful response to a safe error', async () => {
    await expect(readJson(new Response('<html>bad gateway</html>', { status: 200, headers: { 'Content-Type': 'text/html' } })))
      .rejects.toMatchObject<Partial<ApiError>>({ status: 200, message: 'Resposta inválida do servidor.' })
  })

  it('leaves HTTP status responses available to domain error handlers', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html>unavailable</html>', { status: 502 })))
    const response = await httpFetch('/api/itens')
    expect(response.status).toBe(502)
    expect(response.ok).toBe(false)
  })
})
