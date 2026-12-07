import { rateLimit } from 'express-rate-limit'

export const registrationRateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  identifier: 'auth-registration',
  handler: (_request, response) => response.status(429).json({ erro: 'Limite de cadastros excedido. Tente novamente mais tarde.' }),
})
