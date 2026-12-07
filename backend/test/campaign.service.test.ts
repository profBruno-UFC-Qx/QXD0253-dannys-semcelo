import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { CampaignRepository } from '../src/services/campaign.service.js'

process.env.JWT_SECRET ??= 'test-secret-at-least-32-bytes-long!!'
process.env.DATABASE_URL ??= 'postgresql://test:test@localhost:5432/test'

const {
  CampaignNotFoundError,
  CampaignValidationError,
  CampaignConflictError,
  createCampaign,
  deleteCampaign,
  getCampaign,
  listCampaigns,
  updateCampaign,
  replaceCampaign,
  getPublicCampaignDetail,
} = await import('../src/services/campaign.service.js')

const today = new Date('2026-10-26T00:00:00.000Z')
const campaign = {
  id: 'campaign-1',
  administratorId: 'admin-1',
  title: 'Campanha de alimentos',
  description: 'Arrecadação de alimentos.',
  photoUrl: null,
  startsAt: today,
  endsAt: null,
  status: 'RASCUNHO' as const,
  createdAt: today,
  goals: [],
  version: 1,
}

function repository(overrides: Partial<CampaignRepository> = {}): CampaignRepository {
  return {
    createCampaign: async () => campaign,
    deleteCampaign: async () => true,
    findCampaignById: async () => campaign,
    findCampaignDetail: async () => ({ campaign, receivedByItem: {} }),
    listCampaigns: async () => ({ campaigns: [campaign], total: 1 }),
    listActiveCategories: async () => [],
    updateCampaign: async () => campaign,
    replaceCampaign: async () => campaign,
    ...overrides,
  }
}

test('creates a normalized draft attributed to the authenticated administrator', async () => {
  let persisted: { administratorId: string; input: unknown } | undefined
  const created = await createCampaign('admin-1', {
    title: '  Campanha de alimentos  ',
    description: '  Arrecadação de alimentos.  ',
    startsAt: today,
    goals: [],
  }, repository({
    createCampaign: async (administratorId, input) => {
      persisted = { administratorId, input }
      return { ...campaign, title: input.title, description: input.description }
    },
  }))

  assert.equal(persisted?.administratorId, 'admin-1')
  assert.deepEqual(persisted?.input, {
    title: 'Campanha de alimentos',
    description: 'Arrecadação de alimentos.',
    startsAt: today,
    photoUrl: null,
    status: 'RASCUNHO',
    goals: [],
  })
  assert.equal(created.status, 'RASCUNHO')
})

test('creates a draft with normalized item goals', async () => {
  let capturedInput: unknown
  await createCampaign('admin-1', {
    title: 'Campanha',
    description: 'Descrição',
    startsAt: today,
    goals: [
      { itemId: '10000000-0000-4000-8000-000000000001', targetQuantity: '500.250' },
      { itemId: '10000000-0000-4000-8000-000000000002', targetQuantity: '2' },
    ],
  }, repository({
    createCampaign: async (_administratorId, input) => {
      capturedInput = input
      return campaign
    },
  }))

  assert.deepEqual(capturedInput && (capturedInput as { goals: unknown }).goals, [
    { itemId: '10000000-0000-4000-8000-000000000001', targetQuantity: '500.250' },
    { itemId: '10000000-0000-4000-8000-000000000002', targetQuantity: '2' },
  ])
})

test('rejects repeated items and invalid goal quantities before persistence', async () => {
  let persisted = false
  const fakeRepository = repository({
    createCampaign: async () => {
      persisted = true
      return campaign
    },
  })
  const baseInput = { title: 'Campanha', description: 'Descrição', startsAt: today }

  for (const goals of [
    [{ itemId: '10000000-0000-4000-8000-000000000001', targetQuantity: '1' }, { itemId: '10000000-0000-4000-8000-000000000001', targetQuantity: '2' }],
    [{ itemId: '10000000-0000-4000-8000-000000000001', targetQuantity: '0' }],
    [{ itemId: '10000000-0000-4000-8000-000000000001', targetQuantity: '-1' }],
    [{ itemId: '10000000-0000-4000-8000-000000000001', targetQuantity: '1.1234' }],
    [{ itemId: '10000000-0000-4000-8000-000000000001', targetQuantity: '1000000000' }],
  ]) {
    await assert.rejects(createCampaign('admin-1', { ...baseInput, goals }, fakeRepository), CampaignValidationError)
  }
  assert.equal(persisted, false)
})

