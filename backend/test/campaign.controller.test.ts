import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Request, Response } from 'express'
import type { CampaignOperations } from '../src/controllers/campaign.controller.js'
import type { Campaign } from '../src/types/campaign.js'

process.env.JWT_SECRET ??= 'test-secret-at-least-32-bytes-long!!'
process.env.DATABASE_URL ??= 'postgresql://test:test@localhost:5432/test'

const {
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
} = await import('../src/controllers/campaign.controller.js')

const campaign: Campaign = {
  id: '10000000-0000-4000-8000-000000000001',
  administratorId: 'admin-42',
  title: 'Campanha de alimentos',
  description: 'Arrecadação de alimentos.',
  photoUrl: null,
  startsAt: new Date('2026-10-26T00:00:00.000Z'),
  endsAt: null,
  status: 'RASCUNHO',
  createdAt: new Date('2026-10-01T00:00:00.000Z'),
  goals: [],
  version: 1,
}

function operations(overrides: Partial<CampaignOperations> = {}): CampaignOperations {
  return {
    create: async () => campaign,
    delete: async () => undefined,
    getPublicDetail: async () => ({ campaign, items: [] }),
    getAdminCampaign: async () => campaign,
    list: async () => ({
      campaigns: [campaign],
      total: 1,
      summary: { total: 1, active: 0, draft: 1, closed: 0, urgent: 0 },
    }),
    listCategories: async () => [],
    listItems: async () => [],
    update: async () => campaign,
    replace: async () => campaign,
    ...overrides,
  }
}

test('public campaign detail returns item targets and progress without administrative fields', async () => {
  const detailedCampaign = {
    ...campaign,
    status: 'ATIVA' as const,
    goals: [{
      itemId: '10000000-0000-4000-8000-000000000002',
      itemName: 'Arroz',
      unit: 'kg',
      targetQuantity: '500',
    }],
  }
  const response = await callHandler(createPublicCampaignDetailHandler(operations({
    getPublicDetail: async () => ({
      campaign: detailedCampaign,
      items: [{
        itemId: '10000000-0000-4000-8000-000000000002',
        name: 'Arroz',
        unit: 'kg',
        targetQuantity: '500',
        receivedQuantity: '320',
        percentage: 64,
      }],
    }),
  })), { params: { id: campaign.id } })

  assert.equal(response.status, 200)
  assert.deepEqual(response.body, {
    campanha: {
      id: campaign.id,
      titulo: campaign.title,
      descricao: campaign.description,
      fotoUrl: null,
      inicioEm: '2026-10-26',
      encerraEm: null,
      status: 'ATIVA',
      criadoEm: campaign.createdAt,
      itens: [{
        itemId: '10000000-0000-4000-8000-000000000002',
        nome: 'Arroz',
        unidadeMedida: 'kg',
        quantidadeMeta: '500',
        quantidadeRecebida: '320',
        percentual: 64,
      }],
    },
  })
})

test('public detail returns the same not found response for invalid campaign ids', async () => {
  let lookedUp = false
  const response = await callHandler(createPublicCampaignDetailHandler(operations({
    getPublicDetail: async () => { lookedUp = true; throw new Error('should not query invalid id') },
  })), { params: { id: 'not-a-uuid' } })
  assert.equal(response.status, 404)
  assert.deepEqual(response.body, { erro: 'Campanha não encontrada.' })
  assert.equal(lookedUp, false)
})

