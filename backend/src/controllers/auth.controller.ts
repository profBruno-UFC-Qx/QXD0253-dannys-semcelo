import type { RequestHandler } from 'express'
import {
  EmailAlreadyRegisteredError,
  InvalidCredentialsError,
  login,
  registerDonor,
} from '../services/auth.service.js'

const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function createDonorRegistrationHandler(
  register: typeof registerDonor = registerDonor,
): RequestHandler {
  return async (request, response) => {
    const { nome: name, email, senha: password } = request.body ?? {}

    if (typeof name !== 'string' || name.trim().length === 0 || name.trim().length > 255) {
      response.status(400).json({ erro: 'Informe um nome válido com até 255 caracteres.' })
      return
    }

    if (typeof email !== 'string' || email.trim().length > 255 || !validEmail.test(email.trim())) {
      response.status(400).json({ erro: 'Informe um e-mail válido com até 255 caracteres.' })
      return
    }

    if (typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password, 'utf8') > 72) {
      response.status(400).json({ erro: 'A senha deve ter entre 8 e 72 bytes.' })
      return
    }

    try {
      const user = await register({
        name: name.trim(),
        email: email.trim().toLowerCase(),
        password,
      })
      response.status(201).json({
        usuario: {
          id: user.id,
          nome: user.name,
          email: user.email,
          papel: user.role,
          criadoEm: user.createdAt,
        },
      })
    } catch (error) {
      if (error instanceof EmailAlreadyRegisteredError) {
        response.status(409).json({ erro: error.message })
        return
      }

      response.status(500).json({ erro: 'Não foi possível concluir o cadastro.' })
    }
  }
}

export const registerDonorHandler = createDonorRegistrationHandler()

export function createLoginHandler(
  authenticate: typeof login = login,
): RequestHandler {
  return async (request, response) => {
    const { email, senha: password } = request.body ?? {}

    if (typeof email !== 'string' || email.trim().length > 255 || !validEmail.test(email.trim())) {
      response.status(400).json({ erro: 'Informe um e-mail válido com até 255 caracteres.' })
      return
    }

    if (typeof password !== 'string' || password.length === 0 || Buffer.byteLength(password, 'utf8') > 72) {
      response.status(400).json({ erro: 'Informe uma senha válida.' })
      return
    }

    try {
      const result = await authenticate(email, password)
      response.status(200).json({
        token: result.token,
        usuario: {
          id: result.user.id,
          nome: result.user.name,
          email: result.user.email,
          papel: result.user.role,
        },
      })
    } catch (error) {
      if (error instanceof InvalidCredentialsError) {
        response.status(401).json({ erro: error.message })
        return
      }

      throw error
    }
  }
}

export const loginHandler = createLoginHandler()

export const currentUserHandler: RequestHandler = (request, response) => {
  if (!request.user) {
    response.status(401).json({ erro: 'Autenticação obrigatória.' })
    return
  }
  response.status(200).json({ usuario: request.user })
}
