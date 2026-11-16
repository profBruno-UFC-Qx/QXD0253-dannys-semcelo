import { Router } from 'express'
import { createScheduleCreateHandler } from '../controllers/schedule.controller.js'
import { authenticateToken } from '../middleware/authentication.middleware.js'
import { authorizeRoles } from '../middleware/role.middleware.js'
export const scheduleRouter = Router()
scheduleRouter.post('/agendamentos', authenticateToken, authorizeRoles('DOADOR'), createScheduleCreateHandler())
