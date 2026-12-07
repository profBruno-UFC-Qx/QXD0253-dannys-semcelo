import { Router } from 'express'
import { createMovementHandler } from '../controllers/inventory.controller.js'
import { createInventoryListHandler } from '../controllers/inventory-list.controller.js'
import { authenticateToken } from '../middleware/authentication.middleware.js'
import { authorizeRoles } from '../middleware/role.middleware.js'

export const inventoryRouter = Router()
inventoryRouter.get('/itens', authenticateToken, authorizeRoles('VOLUNTARIO', 'ADMINISTRADOR'), createInventoryListHandler())
inventoryRouter.post('/itens/:id/movimentacao', authenticateToken, authorizeRoles('VOLUNTARIO', 'ADMINISTRADOR'), createMovementHandler())
