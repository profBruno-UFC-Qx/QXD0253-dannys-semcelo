import { describe, expect, it, vi } from 'vitest'
import type { CampaignCategory, CampaignPage } from '../src/types/campaign'
import {
  aboutHub,
  aboutPillars,
  aboutTransparencyHighlights,
  aboutWorkflowSteps,
  campaignCountLabel,
  categoryCountLabel,
  formatAboutCount,
  resolveSecondaryAboutAction,
  useAboutOverview,
} from '../src/views/about'

function createCampaignPage(total: number): CampaignPage {
  return {
    campaigns: [],
    progressById: {},
    page: 1,
    limit: 1,
    total,
    totalPages: total > 0 ? total : 0,
  }
}

const sampleCategories: CampaignCategory[] = [
  { id: '10000000-0000-4000-8000-000000000001', name: 'Alimentos' },
  { id: '10000000-0000-4000-8000-000000000002', name: 'Higiene' },
]

describe('about view controller and content', () => {
  it('resolves role-appropriate secondary actions for visitors and authenticated users', () => {
    expect(resolveSecondaryAboutAction(null)).toEqual({
      label: 'Entrar / Cadastrar',
      to: '/login',
      icon: 'person',
    })
    expect(resolveSecondaryAboutAction(undefined)).toEqual({
      label: 'Entrar / Cadastrar',
      to: '/login',
      icon: 'person',
    })
    expect(resolveSecondaryAboutAction('DOADOR')).toEqual({
      label: 'Meu histórico',
      to: '/historico',
      icon: 'history',
    })
    expect(resolveSecondaryAboutAction('VOLUNTARIO')).toEqual({
      label: 'Ver agendamentos',
      to: '/agendamentos',
      icon: 'calendar_month',
    })
    expect(resolveSecondaryAboutAction('ADMINISTRADOR')).toEqual({
      label: 'Painel de gestão',
      to: '/admin',
      icon: 'admin_panel_settings',
    })
  })

  it('formats metric counts and singular/plural labels consistently', () => {
    expect(formatAboutCount(4, true)).toBe('—')
    expect(formatAboutCount(null, false)).toBe('—')
    expect(formatAboutCount(0, false)).toBe('0')
    expect(formatAboutCount(5, false)).toBe('5')

    expect(campaignCountLabel(1)).toBe('Campanha ativa')
    expect(campaignCountLabel(0)).toBe('Campanhas ativas')
    expect(campaignCountLabel(null)).toBe('Campanhas ativas')

    expect(categoryCountLabel(1)).toBe('Categoria atendida')
    expect(categoryCountLabel(3)).toBe('Categorias atendidas')
    expect(categoryCountLabel(null)).toBe('Categorias atendidas')
  })

  it('loads public campaign and category counts without requiring authentication', async () => {
    const fetchCampaigns = vi.fn().mockResolvedValue(createCampaignPage(6))
    const fetchCategories = vi.fn().mockResolvedValue(sampleCategories)

    const overview = useAboutOverview({
      fetchCampaigns: fetchCampaigns as never,
      fetchCategories: fetchCategories as never,
    })

    expect(overview.loading.value).toBe(true)
    await overview.load()

    expect(fetchCampaigns).toHaveBeenCalledWith(1, 1)
    expect(fetchCategories).toHaveBeenCalledTimes(1)
    expect(overview.loading.value).toBe(false)
    expect(overview.activeCampaignsCount.value).toBe(6)
    expect(overview.categoriesCount.value).toBe(2)
    expect(overview.hasUnavailableMetrics.value).toBe(false)
  })

  it('preserves available metrics when only one public endpoint fails', async () => {
    const fetchCampaigns = vi.fn().mockRejectedValue(new Error('Rede indisponível'))
    const fetchCategories = vi.fn().mockResolvedValue(sampleCategories)

    const overview = useAboutOverview({
      fetchCampaigns: fetchCampaigns as never,
      fetchCategories: fetchCategories as never,
    })

    await overview.load()

    expect(overview.loading.value).toBe(false)
    expect(overview.activeCampaignsCount.value).toBeNull()
    expect(overview.categoriesCount.value).toBe(2)
    expect(overview.hasUnavailableMetrics.value).toBe(true)
  })

  it('falls back gracefully when all public metric requests fail', async () => {
    const fetchCampaigns = vi.fn().mockRejectedValue(new Error('Falha de campanhas'))
    const fetchCategories = vi.fn().mockRejectedValue(new Error('Falha de categorias'))

    const overview = useAboutOverview({
      fetchCampaigns: fetchCampaigns as never,
      fetchCategories: fetchCategories as never,
    })

    await expect(overview.load()).resolves.toBeUndefined()
    expect(overview.loading.value).toBe(false)
    expect(overview.activeCampaignsCount.value).toBeNull()
    expect(overview.categoriesCount.value).toBeNull()
    expect(overview.hasUnavailableMetrics.value).toBe(true)
  })

  it('ignores stale responses when load is triggered more than once', async () => {
    let resolveFirstCampaigns: (value: CampaignPage) => void = () => undefined
    const firstCampaigns = new Promise<CampaignPage>((resolve) => {
      resolveFirstCampaigns = resolve
    })

    const fetchCampaigns = vi.fn()
      .mockReturnValueOnce(firstCampaigns)
      .mockResolvedValueOnce(createCampaignPage(9))
    const fetchCategories = vi.fn()
      .mockResolvedValueOnce([sampleCategories[0]!])
      .mockResolvedValueOnce(sampleCategories)

    const overview = useAboutOverview({
      fetchCampaigns: fetchCampaigns as never,
      fetchCategories: fetchCategories as never,
    })

    const firstLoad = overview.load()
    const secondLoad = overview.load()

    await secondLoad
    resolveFirstCampaigns(createCampaignPage(1))
    await firstLoad

    expect(overview.activeCampaignsCount.value).toBe(9)
    expect(overview.categoriesCount.value).toBe(2)
    expect(overview.loading.value).toBe(false)
  })

  it('defines complete institutional content aligned with the Quixadá hub', () => {
    expect(aboutPillars).toHaveLength(3)
    expect(aboutWorkflowSteps).toHaveLength(4)
    expect(aboutTransparencyHighlights).toHaveLength(3)
    expect(aboutHub.organization).toBe('Instituto Conecta Sertão')
    expect(aboutHub.initials).toBe('CS')
    expect(aboutHub.details.length).toBeGreaterThanOrEqual(3)
  })
})
