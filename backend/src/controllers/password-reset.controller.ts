import type { RequestHandler } from 'express'
import { WeakPasswordError } from '../services/auth.service.js'
import {
  InvalidPasswordResetTokenError,
  PasswordResetValidationError,
  requestPasswordReset,
  resetPassword,
} from '../services/password-reset.service.js'

const genericRequestMessage = 'Se o e-mail estiver cadastrado, enviaremos um link para redefinir a senha.'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function createPasswordResetRequestHandler(
  operation: typeof requestPasswordReset = requestPasswordReset,
): RequestHandler {
  return async (request, response) => {
    if (!isRecord(request.body)
      || Object.keys(request.body).length !== 1
      || typeof request.body.email !== 'string') {
      response.status(400).json({ erro: 'Informe um e-mail válido.' })
      return
    }
    try {
      await operation(request.body.email)
      response.status(202).json({ mensagem: genericRequestMessage })
    } catch (error) {
      if (error instanceof PasswordResetValidationError) {
        response.status(400).json({ erro: error.message })
        return
      }
      response.status(500).json({ erro: 'Não foi possível concluir a solicitação.' })
    }
  }
}

export function createPasswordResetCompletionHandler(
  operation: typeof resetPassword = resetPassword,
): RequestHandler {
  return async (request, response) => {
    if (!isRecord(request.body)
      || Object.keys(request.body).length !== 2
      || typeof request.body.token !== 'string'
      || typeof request.body.senhaNova !== 'string') {
      response.status(400).json({ erro: 'Informe o link e a nova senha.' })
      return
    }
    try {
      await operation(request.body.token, request.body.senhaNova)
      response.status(204).send()
    } catch (error) {
      if (error instanceof InvalidPasswordResetTokenError || error instanceof WeakPasswordError) {
        response.status(400).json({ erro: error.message })
        return
      }
      response.status(500).json({ erro: 'Não foi possível redefinir a senha.' })
    }
  }
}
