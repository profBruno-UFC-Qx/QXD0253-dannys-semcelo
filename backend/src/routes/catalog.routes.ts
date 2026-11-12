import { Router } from 'express'
import {
  createAdminCategoriesListHandler,
  createAdminCategoryCreateHandler,
  createAdminItemCreateHandler,
  createAdminItemUpdateHandler,
  createAdminItemDeleteHandler,
} from '../controllers/catalog.controller.js'
import { authenticateToken } from '../middleware/authentication.middleware.js'
import { authorizeRoles } from '../middleware/role.middleware.js'

export const catalogRouter = Router()

catalogRouter.get('/admin/categorias', authenticateToken, authorizeRoles('ADMINISTRADOR'), createAdminCategoriesListHandler())
catalogRouter.post('/admin/categorias', authenticateToken, authorizeRoles('ADMINISTRADOR'), createAdminCategoryCreateHandler())
catalogRouter.post('/admin/itens', authenticateToken, authorizeRoles('ADMINISTRADOR'), createAdminItemCreateHandler())
catalogRouter.put('/itens/:id', authenticateToken, authorizeRoles('ADMINISTRADOR'), createAdminItemUpdateHandler())
catalogRouter.delete('/itens/:id', authenticateToken, authorizeRoles('ADMINISTRADOR'), createAdminItemDeleteHandler())