test('rejects invalid campaign fields and date ranges before persistence', async () => {
  let called = false
  const fakeRepository = repository({
    createCampaign: async () => {
      called = true
      return campaign
    },
  })

  await assert.rejects(createCampaign('admin-1', {
    title: ' ',
    description: 'Descrição',
    startsAt: today,
  }, fakeRepository), CampaignValidationError)
  await assert.rejects(createCampaign('admin-1', {
    title: 'Campanha',
    description: 'Descrição',
    startsAt: new Date('invalid'),
  }, fakeRepository), CampaignValidationError)
  await assert.rejects(createCampaign('admin-1', {
    title: 'Campanha',
    description: 'Descrição',
    startsAt: today,
    endsAt: new Date('2026-10-25T00:00:00.000Z'),
  }, fakeRepository), CampaignValidationError)
  assert.equal(called, false)
})

test('campaigns start as drafts and cannot reopen after closing', async () => {
  let persisted = false
  await assert.rejects(createCampaign('admin-1', {
    title: 'Campanha',
    description: 'Descrição',
    startsAt: today,
    status: 'ATIVA',
  }, repository({
    createCampaign: async () => {
      persisted = true
      return campaign
    },
  })), CampaignValidationError)
  assert.equal(persisted, false)

  await assert.rejects(updateCampaign('campaign-1', { status: 'ATIVA' }, 1, repository({
    findCampaignById: async () => ({ ...campaign, status: 'ENCERRADA' }),
  })), CampaignConflictError)
})

test('public listing validates pagination and passes an active-only filter', async () => {
  let criteria: unknown
  await listCampaigns({ publicOnly: true, page: 2, limit: 10, today }, repository({
    listCampaigns: async (options) => {
      criteria = options
      return { campaigns: [campaign], total: 1 }
    },
  }))
  assert.deepEqual(criteria, { publicOnly: true, page: 2, limit: 10, today })

  await assert.rejects(listCampaigns({ page: 1, limit: 101 }, repository()), CampaignValidationError)
})

test('public listing computes capped average progress from confirmed item totals', async () => {
  const publicCampaign = {
    ...campaign,
    goals: [
      { itemId: 'item-1', itemName: 'Arroz', unit: 'kg', targetQuantity: '10' },
      { itemId: 'item-2', itemName: 'Feijão', unit: 'kg', targetQuantity: '10' },
    ],
  }
  const result = await listCampaigns({ publicOnly: true, today }, repository({
    listCampaigns: async () => ({
      campaigns: [publicCampaign], total: 1,
      receivedByCampaign: { [publicCampaign.id]: { 'item-1': '12', 'item-2': '5' } },
    }),
  }))
  assert.deepEqual(result.progressById, { [publicCampaign.id]: 75 })
})

test('public listing forwards a category filter to the repository', async () => {
  let criteria: unknown
  await listCampaigns({
    publicOnly: true, page: 2, limit: 10, today, categoryId: '10000000-0000-4000-8000-000000000001',
  }, repository({
    listCampaigns: async (options) => {
      criteria = options
      return { campaigns: [], total: 0 }
    },
  }))
  assert.deepEqual(criteria, {
    publicOnly: true,
    page: 2,
    limit: 10,
    today,
    categoryId: '10000000-0000-4000-8000-000000000001',
  })
})

test('admin listing forwards status and search filters while preserving the global summary', async () => {
  let criteria: unknown
  const summary = { total: 12, active: 5, draft: 4, closed: 3, urgent: 2 }
  const result = await listCampaigns({
    page: 1,
    limit: 20,
    today,
    status: 'ATIVA',
    search: '  alimentos  ',
  }, repository({
    listCampaigns: async (options) => {
      criteria = options
      return { campaigns: [{ ...campaign, status: 'ATIVA' }], total: 5, summary }
    },
  }))

  assert.deepEqual(criteria, {
    publicOnly: false,
    page: 1,
    limit: 20,
    today,
    status: 'ATIVA',
    search: 'alimentos',
  })
  assert.equal(result.total, 5)
  assert.deepEqual(result.summary, summary)
})

