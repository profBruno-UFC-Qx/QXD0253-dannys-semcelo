import { Router } from 'express'
import { registerDonorHandler } from '../controllers/auth.controller.js'

export const authRouter = Router()

authRouter.post('/cadastro', registerDonorHandler)
