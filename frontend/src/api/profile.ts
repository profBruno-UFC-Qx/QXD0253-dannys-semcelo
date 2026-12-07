import { ApiError, httpFetch as fetch, readJson } from '../services/http-client'
export const profileCategories = [
  { value: 'ALIMENTOS', label: 'Alimentos' },
  { value: 'SAUDE', label: 'Saúde' },
  { value: 'EDUCACAO', label: 'Educação' },
  { value: 'VOLUNTARIADO', label: 'Voluntariado' },
  { value: 'VESTUARIO', label: 'Vestuário' },
] as const

export type ProfileCategory = (typeof profileCategories)[number]['value']

export type ProfileAddress = {
  street: string
  number: string | null
  complement: string | null
  district: string
  city: string
  state: string
  zipCode: string
  reference: string | null
}

export type UserProfile = {
  phone: string | null
  notificationsActive: boolean
  preferences: ProfileCategory[]
  address: ProfileAddress | null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseAddress(value: unknown): ProfileAddress | null | undefined {
  if (value === null) return null
  if (!isRecord(value)) return undefined

  const { rua, numero, complemento, bairro, cidade, uf, cep, pontoReferencia } = value
  if (
    typeof rua !== 'string'
    || (numero !== null && typeof numero !== 'string')
    || (complemento !== null && typeof complemento !== 'string')
    || typeof bairro !== 'string'
    || typeof cidade !== 'string'
    || typeof uf !== 'string'
    || typeof cep !== 'string'
    || (pontoReferencia !== null && typeof pontoReferencia !== 'string')
  ) return undefined

  return {
    street: rua,
    number: numero,
    complement: complemento,
    district: bairro,
    city: cidade,
    state: uf,
    zipCode: cep,
    reference: pontoReferencia,
  }
}

function parseProfile(value: unknown): UserProfile | null {
  if (!isRecord(value)) return null
  const address = parseAddress(value.endereco)
  const preferences = value.preferenciasNotificacao
  if (
    (value.telefone !== null && typeof value.telefone !== 'string')
    || typeof value.notificacoesAtivas !== 'boolean'
    || !Array.isArray(preferences)
    || !preferences.every((item) => profileCategories.some((category) => category.value === item))
    || address === undefined
  ) return null

  return {
    phone: value.telefone,
    notificationsActive: value.notificacoesAtivas,
    preferences: preferences as ProfileCategory[],
    address,
  }
}

async function getError(response: Response, fallback: string): Promise<ApiError> {
  try {
    const body: unknown = await response.json()
    if (isRecord(body) && typeof body.erro === 'string') return new ApiError(body.erro, response.status)
  } catch {
    // Use the fallback when the server response is not JSON.
  }
  return new ApiError(fallback, response.status)
}

function authHeaders(token: string, json = false): HeadersInit {
  return {
    Authorization: `Bearer ${token}`,
    ...(json ? { 'Content-Type': 'application/json' } : {}),
  }
}

export async function getUserProfile(token: string): Promise<UserProfile> {
  const response = await fetch('/auth/perfil', { headers: authHeaders(token) })
  if (!response.ok) throw await getError(response, 'Não foi possível carregar seu perfil.')

  const body: unknown = await readJson(response)
  const profile = isRecord(body) ? parseProfile(body.perfil) : null
  if (!profile) throw new Error('Resposta inválida do servidor de perfil.')
  return profile
}

export async function updateUserProfile(token: string, profile: UserProfile): Promise<UserProfile> {
  const response = await fetch('/auth/perfil', {
    method: 'PUT',
    headers: authHeaders(token, true),
    body: JSON.stringify({
      telefone: profile.phone,
      notificacoesAtivas: profile.notificationsActive,
      preferenciasNotificacao: profile.preferences,
      endereco: profile.address
        ? {
            rua: profile.address.street,
            numero: profile.address.number,
            complemento: profile.address.complement,
            bairro: profile.address.district,
            cidade: profile.address.city,
            uf: profile.address.state,
            cep: profile.address.zipCode,
            pontoReferencia: profile.address.reference,
          }
        : null,
    }),
  })
  if (!response.ok) throw await getError(response, 'Não foi possível salvar seu perfil.')

  const body: unknown = await readJson(response)
  const updatedProfile = isRecord(body) ? parseProfile(body.perfil) : null
  if (!updatedProfile) throw new Error('Resposta inválida do servidor de perfil.')
  return updatedProfile
}