test('public category catalogue returns only categories with active items', async () => {
  const { listPublicCampaignCategories } = await import('../src/services/campaign.service.js')
  let called = false
  const result = await listPublicCampaignCategories({
    listActiveCategories: async () => { called = true; return [{ id: 'cat-1', name: 'Alimentos' }] },
  })
  assert.equal(called, true)
  assert.deepEqual(result, [{ id: 'cat-1', name: 'Alimentos' }])
})

test('public listing rejects pagination offsets outside the safe integer range before persistence', async () => {
  let queried = false
  const fakeRepository = repository({
    listCampaigns: async () => {
      queried = true
      return { campaigns: [], total: 0 }
    },
  })

  await assert.rejects(listCampaigns({ page: Number.MAX_SAFE_INTEGER, limit: 100 }, fakeRepository), CampaignValidationError)
  assert.equal(queried, false)
})

test('public detail never returns a draft and missing campaigns return not found', async () => {
  await assert.rejects(getCampaign('campaign-1', true, {
    ...repository(),
    findCampaignById: async () => campaign,
  }), CampaignNotFoundError)

  await assert.rejects(getCampaign('missing', false, {
    ...repository(),
    findCampaignById: async () => null,
  }), CampaignNotFoundError)
})

test('public detail calculates progress per goal using confirmed received quantities', async () => {
  const activeCampaign = {
    ...campaign,
    status: 'ATIVA' as const,
    startsAt: new Date('2020-01-01T00:00:00.000Z'),
    goals: [
      { itemId: 'rice', itemName: 'Arroz', unit: 'kg', targetQuantity: '500' },
      { itemId: 'soap', itemName: 'Sabão', unit: 'unidade', targetQuantity: '2' },
      { itemId: 'water', itemName: 'Água', unit: 'litro', targetQuantity: '1' },
    ],
  }
  const detail = await getPublicCampaignDetail('campaign-1', repository({
    findCampaignDetail: async () => ({
      campaign: activeCampaign,
      receivedByItem: { rice: '320', soap: '3', water: '0' },
    }),
  }))

  assert.deepEqual(detail.items, [
    { itemId: 'rice', name: 'Arroz', unit: 'kg', targetQuantity: '500', receivedQuantity: '320', percentage: 64 },
    { itemId: 'soap', name: 'Sabão', unit: 'unidade', targetQuantity: '2', receivedQuantity: '3', percentage: 150 },
    { itemId: 'water', name: 'Água', unit: 'litro', targetQuantity: '1', receivedQuantity: '0', percentage: 0 },
  ])
})

test('public detail rejects campaigns outside the public window and permits no-goal legacy campaigns', async () => {
  await assert.rejects(getPublicCampaignDetail('campaign-1', repository({
    findCampaignDetail: async () => ({ campaign: { ...campaign, status: 'RASCUNHO' }, receivedByItem: {} }),
  })), CampaignNotFoundError)
  const active = await getPublicCampaignDetail('campaign-1', repository({
    findCampaignDetail: async () => ({
      campaign: { ...campaign, status: 'ATIVA', startsAt: new Date('2020-01-01T00:00:00.000Z') },
      receivedByItem: {},
    }),
  }))
  assert.deepEqual(active.items, [])
})

test('new campaigns cannot be published without at least one goal', async () => {
  let persisted = false
  await assert.rejects(updateCampaign('campaign-1', { status: 'ATIVA' }, 1, repository({
    findCampaignById: async () => ({ ...campaign, status: 'RASCUNHO', goals: [] }),
    updateCampaign: async () => { persisted = true; return { ...campaign, status: 'ATIVA' } },
  })), CampaignConflictError)
  assert.equal(persisted, false)
})

