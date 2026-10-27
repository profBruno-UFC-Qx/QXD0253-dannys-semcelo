import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Request, Response } from 'express'
import type { CampaignOperations } from '../src/controllers/campaign.controller.js'
import type { Campaign } from '../src/types/campaign.js'

process.env.JWT_SECRET ??= 'test-secret-at-least-32-bytes-long!!'
process.env.DATABASE_URL ??= 'postgresql://test:test@localhost:5432/test'

const {
  createAdminCampaignCreateHandler,
  createAdminCampaignDeleteHandler,
  createAdminCampaignListHandler,
  createAdminCampaignUpdateHandler,
  createPublicCampaignDetailHandler,
  createPublicCampaignListHandler,
} = await import('../src/controllers/campaign.controller.js')

const campaign: Campaign = {
  id: 'campaign-1',
  administratorId: 'admin-42',
  title: 'Campanha de alimentos',
  description: 'Arrecadação de alimentos.',
  photoUrl: null,
  startsAt: new Date('2026-10-26T00:00:00.000Z'),
  endsAt: null,
  status: 'RASCUNHO',
  createdAt: new Date('2026-10-01T00:00:00.000Z'),
  goals: [],
}

function operations(overrides: Partial<CampaignOperations> = {}): CampaignOperations {
  return {
    create: async () => campaign,
    delete: async () => undefined,
    get: async () => campaign,
    list: async () => ({ campaigns: [campaign], total: 1 }),
    update: async () => campaign,
    ...overrides,
  }
}

async function callHandler(
  handler: ReturnType<typeof createAdminCampaignCreateHandler>,
  input: {
    body?: unknown
    params?: Record<string, string>
    query?: Record<string, unknown>
    user?: { id: string; role: 'ADMINISTRADOR' | 'VOLUNTARIO' | 'DOADOR' }
  } = {},
) {
  const result: { status?: number; body?: unknown; ended?: boolean } = {}
  const request = {
    body: input.body,
    params: input.params ?? {},
    query: input.query ?? {},
    user: input.user,
  }
  const response = {
    status(status: number) {
      result.status = status
      return this
    },
    json(body: unknown) {
      result.body = body
      return this
    },
    end() {
      result.ended = true
      return this
    },
  }

  await handler(request as Request, response as Response, () => undefined)
  return result
}

test('public campaign listing asks only for campaigns visible to visitors', async () => {
  let requestedPublicOnly: boolean | undefined
  const response = await callHandler(createPublicCampaignListHandler(operations({
    list: async (options) => {
      requestedPublicOnly = options.publicOnly
      return { campaigns: [campaign], total: 1 }
    },
  })))

  assert.equal(response.status, 200)
  assert.equal(requestedPublicOnly, true)
  assert.deepEqual((response.body as { campanhas: unknown[] }).campanhas[0], {
    id: campaign.id,
    titulo: campaign.title,
    descricao: campaign.description,
    fotoUrl: null,
    inicioEm: '2026-10-26',
    encerraEm: null,
    status: 'RASCUNHO',
    criadoEm: campaign.createdAt,
  })
})

test('campaign administration requires authentication and forwards the user id to creation', async () => {
  const body = { titulo: 'Campanha', descricao: 'Descrição', inicioEm: '2026-10-26' }
  assert.equal((await callHandler(createAdminCampaignCreateHandler(operations()), { body })).status, 401)

  let actorId: string | undefined
  const response = await callHandler(createAdminCampaignCreateHandler(operations({
    create: async (administratorId) => {
      actorId = administratorId
      return campaign
    },
  })), { body, user: { id: 'admin-42', role: 'ADMINISTRADOR' } })
  assert.equal(response.status, 201)
  assert.equal(actorId, 'admin-42')
})

test('campaign creation rejects unknown fields and calendar-invalid dates', async () => {
  const handler = createAdminCampaignCreateHandler(operations())
  const user = { id: 'admin-42', role: 'ADMINISTRADOR' as const }
  const invalidDate = await callHandler(handler, {
    body: { titulo: 'Campanha', descricao: 'Descrição', inicioEm: '2026-02-30' },
    user,
  })
  const elevatedRole = await callHandler(handler, {
    body: { titulo: 'Campanha', descricao: 'Descrição', inicioEm: '2026-10-26', papel: 'ADMINISTRADOR' },
    user,
  })
  assert.equal(invalidDate.status, 400)
  assert.equal(elevatedRole.status, 400)
})

