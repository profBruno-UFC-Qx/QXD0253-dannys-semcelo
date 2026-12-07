import { computed, ref } from 'vue'
import { listPublicCampaignCategories, listPublicCampaigns } from '../services/campaign-api'
import type { UserRole } from '../types/auth'

export type AboutPillar = {
  id: string
  icon: string
  title: string
  description: string
}

export type AboutWorkflowStep = {
  step: string
  icon: string
  role: string
  title: string
  description: string
}

export type AboutTransparencyHighlight = {
  id: string
  icon: string
  title: string
  description: string
}

export type AboutHubDetail = {
  id: string
  icon: string
  label: string
  value: string
}

export type AboutAction = {
  label: string
  to: string
  icon: string
}

export type AboutOverviewDependencies = {
  fetchCampaigns?: typeof listPublicCampaigns
  fetchCategories?: typeof listPublicCampaignCategories
}

export const aboutPillars: readonly AboutPillar[] = [
  {
    id: 'mission',
    icon: 'volunteer_activism',
    title: 'Nossa Missão',
    description:
      'Conectar quem deseja ajudar às necessidades reais de famílias em vulnerabilidade, substituindo controles informais por campanhas públicas organizadas, coletas agendadas e estoque rastreável.',
  },
  {
    id: 'region',
    icon: 'location_on',
    title: 'Atuação no Sertão Central',
    description:
      'A partir do Polo Quixadá, articulamos doadores, voluntários e pontos de triagem para ampliar o alcance solidário com logística simples e acolhedora.',
  },
  {
    id: 'transparency',
    icon: 'verified_user',
    title: 'Transparência nas Metas',
    description:
      'Cada campanha informa os itens necessários, suas unidades de medida e o progresso real de arrecadação para que cada contribuição chegue onde faz mais diferença.',
  },
] as const

export const aboutWorkflowSteps: readonly AboutWorkflowStep[] = [
  {
    step: '01',
    icon: 'view_quilt',
    role: 'Visitante ou Doador',
    title: 'Explore o mural público',
    description:
      'Filtre campanhas ativas por categoria, confira prazos e veja quais itens estão mais distantes da meta antes mesmo de fazer login.',
  },
  {
    step: '02',
    icon: 'calendar_month',
    role: 'Doador',
    title: 'Agende a coleta',
    description:
      'Com uma conta gratuita, escolha os itens da campanha, informe data, turno e endereço, e acompanhe tudo pelo seu histórico.',
  },
  {
    step: '03',
    icon: 'local_shipping',
    role: 'Voluntário',
    title: 'Confirmação e conferência',
    description:
      'A equipe voluntária acompanha os agendamentos, confirma a retirada e registra as quantidades efetivamente recebidas na triagem.',
  },
  {
    step: '04',
    icon: 'inventory_2',
    role: 'Voluntário e Administrador',
    title: 'Estoque e distribuição',
    description:
      'As doações conferidas atualizam automaticamente o estoque com alertas de nível mínimo e alimentam o progresso das metas.',
  },
] as const

export const aboutTransparencyHighlights: readonly AboutTransparencyHighlight[] = [
  {
    id: 'goals',
    icon: 'track_changes',
    title: 'Progresso baseado em recebimentos reais',
    description:
      'As barras de progresso de cada campanha refletem as quantidades conferidas pela equipe na conclusão das coletas, sem estimativas infladas.',
  },
  {
    id: 'inventory',
    icon: 'inventory',
    title: 'Inventário com alerta de reposição',
    description:
      'Entradas de doações e saídas para distribuição ficam registradas com histórico e sinalização de itens em nível OK, baixo ou crítico.',
  },
  {
    id: 'roles',
    icon: 'admin_panel_settings',
    title: 'Responsabilidades separadas por perfil',
    description:
      'Visitantes, doadores, voluntários e administradores possuem permissões claras para proteger dados pessoais e a integridade das operações.',
  },
] as const

export const aboutHub = {
  organization: 'Instituto Conecta Sertão',
  initials: 'CS',
  hubName: 'Polo Quixadá / Sertão Central',
  region: 'Quixadá, Ceará',
  summary:
    'A triagem de suprimentos e a coordenação das coletas acontecem a partir do polo central em Quixadá. Após o agendamento pela plataforma, nossa equipe confirma os detalhes da retirada ou entrega com o doador.',
  details: [
    {
      id: 'location',
      icon: 'location_on',
      label: 'Base operacional',
      value: 'Polo Quixadá — Sertão Central, CE',
    },
    {
      id: 'scheduling',
      icon: 'event_available',
      label: 'Agendamento digital',
      value: 'Disponível a qualquer hora nas páginas das campanhas ativas',
    },
    {
      id: 'community',
      icon: 'diversity_1',
      label: 'Rede de apoio',
      value: 'Integração entre doadores, voluntários de coleta e gestão de campanhas',
    },
  ] as readonly AboutHubDetail[],
} as const

export function resolveSecondaryAboutAction(role: UserRole | null | undefined): AboutAction {
  switch (role) {
    case 'DOADOR':
      return { label: 'Meu histórico', to: '/historico', icon: 'history' }
    case 'VOLUNTARIO':
      return { label: 'Ver agendamentos', to: '/agendamentos', icon: 'calendar_month' }
    case 'ADMINISTRADOR':
      return { label: 'Painel de gestão', to: '/admin', icon: 'admin_panel_settings' }
    default:
      return { label: 'Entrar / Cadastrar', to: '/login', icon: 'person' }
  }
}

export function formatAboutCount(value: number | null, loading: boolean): string {
  return loading || value === null ? '—' : String(value)
}

export function campaignCountLabel(value: number | null): string {
  return value === 1 ? 'Campanha ativa' : 'Campanhas ativas'
}

export function categoryCountLabel(value: number | null): string {
  return value === 1 ? 'Categoria atendida' : 'Categorias atendidas'
}

export function useAboutOverview({
  fetchCampaigns = listPublicCampaigns,
  fetchCategories = listPublicCampaignCategories,
}: AboutOverviewDependencies = {}) {
  const activeCampaignsCount = ref<number | null>(null)
  const categoriesCount = ref<number | null>(null)
  const loading = ref(true)
  let requestSequence = 0

  const hasUnavailableMetrics = computed(
    () => !loading.value && (activeCampaignsCount.value === null || categoriesCount.value === null),
  )

  async function load(): Promise<void> {
    const currentRequest = ++requestSequence
    loading.value = true

    const [campaignsResult, categoriesResult] = await Promise.allSettled([
      fetchCampaigns(1, 1),
      fetchCategories(),
    ])

    if (currentRequest !== requestSequence) return

    activeCampaignsCount.value = campaignsResult.status === 'fulfilled' ? campaignsResult.value.total : null
    categoriesCount.value = categoriesResult.status === 'fulfilled' ? categoriesResult.value.length : null
    loading.value = false
  }

  return {
    activeCampaignsCount,
    categoriesCount,
    loading,
    hasUnavailableMetrics,
    load,
  }
}
