import type { RequestHandler } from 'express'
import type { UserRole } from '../types/auth.js'

export function authorizeRoles(...allowedRoles: UserRole[]): RequestHandler {
  return (request, response, next) => {
    if (!request.user) {
      response.status(401).json({ erro: 'Autenticação obrigatória.' })
      return
    }

    if (!allowedRoles.includes(request.user.role)) {
      response.status(403).json({ erro: 'Você não tem permissão para acessar este recurso.' })
      return
    }

    next()
  }
}
