import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  confirmEmailChange,
  getAccount,
  requestEmailChange,
  updateAccountName,
} from '../src/api/account'

function createResponse(status: number, body?: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('account API', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('loads account identity and pending email state using the current token', async () => {
    const fetchMock = vi.fn().mockResolvedValue(createResponse(200, {
      conta: { nome: 'Ana Silva', email: 'ana@example.com', emailPendente: 'ana.nova@example.com' },
    }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(getAccount('jwt-token')).resolves.toEqual({
      name: 'Ana Silva',
      email: 'ana@example.com',
      pendingEmail: 'ana.nova@example.com',
    })
    expect(fetchMock).toHaveBeenCalledWith('/auth/conta', { signal: expect.any(AbortSignal),
      headers: { Authorization: 'Bearer jwt-token' },
    })
  })

  it('sends the current password when requesting an email change', async () => {
    const fetchMock = vi.fn().mockResolvedValue(createResponse(202, {
      email: 'ana@example.com',
      emailPendente: 'ana.nova@example.com',
    }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(requestEmailChange('jwt-token', 'ana.nova@example.com', 'Current-password-123!'))
      .resolves.toEqual({ email: 'ana@example.com', pendingEmail: 'ana.nova@example.com' })
    expect(fetchMock).toHaveBeenCalledWith('/auth/conta/email', { signal: expect.any(AbortSignal),
      method: 'POST',
      headers: {
        Authorization: 'Bearer jwt-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ novoEmail: 'ana.nova@example.com', senhaAtual: 'Current-password-123!' }),
    })
  })

  it('updates the account name', async () => {
    const fetchMock = vi.fn().mockResolvedValue(createResponse(200, {
      conta: { nome: 'Ana Santos', email: 'ana@example.com', emailPendente: null },
    }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(updateAccountName('jwt-token', 'Ana Santos')).resolves.toEqual({
      name: 'Ana Santos', email: 'ana@example.com', pendingEmail: null,
    })
    expect(fetchMock.mock.calls[0]).toEqual(['/auth/conta/nome', { signal: expect.any(AbortSignal),
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer jwt-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ nome: 'Ana Santos' }),
    }])
  })

  it('confirms an email with a one-time public token', async () => {
    const fetchMock = vi.fn().mockResolvedValue(createResponse(200, { email: 'ana.nova@example.com' }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(confirmEmailChange('one-time-token')).resolves.toEqual({ email: 'ana.nova@example.com' })
    expect(fetchMock).toHaveBeenCalledWith('/auth/email/confirmar', { signal: expect.any(AbortSignal),
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: 'one-time-token' }),
    })
  })
})
