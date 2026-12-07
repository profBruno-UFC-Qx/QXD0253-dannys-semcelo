import { httpFetch as fetch } from '../services/http-client'
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

async function responseError(response: Response, fallback: string): Promise<Error> {
  try {
    const body: unknown = await response.json()
    if (isRecord(body) && typeof body.erro === 'string') return new Error(body.erro)
  } catch {
    // Keep the fallback when the server response is not JSON.
  }
  return new Error(fallback)
}

export async function requestPasswordReset(email: string): Promise<void> {
  const response = await fetch('/auth/senha/recuperar', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: email.trim().toLowerCase() }),
  })
  if (!response.ok) throw await responseError(response, 'Não foi possível solicitar a redefinição de senha.')
}

export async function resetPassword(token: string, newPassword: string): Promise<void> {
  const response = await fetch('/auth/senha/redefinir', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, senhaNova: newPassword }),
  })
  if (!response.ok) throw await responseError(response, 'Não foi possível redefinir a senha.')
}
