import { rateLimit } from 'express-rate-limit'

function createAccountRateLimiter(identifier: string, limit: number, windowMs: number, message: string) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    identifier,
    handler: (_request, response) => response.status(429).json({ erro: message }),
  })
}

export const emailChangeRateLimiter = createAccountRateLimiter(
  'account-email-change',
  3,
  60 * 60 * 1000,
  'Limite de solicitações de alteração de e-mail excedido. Tente novamente em uma hora.',
)

export const emailConfirmationRateLimiter = createAccountRateLimiter(
  'account-email-confirmation',
  10,
  15 * 60 * 1000,
  'Limite de confirmações de e-mail excedido. Tente novamente em 15 minutos.',
)

export const passwordResetRequestRateLimiter = createAccountRateLimiter(
  'password-reset-request',
  5,
  60 * 60 * 1000,
  'Limite de solicitações de redefinição excedido. Tente novamente em uma hora.',
)

export const passwordResetCompletionRateLimiter = createAccountRateLimiter(
  'password-reset-completion',
  10,
  15 * 60 * 1000,
  'Limite de tentativas de redefinição excedido. Tente novamente em 15 minutos.',
)
