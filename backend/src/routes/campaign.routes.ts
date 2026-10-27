import { Router } from 'express'
import {
  createAdminCampaignCreateHandler,
  createAdminCampaignDetailHandler,
  createAdminCampaignItemsHandler,
  createAdminCampaignDeleteHandler,
  createAdminCampaignListHandler,
  createAdminCampaignReplaceHandler,
  createAdminCampaignUpdateHandler,
  createPublicCampaignDetailHandler,
  createPublicCampaignCategoriesHandler,
  createPublicCampaignListHandler,
} from '../controllers/campaign.controller.js'
import { authenticateToken } from '../middleware/authentication.middleware.js'
import { authorizeRoles } from '../middleware/role.middleware.js'

export const campaignRouter = Router()

campaignRouter.get('/campanhas', createPublicCampaignListHandler())
campaignRouter.get('/campanhas/:id', createPublicCampaignDetailHandler())
campaignRouter.get('/categorias', createPublicCampaignCategoriesHandler())

campaignRouter.get(
  '/admin/campanhas',
  authenticateToken,
  authorizeRoles('ADMINISTRADOR'),
  createAdminCampaignListHandler(),
)
campaignRouter.get(
  '/admin/campanhas/:id',
  authenticateToken,
  authorizeRoles('ADMINISTRADOR'),
  createAdminCampaignDetailHandler(),
)
campaignRouter.get(
  '/admin/itens',
  authenticateToken,
  authorizeRoles('ADMINISTRADOR'),
  createAdminCampaignItemsHandler(),
)
campaignRouter.post(
  '/admin/campanhas',
  authenticateToken,
  authorizeRoles('ADMINISTRADOR'),
  createAdminCampaignCreateHandler(),
)
campaignRouter.patch(
  '/admin/campanhas/:id',
  authenticateToken,
  authorizeRoles('ADMINISTRADOR'),
  createAdminCampaignUpdateHandler(),
)
campaignRouter.put(
  '/admin/campanhas/:id',
  authenticateToken,
  authorizeRoles('ADMINISTRADOR'),
  createAdminCampaignReplaceHandler(),
)
campaignRouter.delete(
  '/admin/campanhas/:id',
  authenticateToken,
  authorizeRoles('ADMINISTRADOR'),
  createAdminCampaignDeleteHandler(),
)
