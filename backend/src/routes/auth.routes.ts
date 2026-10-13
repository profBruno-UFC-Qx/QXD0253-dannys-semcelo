import { Router } from 'express'
import {
  currentUserHandler,
  loginHandler,
  registerDonorHandler,
} from '../controllers/auth.controller.js'
import { authenticateToken } from '../middleware/authentication.middleware.js'
import { loginRateLimiter } from '../middleware/login-rate-limit.middleware.js'

export const authRouter = Router()

authRouter.post('/cadastro', registerDonorHandler)
authRouter.post('/login', loginRateLimiter, loginHandler)
authRouter.get('/me', authenticateToken, currentUserHandler)
