export class ApiError extends Error {
  readonly status?: number
  constructor(message: string, status?: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

let onUnauthorized: ((authorization: string) => void) | undefined

export function setUnauthorizedHandler(handler: (authorization: string) => void): void {
  onUnauthorized = handler
}

export async function fetchWithTimeout(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const timeout = AbortSignal.timeout(15_000)
  const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout
  let response: Response
  try {
    response = await fetch(input, { ...init, signal })
  } catch (error) {
    if (error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError')) {
      throw new ApiError('A requisição demorou demais. Tente novamente.')
    }
    if (error instanceof TypeError) throw new ApiError('Não foi possível conectar ao servidor. Verifique sua conexão.')
    throw error
  }
  return response
}

export async function httpFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const response = await fetchWithTimeout(input, init)
  const authorization = new Headers(init.headers).get('Authorization')
  if (response.status === 401 && authorization) onUnauthorized?.(authorization)
  return response
}

export async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json()
  } catch {
    throw new ApiError('Resposta inválida do servidor.', response.status)
  }
}