test('updates require fields and deletion reports a missing campaign', async () => {
  await assert.rejects(updateCampaign('campaign-1', {}, 1, repository()), CampaignValidationError)
  const updatedWithExistingGoals = await updateCampaign('campaign-1', { title: 'Título atualizado' }, 1, repository({
    findCampaignById: async () => ({
      ...campaign,
      goals: [{ itemId: '10000000-0000-4000-8000-000000000001', itemName: 'Arroz', unit: 'kg', targetQuantity: '10' }],
    }),
  }))
  assert.equal(updatedWithExistingGoals.status, 'RASCUNHO')
  await assert.rejects(updateCampaign('missing', { title: 'Novo título' }, 1, repository({
    findCampaignById: async () => null,
    updateCampaign: async () => null,
  })), CampaignNotFoundError)
  await assert.rejects(deleteCampaign('missing', 'admin-1', repository({
    deleteCampaign: async () => false,
  })), CampaignNotFoundError)
})

test('limits descriptions and normalizes PATCH fields before persistence', async () => {
  await assert.rejects(createCampaign('admin-1', { title: 'Título', description: 'x'.repeat(10_001), startsAt: today }, repository()), CampaignValidationError)
  await assert.rejects(updateCampaign('campaign-1', { description: 'x'.repeat(10_001) }, 1, repository()), CampaignValidationError)
  let persisted: unknown
  await updateCampaign('campaign-1', { title: '  Novo título  ', description: '  Nova descrição  ', photoUrl: '  https://example.test/image.png  ' }, 1, repository({
    updateCampaign: async (_id, input) => { persisted = input; return campaign },
  }))
  assert.deepEqual(persisted, { title: 'Novo título', description: 'Nova descrição', photoUrl: 'https://example.test/image.png' })
})

test('PATCH rejects closed campaigns and stale versions without persisting', async () => {
  let persisted = false
  const fakeRepository = repository({ updateCampaign: async () => { persisted = true; return campaign } })
  await assert.rejects(updateCampaign('campaign-1', { title: 'Novo título' }, 1, repository({
    ...fakeRepository,
    findCampaignById: async () => ({ ...campaign, status: 'ENCERRADA' }),
  })), (error: unknown) => error instanceof CampaignConflictError && error.code === 'CAMPANHA_ENCERRADA')
  await assert.rejects(updateCampaign('campaign-1', { title: 'Novo título' }, 2, fakeRepository),
    (error: unknown) => error instanceof CampaignConflictError && error.code === 'EDICAO_CONCORRENTE')
  assert.equal(persisted, false)
})

test('replaces campaign editable fields and goals as a full representation', async () => {
  let captured: { id: string; administratorId: string; expectedVersion: number; input: unknown } | undefined
  const updated = await replaceCampaign('campaign-1', 'admin-2', 1, {
    title: '  Novo título  ',
    description: ' Nova descrição ',
    photoUrl: null,
    startsAt: today,
    endsAt: null,
    goals: [{ itemId: '10000000-0000-4000-8000-000000000001', targetQuantity: '10.500' }],
  }, repository({
    replaceCampaign: async (id, administratorId, expectedVersion, input) => {
      captured = { id, administratorId, expectedVersion, input }
      return { ...campaign, title: input.title, description: input.description }
    },
  }))

  assert.equal(captured?.id, 'campaign-1')
  assert.equal(captured?.administratorId, 'admin-2')
  assert.equal(captured?.expectedVersion, 1)
  assert.deepEqual(captured?.input, {
    title: 'Novo título',
    description: 'Nova descrição',
    photoUrl: null,
    startsAt: today,
    endsAt: null,
    goals: [{ itemId: '10000000-0000-4000-8000-000000000001', targetQuantity: '10.500' }],
  })
  assert.equal(updated.status, 'RASCUNHO')
})

test('rejects editing ended campaigns and activating campaigns without goals', async () => {
  const input = {
    title: 'Campanha',
    description: 'Descrição',
    photoUrl: null,
    startsAt: today,
    endsAt: null,
    goals: [],
  }
  await assert.rejects(replaceCampaign('campaign-1', 'admin-1', 1, input, repository({
    findCampaignById: async () => ({ ...campaign, status: 'ENCERRADA' }),
  })), CampaignConflictError)
  await assert.rejects(replaceCampaign('campaign-1', 'admin-1', 1, input, repository({
    findCampaignById: async () => ({ ...campaign, status: 'ATIVA' }),
  })), CampaignConflictError)
})
