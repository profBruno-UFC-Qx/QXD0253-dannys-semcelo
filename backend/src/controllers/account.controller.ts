import type { RequestHandler } from 'express'
import {
  AccountEmailConflictError,
  AccountNotFoundError,
  AccountReauthenticationError,
  AccountValidationError,
  changePassword,
  confirmEmailChange,
  EmailDeliveryError,
  getAccount,
  InvalidEmailVerificationError,
  updateAccountName,
  requestEmailChange,
} from '../services/account.service.js'
import { isStrongPassword, passwordPolicyMessage, WeakPasswordError } from '../services/auth.service.js'
import type { AccountDetails } from '../types/account.js'

export type AccountControllerOperations = {
  getAccount: typeof getAccount
  updateName: typeof updateAccountName
  requestEmailChange: typeof requestEmailChange
  confirmEmailChange: typeof confirmEmailChange
  changePassword: typeof changePassword
}

const defaultOperations: AccountControllerOperations = {
  getAccount,
  updateName: updateAccountName,
  requestEmailChange,
  confirmEmailChange,
  changePassword,
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function hasOnlyFields(body: Record<string, unknown>, fields: string[]): boolean {
  return Object.keys(body).length > 0 && Object.keys(body).every((field) => fields.includes(field))
}

function sendAccountError(error: unknown, response: Parameters<RequestHandler>[1]): void {
  if (error instanceof AccountValidationError || error instanceof WeakPasswordError) {
    response.status(400).json({ erro: error.message })
    return
  }
  if (error instanceof InvalidEmailVerificationError) {
    response.status(400).json({ erro: error.message })
    return
  }
  if (error instanceof AccountReauthenticationError) {
    response.status(401).json({ erro: error.message })
    return
  }
  if (error instanceof AccountEmailConflictError) {
    response.status(409).json({ erro: error.message })
    return
  }
  if (error instanceof AccountNotFoundError) {
    response.status(404).json({ erro: error.message })
    return
  }
  if (error instanceof EmailDeliveryError) {
    response.status(503).json({ erro: error.message })
    return
  }
  response.status(500).json({ erro: 'Não foi possível concluir a operação da conta.' })
}

function handleAsync(
  operation: (request: Parameters<RequestHandler>[0], response: Parameters<RequestHandler>[1]) => Promise<void>,
): RequestHandler {
  return async (request, response) => {
    try {
      await operation(request, response)
    } catch (error) {
      sendAccountError(error, response)
    }
  }
}

function authenticatedUserId(request: Parameters<RequestHandler>[0]): string | null {
  return request.user?.id ?? null
}

function returnUnauthorized(response: Parameters<RequestHandler>[1]): void {
  response.status(401).json({ erro: 'Autenticação obrigatória.' })
}

export function createAccountGetHandler(
  operations = defaultOperations,
): RequestHandler {
  return handleAsync(async (request, response) => {
    const userId = authenticatedUserId(request)
    if (!userId) return returnUnauthorized(response)
    const account = await operations.getAccount(userId)
    response.status(200).json({ conta: toPublicAccount(account) })
  })
}

export function createAccountNameUpdateHandler(
  operations: Pick<AccountControllerOperations, 'updateName'> = defaultOperations,
): RequestHandler {
  return handleAsync(async (request, response) => {
    const userId = authenticatedUserId(request)
    if (!userId) return returnUnauthorized(response)
    if (!isRecord(request.body) || !hasOnlyFields(request.body, ['nome']) || typeof request.body.nome !== 'string') {
      response.status(400).json({ erro: 'Informe um nome válido para atualizar a conta.' })
      return
    }
    const account = await operations.updateName(userId, request.body.nome)
    response.status(200).json({ conta: toPublicAccount(account) })
  })
}

export function createEmailChangeRequestHandler(
  operations: Pick<AccountControllerOperations, 'requestEmailChange'> = defaultOperations,
): RequestHandler {
  return handleAsync(async (request, response) => {
    const userId = authenticatedUserId(request)
    if (!userId) return returnUnauthorized(response)
    if (
      !isRecord(request.body)
      || !hasOnlyFields(request.body, ['novoEmail', 'senhaAtual'])
      || typeof request.body.novoEmail !== 'string'
      || typeof request.body.senhaAtual !== 'string'
    ) {
      response.status(400).json({ erro: 'Informe o novo e-mail e a senha atual.' })
      return
    }
    const result = await operations.requestEmailChange(userId, {
      newEmail: request.body.novoEmail,
      currentPassword: request.body.senhaAtual,
    })
    response.status(202).json({
      mensagem: 'Enviamos um link de confirmação para o novo endereço.',
      email: result.email,
      emailPendente: result.pendingEmail,
    })
  })
}

export function createEmailConfirmationHandler(
  operations: Pick<AccountControllerOperations, 'confirmEmailChange'> = defaultOperations,
): RequestHandler {
  return handleAsync(async (request, response) => {
    if (!isRecord(request.body) || !hasOnlyFields(request.body, ['token']) || typeof request.body.token !== 'string') {
      response.status(400).json({ erro: 'Informe um token de confirmação válido.' })
      return
    }
    const result = await operations.confirmEmailChange(request.body.token)
    response.status(200).json(result)
  })
}

export function createPasswordChangeHandler(
  operations: Pick<AccountControllerOperations, 'changePassword'> = defaultOperations,
): RequestHandler {
  return handleAsync(async (request, response) => {
    const userId = authenticatedUserId(request)
    if (!userId) return returnUnauthorized(response)
    if (
      !isRecord(request.body)
      || !hasOnlyFields(request.body, ['senhaAtual', 'senhaNova'])
      || typeof request.body.senhaAtual !== 'string'
      || typeof request.body.senhaNova !== 'string'
    ) {
      response.status(400).json({ erro: 'Informe a senha atual e a nova senha.' })
      return
    }
    if (!isStrongPassword(request.body.senhaNova)) {
      response.status(400).json({ erro: passwordPolicyMessage })
      return
    }
    await operations.changePassword(userId, {
      currentPassword: request.body.senhaAtual,
      newPassword: request.body.senhaNova,
    })
    response.status(204).send()
  })
}

export function toPublicAccount(account: AccountDetails) {
  return {
    nome: account.name,
    email: account.email,
    emailPendente: account.pendingEmail,
  }
}
