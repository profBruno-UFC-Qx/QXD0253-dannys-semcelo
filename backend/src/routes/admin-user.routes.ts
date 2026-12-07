import { Router } from 'express'
import {
  createAdminUserAuditListHandler,
  createAdminUserDetailHandler,
  createAdminUserInviteHandler,
  createAdminUserListHandler,
  createAdminUserPasswordResetHandler,
  createAdminUserRevokeSessionsHandler,
  createAdminUserRoleUpdateHandler,
  createAdminUserStatusUpdateHandler,
  createAdminUserUpdateHandler,
} from '../controllers/admin-user.controller.js'
import {
  adminUserInviteRateLimiter,
  adminUserPasswordResetRateLimiter,
} from '../middleware/admin-user-rate-limit.middleware.js'
import { authenticateToken } from '../middleware/authentication.middleware.js'
import { authorizeRoles } from '../middleware/role.middleware.js'

export const adminUserRouter = Router()

const requireAdmin = [authenticateToken, authorizeRoles('ADMINISTRADOR')] as const

adminUserRouter.get('/admin/usuarios', ...requireAdmin, createAdminUserListHandler())
adminUserRouter.get('/admin/usuarios/auditoria', ...requireAdmin, createAdminUserAuditListHandler())
adminUserRouter.get('/admin/usuarios/:id', ...requireAdmin, createAdminUserDetailHandler())
adminUserRouter.post('/admin/usuarios', ...requireAdmin, adminUserInviteRateLimiter, createAdminUserInviteHandler())
adminUserRouter.patch('/admin/usuarios/:id', ...requireAdmin, createAdminUserUpdateHandler())
adminUserRouter.patch('/admin/usuarios/:id/papel', ...requireAdmin, createAdminUserRoleUpdateHandler())
adminUserRouter.patch('/admin/usuarios/:id/status', ...requireAdmin, createAdminUserStatusUpdateHandler())
adminUserRouter.post('/admin/usuarios/:id/revogar-sessoes', ...requireAdmin, createAdminUserRevokeSessionsHandler())
adminUserRouter.post(
  '/admin/usuarios/:id/redefinir-senha',
  ...requireAdmin,
  adminUserPasswordResetRateLimiter,
  createAdminUserPasswordResetHandler(),
)
