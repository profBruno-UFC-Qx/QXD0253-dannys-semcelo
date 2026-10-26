import { Router } from 'express'
import {
  currentUserHandler,
  loginHandler,
  registerDonorHandler,
} from '../controllers/auth.controller.js'
import { authenticateToken } from '../middleware/authentication.middleware.js'
import { loginRateLimiter } from '../middleware/login-rate-limit.middleware.js'
import { createProfileGetHandler, createProfileUpdateHandler } from '../controllers/profile.controller.js'
import {
  createAccountGetHandler,
  createAccountNameUpdateHandler,
  createEmailChangeRequestHandler,
  createEmailConfirmationHandler,
  createPasswordChangeHandler,
} from '../controllers/account.controller.js'
import {
  emailChangeRateLimiter,
  emailConfirmationRateLimiter,
  passwordChangeRateLimiter,
} from '../middleware/account-rate-limit.middleware.js'

export const authRouter = Router()

authRouter.post('/cadastro', registerDonorHandler)
authRouter.post('/login', loginRateLimiter, loginHandler)
authRouter.get('/me', authenticateToken, currentUserHandler)
authRouter.get('/perfil', authenticateToken, createProfileGetHandler())
authRouter.put('/perfil', authenticateToken, createProfileUpdateHandler())
authRouter.get('/conta', authenticateToken, createAccountGetHandler())
authRouter.patch('/conta/nome', authenticateToken, createAccountNameUpdateHandler())
authRouter.post('/conta/email', authenticateToken, emailChangeRateLimiter, createEmailChangeRequestHandler())
authRouter.post('/conta/senha', authenticateToken, passwordChangeRateLimiter, createPasswordChangeHandler())
authRouter.post('/email/confirmar', emailConfirmationRateLimiter, createEmailConfirmationHandler())
