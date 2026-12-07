import { Router } from 'express'
import {
  currentUserHandler,
  loginHandler,
  registerDonorHandler,
} from '../controllers/auth.controller.js'
import { authenticateToken } from '../middleware/authentication.middleware.js'
import { registrationRateLimiter } from '../middleware/registration-rate-limit.middleware.js'
import { loginRateLimiter } from '../middleware/login-rate-limit.middleware.js'
import { createProfileGetHandler, createProfileUpdateHandler } from '../controllers/profile.controller.js'
import {
  createAccountGetHandler,
  createAccountNameUpdateHandler,
  createEmailChangeRequestHandler,
  createEmailConfirmationHandler,
} from '../controllers/account.controller.js'
import {
  emailChangeRateLimiter,
  emailConfirmationRateLimiter,
  passwordResetCompletionRateLimiter,
  passwordResetRequestRateLimiter,
} from '../middleware/account-rate-limit.middleware.js'
import {
  createPasswordResetCompletionHandler,
  createPasswordResetRequestHandler,
} from '../controllers/password-reset.controller.js'

export const authRouter = Router()

authRouter.post('/cadastro', registrationRateLimiter, registerDonorHandler)
authRouter.post('/login', loginRateLimiter, loginHandler)
authRouter.get('/me', authenticateToken, currentUserHandler)
authRouter.get('/perfil', authenticateToken, createProfileGetHandler())
authRouter.put('/perfil', authenticateToken, createProfileUpdateHandler())
authRouter.get('/conta', authenticateToken, createAccountGetHandler())
authRouter.patch('/conta/nome', authenticateToken, createAccountNameUpdateHandler())
authRouter.post('/conta/email', authenticateToken, emailChangeRateLimiter, createEmailChangeRequestHandler())
authRouter.post('/email/confirmar', emailConfirmationRateLimiter, createEmailConfirmationHandler())
authRouter.post('/senha/recuperar', passwordResetRequestRateLimiter, createPasswordResetRequestHandler())
authRouter.post('/senha/redefinir', passwordResetCompletionRateLimiter, createPasswordResetCompletionHandler())
