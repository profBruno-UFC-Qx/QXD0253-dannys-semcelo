import { Router } from 'express'
import {
  createScheduleCampaignListHandler,
  createScheduleCreateHandler,
  createDonorScheduleCancelHandler,
  createDonorScheduleUpdateHandler,
  createScheduleListHandler,
  createScheduleStatusUpdateHandler,
} from '../controllers/schedule.controller.js'
import { authenticateToken } from '../middleware/authentication.middleware.js'
import { authorizeRoles } from '../middleware/role.middleware.js'
export const scheduleRouter = Router()
scheduleRouter.get('/agendamentos/campanhas', authenticateToken, authorizeRoles('ADMINISTRADOR', 'VOLUNTARIO'), createScheduleCampaignListHandler())
scheduleRouter.get(
  '/agendamentos',
  authenticateToken,
  authorizeRoles('ADMINISTRADOR', 'VOLUNTARIO', 'DOADOR'),
  createScheduleListHandler(),
)
scheduleRouter.get(
  '/admin/agendamentos',
  authenticateToken,
  authorizeRoles('ADMINISTRADOR', 'VOLUNTARIO'),
  createScheduleListHandler(),
)
scheduleRouter.post('/agendamentos', authenticateToken, authorizeRoles('DOADOR'), createScheduleCreateHandler())
scheduleRouter.put(
  '/agendamentos/:id',
  authenticateToken,
  authorizeRoles('DOADOR'),
  createDonorScheduleUpdateHandler(),
)
scheduleRouter.delete(
  '/agendamentos/:id',
  authenticateToken,
  authorizeRoles('DOADOR'),
  createDonorScheduleCancelHandler(),
)

const updateStatus = [
  authenticateToken,
  authorizeRoles('ADMINISTRADOR', 'VOLUNTARIO'),
  createScheduleStatusUpdateHandler(),
] as const

scheduleRouter.patch('/agendamentos/:id/status', ...updateStatus)
scheduleRouter.put('/agendamentos/:id/status', ...updateStatus)
scheduleRouter.patch('/agendamentos/:id', ...updateStatus)