async function callHandler(
  handler: ReturnType<typeof createAdminCampaignCreateHandler>,
  input: {
    body?: unknown
    params?: Record<string, string>
    query?: Record<string, unknown>
    user?: { id: string; role: 'ADMINISTRADOR' | 'VOLUNTARIO' | 'DOADOR' }
    headers?: Record<string, string>
  } = {},
) {
  const result: { status?: number; body?: unknown; ended?: boolean; headers?: Record<string, string> } = {}
  const request = {
    body: input.body,
    params: input.params ?? {},
    query: input.query ?? {},
    user: input.user,
    get(name: string) {
      const headers = input.headers ?? {}
      return headers[name] ?? headers[name.toLowerCase()]
    },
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
    set(name: string, value: string) {
      result.headers ??= {}
      result.headers[name] = value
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
  assert.deepEqual(response.body, {
    campanhas: [{
      id: campaign.id,
      titulo: campaign.title,
      descricao: campaign.description,
      fotoUrl: null,
      inicioEm: '2026-10-26',
      encerraEm: null,
      status: 'RASCUNHO',
      criadoEm: campaign.createdAt,
      progressoMedio: null,
    }],
    pagina: 1,
    limite: 20,
    total: 1,
    totalPaginas: 1,
  })
  assert.deepEqual((response.body as { campanhas: unknown[] }).campanhas[0], {
    id: campaign.id,
    titulo: campaign.title,
    descricao: campaign.description,
    fotoUrl: null,
    inicioEm: '2026-10-26',
    encerraEm: null,
    status: 'RASCUNHO',
    criadoEm: campaign.createdAt,
    progressoMedio: null,
  })
})

test('public category catalogue is anonymous and maps the public contract', async () => {
  const response = await callHandler(createPublicCampaignCategoriesHandler(operations({
    listCategories: async () => [{ id: 'category-1', name: 'Alimentos' }],
  })))
  assert.equal(response.status, 200)
  assert.deepEqual(response.body, { categorias: [{ id: 'category-1', nome: 'Alimentos' }] })
})

test('public listing includes the aggregated progress summary', async () => {
  const response = await callHandler(createPublicCampaignListHandler(operations({
    list: async () => ({ campaigns: [campaign], total: 1, progressById: { [campaign.id]: 75 } }),
  })))
  assert.equal((response.body as { campanhas: Array<{ progressoMedio: number }> }).campanhas[0]?.progressoMedio, 75)
})

test('public campaign listing forwards a validated category id to the server query', async () => {
  const categoryId = '10000000-0000-4000-8000-000000000001'
  let requestedCategory: string | undefined
  const response = await callHandler(createPublicCampaignListHandler(operations({
    list: async (options) => {
      requestedCategory = options.categoryId
      return { campaigns: [], total: 0 }
    },
  })), { query: { categoriaId: categoryId } })
  assert.equal(response.status, 200)
  assert.equal(requestedCategory, categoryId)
})

test('public campaign listing rejects malformed or repeated category ids before querying', async () => {
  let queried = false
  const handler = createPublicCampaignListHandler(operations({
    list: async () => { queried = true; return { campaigns: [], total: 0 } },
  }))
  for (const categoriaId of ['not-a-uuid', ['10000000-0000-4000-8000-000000000001']]) {
    const response = await callHandler(handler, { query: { categoriaId } })
    assert.equal(response.status, 400)
  }
  assert.equal(queried, false)
})

test('public campaign listing returns zero pages for an empty result and preserves requested page', async () => {
  const response = await callHandler(createPublicCampaignListHandler(operations({
    list: async () => ({ campaigns: [], total: 0 }),
  })), { query: { page: '4', limit: '2' } })

  assert.equal(response.status, 200)
  assert.deepEqual(response.body, {
    campanhas: [], pagina: 4, limite: 2, total: 0, totalPaginas: 0,
  })
})

test('public campaign listing rejects unsafe pagination values before querying', async () => {
  let queried = false
  const handler = createPublicCampaignListHandler(operations({
    list: async () => {
      queried = true
      return { campaigns: [], total: 0 }
    },
  }))

  for (const query of [
    { page: '0' },
    { page: '1.5' },
    { page: '9007199254740992' },
    { page: ['1', '2'] },
    { page: '9007199254740991' },
    { limit: '0' },
    { limit: '101' },
    { limit: 'texto' },
  ]) {
    const response = await callHandler(handler, { query })
    assert.equal(response.status, 400)
    assert.deepEqual(response.body, { erro: 'Informe parâmetros de paginação válidos.' })
  }

  assert.equal(queried, false)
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

test('admin detail and item catalog require a session and return editable campaign data', async () => {
  let detailId = ''
  const detailHandler = createAdminCampaignDetailHandler(operations({
    getAdminCampaign: async (id) => { detailId = id; return campaign },
  }))
  assert.equal((await callHandler(detailHandler, { params: { id: campaign.id } })).status, 401)
  const detail = await callHandler(detailHandler, { params: { id: campaign.id }, user: { id: 'admin-42', role: 'ADMINISTRADOR' } })
  assert.equal(detail.status, 200)
  assert.equal(detailId, campaign.id)
  assert.equal((detail.body as { campanha: { versao: number; metas: unknown[] } }).campanha.versao, 1)

  const itemsHandler = createAdminCampaignItemsHandler(operations({
    listItems: async () => [{ id: 'item-1', name: 'Arroz', unit: 'kg', categoryId: 'cat-1', categoryName: 'Alimentos' }],
  }))
  assert.equal((await callHandler(itemsHandler)).status, 401)
  const items = await callHandler(itemsHandler, { user: { id: 'admin-42', role: 'ADMINISTRADOR' } })
  assert.deepEqual(items.body, { itens: [{ id: 'item-1', nome: 'Arroz', unidadeMedida: 'kg', categoriaId: 'cat-1', categoriaNome: 'Alimentos' }] })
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
    id: campaign.id,
    administradorId: 'admin-42',
    titulo: 'Campanha de alimentos',
    descricao: 'Arrecadação de alimentos.',
    fotoUrl: null,
    inicioEm: '2026-10-26',
    encerraEm: null,
    status: 'RASCUNHO',
    versao: 1,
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
    user: { id: 'admin-42', role: 'ADMINISTRADOR' },
    params: { id: campaign.id },
    headers: { 'If-Match': '"1"' },
    body: { titulo: 'Novo título' },
  })
  const deleted = await callHandler(createAdminCampaignDeleteHandler(api), {
    params: { id: campaign.id }, user: { id: 'admin-42', role: 'ADMINISTRADOR' },
  })
  const publicDetail = await callHandler(createPublicCampaignDetailHandler(api), { params: { id: campaign.id } })

  assert.equal(adminList.status, 200)
  assert.deepEqual((adminList.body as { resumo: unknown }).resumo, {
    total: 1,
    ativas: 0,
    rascunhos: 1,
    encerradas: 0,
    prazosProximos: 0,
  })
  assert.equal(updated.status, 200)
  assert.equal(updatedId, campaign.id)
  assert.equal(deleted.status, 204)
  assert.equal(deleted.ended, true)
  assert.equal(deletedId, campaign.id)
  assert.equal(publicDetail.status, 200)
})

test('admin campaign listing preserves global summary counts independent of active filters', async () => {
  let capturedOptions: unknown
  const response = await callHandler(createAdminCampaignListHandler(operations({
    list: async (options) => {
      capturedOptions = options
      return {
        campaigns: [{ ...campaign, status: 'ATIVA' }],
        total: 3,
        summary: { total: 10, active: 3, draft: 4, closed: 3, urgent: 1 },
      }
    },
  })), {
    user: { id: 'admin-42', role: 'ADMINISTRADOR' },
    query: { page: '1', limit: '20', status: 'ATIVA', busca: 'alimentos' },
  })

  assert.equal(response.status, 200)
  assert.deepEqual(capturedOptions, { page: 1, limit: 20, status: 'ATIVA', search: 'alimentos' })
  assert.equal((response.body as { total: number }).total, 3)
  assert.deepEqual((response.body as { resumo: unknown }).resumo, {
    total: 10,
    ativas: 3,
    rascunhos: 4,
    encerradas: 3,
    prazosProximos: 1,
  })
})

test('PATCH rejects missing or malformed campaign versions before writing', async () => {
  let updates = 0
  const handler = createAdminCampaignUpdateHandler(operations({
    update: async () => { updates += 1; return campaign },
  }))
  const params = { id: campaign.id }
  const body = { titulo: 'Título atualizado' }
  assert.equal((await callHandler(handler, { params, body })).status, 400)
  assert.equal((await callHandler(handler, { params, body, headers: { 'If-Match': '1' } })).status, 400)
  assert.equal((await callHandler(handler, { params: { id: 'invalid' }, body, headers: { 'If-Match': '"1"' } })).status, 400)
  assert.equal(updates, 0)
})

test('PUT replaces the complete campaign representation with the authenticated administrator', async () => {
  const captured: { id?: string; administratorId?: string; expectedVersion?: number; input?: unknown } = {}
  const handler = createAdminCampaignReplaceHandler(operations({
    replace: async (id, administratorId, _expectedVersion, input) => {
      captured.id = id
      captured.administratorId = administratorId
      captured.expectedVersion = _expectedVersion
      captured.input = input
      return campaign
    },
  }))
  const response = await callHandler(handler, {
    params: { id: campaign.id },
    headers: { 'If-Match': '"1"' },
    user: { id: 'admin-42', role: 'ADMINISTRADOR' },
    body: {
      titulo: 'Título', descricao: 'Descrição', inicioEm: '2026-10-26',
      encerraEm: null, fotoUrl: null, metas: [],
    },
  })

  assert.equal(response.status, 200)
  assert.equal(captured.id, campaign.id)
  assert.equal(captured.administratorId, 'admin-42')
  assert.equal(captured.expectedVersion, 1)
  assert.equal(response.headers?.ETag, '"1"')
  assert.deepEqual(captured.input, {
    title: 'Título', description: 'Descrição', startsAt: new Date('2026-10-26T00:00:00.000Z'),
    endsAt: null, photoUrl: null, goals: [],
  })
})

test('PUT rejects incomplete payloads, status replacement and malformed UUIDs', async () => {
  let replacements = 0
  const handler = createAdminCampaignReplaceHandler(operations({
    replace: async () => { replacements += 1; return campaign },
  }))
  const user = { id: 'admin-42', role: 'ADMINISTRADOR' as const }
  const params = { id: campaign.id }
  const complete = {
    titulo: 'Título', descricao: 'Descrição', inicioEm: '2026-10-26',
    encerraEm: null, fotoUrl: null, metas: [],
  }
  const headers = { 'If-Match': '"1"' }
  const incomplete = await callHandler(handler, { params, headers, user, body: { titulo: 'Título' } })
  const statusOverride = await callHandler(handler, { params, headers, user, body: { ...complete, status: 'ATIVA' } })
  const invalidId = await callHandler(handler, { params: { id: 'not-a-uuid' }, headers, user, body: complete })
  const missingVersion = await callHandler(handler, { params, user, body: complete })
  assert.equal(incomplete.status, 400)
  assert.equal(statusOverride.status, 400)
  assert.equal(invalidId.status, 400)
  assert.equal(missingVersion.status, 400)
  assert.equal(replacements, 0)
})