test('campaign creation parses goals and returns the authenticated administrator and saved goals', async () => {
  let capturedInput: unknown
  const createdCampaign: Campaign = {
    ...campaign,
    administratorId: 'admin-42',
    goals: [{
      itemId: '10000000-0000-4000-8000-000000000001',
      itemName: 'Arroz',
      unit: 'kg',
      targetQuantity: '500.25',
    }],
  }
  const handler = createAdminCampaignCreateHandler(operations({
    create: async (_administratorId, input) => {
      capturedInput = input
      return createdCampaign
    },
  }))
  const response = await callHandler(handler, {
    body: {
      titulo: 'Campanha',
      descricao: 'Descrição',
      inicioEm: '2026-10-26',
      encerraEm: null,
      metas: [{ itemId: '10000000-0000-4000-8000-000000000001', quantidadeMeta: '500.25' }],
    },
    user: { id: 'admin-42', role: 'ADMINISTRADOR' },
  })

  assert.equal(response.status, 201)
  assert.deepEqual((capturedInput as { goals: unknown }).goals, [{ itemId: '10000000-0000-4000-8000-000000000001', targetQuantity: '500.25' }])
  assert.equal((capturedInput as { endsAt: unknown }).endsAt, null)
  assert.deepEqual((response.body as { campanha: unknown }).campanha, {
    id: 'campaign-1',
    administradorId: 'admin-42',
    titulo: 'Campanha de alimentos',
    descricao: 'Arrecadação de alimentos.',
    fotoUrl: null,
    inicioEm: '2026-10-26',
    encerraEm: null,
    status: 'RASCUNHO',
    criadoEm: campaign.createdAt,
    metas: [{ itemId: '10000000-0000-4000-8000-000000000001', itemNome: 'Arroz', unidadeMedida: 'kg', quantidadeMeta: '500.25' }],
  })
})

test('campaign creation rejects malformed goal payloads', async () => {
  const handler = createAdminCampaignCreateHandler(operations())
  const user = { id: 'admin-42', role: 'ADMINISTRADOR' as const }
  const invalidGoals = await callHandler(handler, {
    body: { titulo: 'Campanha', descricao: 'Descrição', inicioEm: '2026-10-26', metas: 'not-an-array' },
    user,
  })
  const unknownGoalField = await callHandler(handler, {
    body: {
      titulo: 'Campanha', descricao: 'Descrição', inicioEm: '2026-10-26',
      metas: [{ itemId: '10000000-0000-4000-8000-000000000001', quantidadeMeta: '1', unidade: 'kg' }],
    },
    user,
  })
  assert.equal(invalidGoals.status, 400)
  assert.equal(unknownGoalField.status, 400)
})

test('admin list, update, delete and public detail delegate to campaign operations', async () => {
  let updatedId: string | undefined
  let deletedId: string | undefined
  const api = operations({
    update: async (id) => {
      updatedId = id
      return campaign
    },
    delete: async (id) => {
      deletedId = id
    },
    get: async (id) => {
      assert.equal(id, campaign.id)
      return { ...campaign, status: 'ATIVA' }
    },
  })

  const adminList = await callHandler(createAdminCampaignListHandler(api), {
    user: { id: 'admin-42', role: 'ADMINISTRADOR' },
  })
  const updated = await callHandler(createAdminCampaignUpdateHandler(api), {
    params: { id: campaign.id },
    body: { titulo: 'Novo título' },
  })
  const deleted = await callHandler(createAdminCampaignDeleteHandler(api), { params: { id: campaign.id } })
  const publicDetail = await callHandler(createPublicCampaignDetailHandler(api), { params: { id: campaign.id } })

  assert.equal(adminList.status, 200)
  assert.equal(updated.status, 200)
  assert.equal(updatedId, campaign.id)
  assert.equal(deleted.status, 204)
  assert.equal(deleted.ended, true)
  assert.equal(deletedId, campaign.id)
  assert.equal(publicDetail.status, 200)
})
