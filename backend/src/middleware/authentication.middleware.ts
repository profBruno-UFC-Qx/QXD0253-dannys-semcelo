import type { RequestHandler } from 'express'
import jwt from 'jsonwebtoken'
import { env } from '../config/env.js'
import { accessTokenLifetimeSeconds } from '../config/security.js'
import { findActiveUserById } from '../repositories/auth.repository.js'
import { isUserRole } from '../types/auth.js'

type AuthenticationDependencies = {
  secret: string
  findActiveUser: (id: string) => Promise<{ id: string; role: string; sessionVersion: number } | null>
}

function hasValidTokenLifetime(payload: jwt.JwtPayload): boolean {
  const issuedAt = payload.iat
  const expiresAt = payload.exp
  if (
    typeof issuedAt !== 'number'
    || !Number.isSafeInteger(issuedAt)
    || typeof expiresAt !== 'number'
    || !Number.isSafeInteger(expiresAt)
    || issuedAt > Math.floor(Date.now() / 1000)
  ) {
    return false
  }

  return expiresAt > issuedAt
    && expiresAt - issuedAt <= accessTokenLifetimeSeconds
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
    let tokenSessionVersion: number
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
        || typeof payload.versaoSessao !== 'number'
        || !Number.isSafeInteger(payload.versaoSessao)
        || payload.versaoSessao < 0
        || !hasValidTokenLifetime(payload)
      ) {
        response.status(401).json({ erro: 'Token de autenticação inválido.' })
        return
      }
      subject = payload.sub
      tokenRole = payload.papel
      tokenSessionVersion = payload.versaoSessao
    } catch (error) {
      if (error instanceof jwt.JsonWebTokenError) {
        response.status(401).json({ erro: 'Token de autenticação inválido ou expirado.' })
        return
      }
      throw error
    }

    const user = await dependencies.findActiveUser(subject)
    if (
      !user
      || !isUserRole(user.role)
      || user.role !== tokenRole
      || user.sessionVersion !== tokenSessionVersion
    ) {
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
