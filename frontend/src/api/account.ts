export type AccountDetails = {
  name: string
  email: string
  pendingEmail: string | null
}

export type EmailChangeRequest = {
  email: string
  pendingEmail: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseAccount(value: unknown): AccountDetails | null {
  if (
    !isRecord(value)
    || typeof value.nome !== 'string'
    || typeof value.email !== 'string'
    || (value.emailPendente !== null && typeof value.emailPendente !== 'string')
  ) return null

  return {
    name: value.nome,
    email: value.email,
    pendingEmail: value.emailPendente,
  }
}

async function parseError(response: Response, fallback: string): Promise<Error> {
  try {
    const body: unknown = await response.json()
    if (isRecord(body) && typeof body.erro === 'string') return new Error(body.erro)
  } catch {
    // Keep the generic message when the API response is not JSON.
  }
  return new Error(fallback)
}

function authenticatedHeaders(token: string, json = false): HeadersInit {
  return {
    Authorization: `Bearer ${token}`,
    ...(json ? { 'Content-Type': 'application/json' } : {}),
  }
}

function parseAccountResponse(body: unknown): AccountDetails {
  const account = isRecord(body) ? parseAccount(body.conta) : null
  if (!account) throw new Error('Resposta inválida do servidor de conta.')
  return account
}

export async function getAccount(token: string): Promise<AccountDetails> {
  const response = await fetch('/auth/conta', { headers: authenticatedHeaders(token) })
  if (!response.ok) throw await parseError(response, 'Não foi possível carregar os dados da conta.')
  return parseAccountResponse(await response.json())
}

export async function updateAccountName(token: string, name: string): Promise<AccountDetails> {
  const response = await fetch('/auth/conta/nome', {
    method: 'PATCH',
    headers: authenticatedHeaders(token, true),
    body: JSON.stringify({ nome: name }),
  })
  if (!response.ok) throw await parseError(response, 'Não foi possível atualizar o nome.')
  return parseAccountResponse(await response.json())
}

export async function requestEmailChange(
  token: string,
  newEmail: string,
  currentPassword: string,
): Promise<EmailChangeRequest> {
  const response = await fetch('/auth/conta/email', {
    method: 'POST',
    headers: authenticatedHeaders(token, true),
    body: JSON.stringify({ novoEmail: newEmail, senhaAtual: currentPassword }),
  })
  if (!response.ok) throw await parseError(response, 'Não foi possível solicitar a alteração do e-mail.')

  const body: unknown = await response.json()
  if (!isRecord(body) || typeof body.email !== 'string' || typeof body.emailPendente !== 'string') {
    throw new Error('Resposta inválida do servidor de alteração de e-mail.')
  }
  return { email: body.email, pendingEmail: body.emailPendente }
}

export async function changePassword(
  token: string,
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  const response = await fetch('/auth/conta/senha', {
    method: 'POST',
    headers: authenticatedHeaders(token, true),
    body: JSON.stringify({ senhaAtual: currentPassword, senhaNova: newPassword }),
  })
  if (!response.ok) throw await parseError(response, 'Não foi possível alterar a senha.')
}

export async function confirmEmailChange(token: string): Promise<{ email: string }> {
  const response = await fetch('/auth/email/confirmar', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  })
  if (!response.ok) throw await parseError(response, 'Não foi possível confirmar o novo e-mail.')

  const body: unknown = await response.json()
  if (!isRecord(body) || typeof body.email !== 'string') {
    throw new Error('Resposta inválida do servidor de confirmação de e-mail.')
  }
  return { email: body.email }
}
