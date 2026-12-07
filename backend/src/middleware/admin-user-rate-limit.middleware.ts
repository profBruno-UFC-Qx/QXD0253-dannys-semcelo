import { rateLimit } from 'express-rate-limit'

function createAdminUserRateLimiter(identifier: string, limit: number, windowMs: number, message: string) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    identifier,
    handler: (_request, response) => response.status(429).json({ erro: message }),
  })
}

export const adminUserInviteRateLimiter = createAdminUserRateLimiter(
  'admin-user-invite',
  30,
  15 * 60 * 1000,
  'Limite de convites de usuários excedido. Tente novamente em alguns minutos.',
)

export const adminUserPasswordResetRateLimiter = createAdminUserRateLimiter(
  'admin-user-password-reset',
  20,
  15 * 60 * 1000,
  'Limite de disparos de redefinição de senha excedido. Tente novamente em alguns minutos.',
)
