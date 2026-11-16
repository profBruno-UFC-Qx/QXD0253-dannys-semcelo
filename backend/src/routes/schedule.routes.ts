import { Router } from 'express'
import {
  createScheduleCreateHandler,
  createScheduleStatusUpdateHandler,
} from '../controllers/schedule.controller.js'
import { authenticateToken } from '../middleware/authentication.middleware.js'
import { authorizeRoles } from '../middleware/role.middleware.js'
export const scheduleRouter = Router()
scheduleRouter.post('/agendamentos', authenticateToken, authorizeRoles('DOADOR'), createScheduleCreateHandler())

const updateStatus = [
  authenticateToken,
  authorizeRoles('ADMINISTRADOR', 'VOLUNTARIO'),
  createScheduleStatusUpdateHandler(),
] as const

scheduleRouter.patch('/agendamentos/:id/status', ...updateStatus)
scheduleRouter.put('/agendamentos/:id/status', ...updateStatus)
scheduleRouter.patch('/agendamentos/:id', ...updateStatus)
