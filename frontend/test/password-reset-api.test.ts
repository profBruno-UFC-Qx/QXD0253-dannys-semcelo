import { afterEach, describe, expect, it, vi } from 'vitest'
import { requestPasswordReset, resetPassword } from '../src/api/password-reset'

describe('password reset API', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('requests a reset without an authentication token', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 202 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(requestPasswordReset('ana@example.com')).resolves.toBeUndefined()
    expect(fetchMock).toHaveBeenCalledWith('/auth/senha/recuperar', { signal: expect.any(AbortSignal),
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'ana@example.com' }),
    })
  })

  it('submits the new password with the one-time token', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(resetPassword('reset-token', 'New-password-456!')).resolves.toBeUndefined()
    expect(fetchMock).toHaveBeenCalledWith('/auth/senha/redefinir', { signal: expect.any(AbortSignal),
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: 'reset-token', senhaNova: 'New-password-456!' }),
    })
  })
})
