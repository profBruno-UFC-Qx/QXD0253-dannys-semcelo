import { afterEach, describe, expect, it, vi } from 'vitest'
import { getUserProfile, updateUserProfile, type UserProfile } from '../src/api/profile'

function createResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const profile: UserProfile = {
  phone: '(88) 99999-0000',
  notificationsActive: true,
  preferences: ['ALIMENTOS', 'VOLUNTARIADO'],
  address: {
    street: 'Rua Central',
    number: '10',
    complement: null,
    district: 'Centro',
    city: 'Quixadá',
    state: 'CE',
    zipCode: '63900000',
    reference: null,
  },
}

const apiProfile = {
  telefone: profile.phone,
  notificacoesAtivas: profile.notificationsActive,
  preferenciasNotificacao: profile.preferences,
  endereco: {
    rua: 'Rua Central',
    numero: '10',
    complemento: null,
    bairro: 'Centro',
    cidade: 'Quixadá',
    uf: 'CE',
    cep: '63900000',
    pontoReferencia: null,
  },
}

describe('profile API', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('loads profile data using the authenticated session', async () => {
    const fetchMock = vi.fn().mockResolvedValue(createResponse(200, { perfil: apiProfile }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(getUserProfile('jwt-token')).resolves.toEqual(profile)
    expect(fetchMock).toHaveBeenCalledWith('/auth/perfil', { signal: expect.any(AbortSignal),
      headers: { Authorization: 'Bearer jwt-token' },
    })
  })

  it('saves editable profile fields and returns the persisted profile', async () => {
    const fetchMock = vi.fn().mockResolvedValue(createResponse(200, { perfil: apiProfile }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(updateUserProfile('jwt-token', profile)).resolves.toEqual(profile)
    expect(fetchMock).toHaveBeenCalledWith('/auth/perfil', { signal: expect.any(AbortSignal),
      method: 'PUT',
      headers: {
        Authorization: 'Bearer jwt-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        telefone: profile.phone,
        notificacoesAtivas: true,
        preferenciasNotificacao: profile.preferences,
        endereco: apiProfile.endereco,
      }),
    })
  })

  it('shows the API error message when the profile cannot be saved', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(createResponse(400, {
      erro: 'Revise os campos obrigatórios do endereço.',
    })))

    await expect(updateUserProfile('jwt-token', profile)).rejects.toThrow(
      'Revise os campos obrigatórios do endereço.',
    )
  })
})
