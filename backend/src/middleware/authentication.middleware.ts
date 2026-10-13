import type { RequestHandler } from 'express'
import jwt from 'jsonwebtoken'
import { env } from '../config/env.js'
import { findActiveUserById } from '../repositories/auth.repository.js'
import { isUserRole } from '../types/auth.js'

type AuthenticationDependencies = {
  secret: string
  findActiveUser: (id: string) => Promise<{ id: string; role: string } | null>
}

export function createAuthenticationMiddleware(
  dependencies: AuthenticationDependencies,
): RequestHandler {
  return async (request, response, next) => {
    const authorization = request.get('authorization')
    const match = authorization?.match(/^Bearer ([^\s]+)$/i)
    if (!match) {
      response.status(401).json({ erro: 'Token de autenticação obrigatório.' })
      return
    }

    let subject: string
    let tokenRole: string
    try {
      const payload = jwt.verify(match[1], dependencies.secret, { algorithms: ['HS256'] })
      if (
        typeof payload === 'string'
        || typeof payload.sub !== 'string'
        || payload.sub.length === 0
        || typeof payload.id !== 'string'
        || payload.id !== payload.sub
        || typeof payload.papel !== 'string'
        || !isUserRole(payload.papel)
      ) {
        response.status(401).json({ erro: 'Token de autenticação inválido.' })
        return
      }
      subject = payload.sub
      tokenRole = payload.papel
    } catch (error) {
      if (error instanceof jwt.JsonWebTokenError) {
        response.status(401).json({ erro: 'Token de autenticação inválido ou expirado.' })
        return
      }
      throw error
    }

    const user = await dependencies.findActiveUser(subject)
    if (!user || !isUserRole(user.role) || user.role !== tokenRole) {
      response.status(401).json({ erro: 'Usuário inválido ou desativado.' })
      return
    }

    request.user = { id: user.id, role: user.role }
    next()
  }
}

export const authenticateToken = createAuthenticationMiddleware({
  secret: env.jwtSecret,
  findActiveUser: findActiveUserById,
})
