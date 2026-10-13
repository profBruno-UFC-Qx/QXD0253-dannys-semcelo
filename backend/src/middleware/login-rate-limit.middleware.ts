import { rateLimit } from 'express-rate-limit'

export const loginRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  identifier: 'auth-login',
  skipSuccessfulRequests: true,
  requestWasSuccessful: (_request, response) => response.statusCode !== 401,
  handler: (_request, response) => {
    response.status(429).json({ erro: 'Limite de tentativas de login excedido. Tente novamente em 15 minutos.' })
  },
})
