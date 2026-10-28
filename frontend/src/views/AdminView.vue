<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import {
  CampaignApiError,
  createAdminCategory,
  createAdminItem,
  createCampaign,
  deleteCampaign,
  getPublicCampaignDetail,
  getAdminCampaign,
  listAdminCategories,
  listAdminItems,
  replaceCampaign,
  updateCampaign,
} from '../services/campaign-api'
import type { AdminCampaign, AdminCampaignItem, Campaign, CampaignCategory, CampaignInput } from '../types/campaign'
import { validateCampaignForm, type CampaignFormValues } from '../utils/campaign-admin-validation'
import { formatCampaignDate } from '../utils/campaign-format'
import { isCampaignUrgent } from '../utils/campaign-deadline'
import { averageCampaignProgress } from './campaign-detail'
import { useAppStore } from '../stores/app'
import { adminCampaignCategories, filterAdminCampaigns, loadAvailableAdminCampaignPage } from './admin-campaigns'

const auth = useAuthStore()
const app = useAppStore()
const router = useRouter()
const campaigns = ref<AdminCampaign[]>([])
const items = ref<AdminCampaignItem[]>([])
const categories = ref<CampaignCategory[]>([])
const page = ref(1)
const limit = ref(20)
const total = ref(0)
const totalPages = computed(() => Math.ceil(total.value / limit.value))
const searchInput = ref<HTMLInputElement | null>(null)
const searchTerm = ref('')
const statusFilter = ref<Campaign['status'] | 'TODAS'>('TODAS')
const progressById = ref<Record<string, number | null>>({})
const activeOnPage = computed(() => campaigns.value.filter((campaign) => campaign.status === 'ATIVA').length)
const draftsOnPage = computed(() => campaigns.value.filter((campaign) => campaign.status === 'RASCUNHO').length)
const closedOnPage = computed(() => campaigns.value.filter((campaign) => campaign.status === 'ENCERRADA').length)
const urgentOnPage = computed(() => campaigns.value.filter((campaign) => campaign.status === 'ATIVA' && isCampaignUrgent(campaign.endsAt)).length)
const visibleCampaigns = computed(() => filterAdminCampaigns(campaigns.value, statusFilter.value, searchTerm.value, items.value))
const loading = ref(true)
const catalogLoading = ref(false)
const catalogLoaded = ref(false)
const catalogOpen = ref(false)
const catalogError = ref('')
const categoryName = ref('')
const categoryError = ref('')
const categorySaving = ref(false)
const itemForm = reactive({ name: '', unit: '', categoryId: '' })
const itemError = ref('')
const itemSaving = ref(false)
const saving = ref(false)
const deleting = ref(false)
const detailLoading = ref(false)
const formOpen = ref(false)
const deleteOpen = ref(false)
const editId = ref<string | null>(null)
const editVersion = ref(0)
const deleteTarget = ref<AdminCampaign | null>(null)
const errorMessage = ref('')
const successMessage = ref('')
const formError = ref('')
const deleteError = ref('')
const conflict = ref(false)
let listRequest = 0
let formRequest = 0

function categoryLabel(campaign: AdminCampaign): string {
  return adminCampaignCategories(campaign, items.value).join(', ')
}

function goalCountLabel(campaign: AdminCampaign): string {
  return `${campaign.goals.length} ${campaign.goals.length === 1 ? 'meta cadastrada' : 'metas cadastradas'}`
}

async function loadProgress(visible: AdminCampaign[], activeRequest: number): Promise<void> {
  const active = visible.filter((campaign) => campaign.status === 'ATIVA')
  for (let offset = 0; offset < active.length; offset += 4) {
    await Promise.all(active.slice(offset, offset + 4).map(async (campaign) => {
      try {
        const detail = await getPublicCampaignDetail(campaign.id)
        if (activeRequest !== listRequest) return
        progressById.value = { ...progressById.value, [campaign.id]: averageCampaignProgress(detail.items) }
      } catch {
        if (activeRequest === listRequest) progressById.value = { ...progressById.value, [campaign.id]: null }
      }
    }))
    if (activeRequest !== listRequest) return
  }
}

const emptyForm = (): CampaignFormValues => ({ title: '', description: '', photoUrl: '', startsAt: '', endsAt: '', goals: [] })
const form = reactive<CampaignFormValues>(emptyForm())
const editingCampaign = computed(() => campaigns.value.find((campaign) => campaign.id === editId.value))
const availableItems = computed(() => items.value.map((item) => ({
  ...item,
  label: `${item.name} · ${item.unit} · ${item.categoryName}`,
})))
const categoryOptions = computed(() => categories.value.map((category) => ({ label: category.name, value: category.id })))

async function handleError(error: unknown, fallback: string) {
  if (error instanceof CampaignApiError && error.status === 401) {
    auth.logout()
    await router.replace({ name: 'login', query: { returnTo: '/admin' } })
    return
  }
  if (error instanceof CampaignApiError && error.status === 403) {
    await router.replace({ name: 'forbidden' })
    return
  }
  errorMessage.value = error instanceof Error ? error.message : fallback
}

async function loadCampaigns(requestedPage = page.value): Promise<boolean> {
  if (!auth.token) {
    errorMessage.value = 'Sessão administrativa inválida. Entre novamente.'
    loading.value = false
    return false
  }
  const requestId = ++listRequest
  loading.value = true
  errorMessage.value = ''
  try {
    const result = await loadAvailableAdminCampaignPage(auth.token, requestedPage, limit.value)
    if (requestId !== listRequest) return false
    campaigns.value = result.campaigns
    progressById.value = {}
    void loadProgress(result.campaigns, requestId)
    page.value = result.page
    total.value = result.total
    return true
  } catch (error) {
    if (requestId === listRequest) await handleError(error, 'Não foi possível carregar as campanhas.')
    return false
  } finally {
    if (requestId === listRequest) loading.value = false
  }
}

async function loadCatalog(force = false): Promise<void> {
  if (!auth.token || catalogLoading.value || (catalogLoaded.value && !force)) return
  catalogLoading.value = true
  catalogLoaded.value = false
  catalogError.value = ''
  try {
    const [loadedCategories, loadedItems] = await Promise.all([
      listAdminCategories(auth.token),
      listAdminItems(auth.token),
    ])
    categories.value = loadedCategories
    items.value = loadedItems
    catalogLoaded.value = true
  } catch (error) {
    if (error instanceof CampaignApiError && [401, 403].includes(error.status)) {
      await handleError(error, 'Não foi possível carregar o catálogo.')
    } else {
      catalogError.value = error instanceof Error ? error.message : 'Não foi possível carregar o catálogo.'
    }
  } finally {
    catalogLoading.value = false
  }
}

async function openCatalog() {
  catalogOpen.value = true
  categoryError.value = ''
  itemError.value = ''
  await loadCatalog(true)
}

async function saveCategory() {
  if (!auth.token || categorySaving.value) return
  categorySaving.value = true
  categoryError.value = ''
  try {
    const category = await createAdminCategory(auth.token, categoryName.value.trim())
    categories.value = [...categories.value, category].sort((left, right) => left.name.localeCompare(right.name, 'pt-BR'))
    itemForm.categoryId = category.id
    categoryName.value = ''
  } catch (error) {
    if (error instanceof CampaignApiError && [401, 403].includes(error.status)) {
      await handleError(error, 'Não foi possível cadastrar a categoria.')
    } else {
      categoryError.value = error instanceof Error ? error.message : 'Não foi possível cadastrar a categoria.'
    }
  } finally {
    categorySaving.value = false
  }
}

async function saveItem() {
  if (!auth.token || itemSaving.value) return
  itemSaving.value = true
  itemError.value = ''
  try {
    const item = await createAdminItem(auth.token, {
      name: itemForm.name.trim(),
      unit: itemForm.unit.trim(),
      categoryId: itemForm.categoryId,
    })
    items.value = [...items.value, item].sort((left, right) => left.name.localeCompare(right.name, 'pt-BR'))
    if (formOpen.value) form.goals.push({ itemId: item.id, targetQuantity: '' })
    Object.assign(itemForm, { name: '', unit: '', categoryId: item.categoryId })
    catalogOpen.value = false
  } catch (error) {
    if (error instanceof CampaignApiError && [401, 403].includes(error.status)) {
      await handleError(error, 'Não foi possível cadastrar o item.')
    } else {
      itemError.value = error instanceof Error ? error.message : 'Não foi possível cadastrar o item.'
    }
  } finally {
    itemSaving.value = false
  }
}

function resetForm() {
  Object.assign(form, emptyForm())
  formError.value = ''
  conflict.value = false
  editId.value = null
  editVersion.value = 0
}

async function openCreate() {
  resetForm()
  formOpen.value = true
  await loadCatalog(true)
}

async function openEdit(campaign: AdminCampaign) {
  resetForm()
  editId.value = campaign.id
  formOpen.value = true
  detailLoading.value = true
  const requestId = ++formRequest
  await loadCatalog(true)
  if (!auth.token) return
  try {
    const current = await getAdminCampaign(auth.token, campaign.id)
    if (requestId !== formRequest || !formOpen.value || editId.value !== campaign.id) return
    editVersion.value = current.version
    Object.assign(form, {
      title: current.title,
      description: current.description,
      photoUrl: current.photoUrl ?? '',
      startsAt: current.startsAt,
      endsAt: current.endsAt ?? '',
      goals: current.goals.map((goal) => ({ itemId: goal.itemId, targetQuantity: goal.targetQuantity })),
    })
  } catch (error) {
    if (requestId === formRequest) await handleError(error, 'Não foi possível carregar os dados da campanha.')
  } finally {
    if (requestId === formRequest) detailLoading.value = false
  }
}

function addGoal() {
  form.goals.push({ itemId: '', targetQuantity: '' })
}

function removeGoal(index: number) {
  form.goals.splice(index, 1)
}

function formInput(): CampaignInput & { photoUrl: string | null; endsAt: string | null; goals: NonNullable<CampaignInput['goals']> } {
  return {
    title: form.title.trim(),
    description: form.description.trim(),
    photoUrl: form.photoUrl.trim() || null,
    startsAt: form.startsAt,
    endsAt: form.endsAt || null,
    goals: form.goals.map((goal) => ({ itemId: goal.itemId, targetQuantity: goal.targetQuantity.trim() })),
  }
}

async function submitForm() {
  formError.value = validateCampaignForm(form) ?? ''
  if (formError.value) return
  if (!auth.token || saving.value || detailLoading.value) return
  saving.value = true
  errorMessage.value = ''
  successMessage.value = ''
  conflict.value = false
  try {
    const input = formInput()
    if (editId.value) {
      const saved = await replaceCampaign(auth.token, editId.value, editVersion.value, input)
      campaigns.value = campaigns.value.map((campaign) => campaign.id === saved.id ? saved : campaign)
      successMessage.value = 'Campanha atualizada.'
    } else {
      await createCampaign(auth.token, input)
      page.value = 1
      successMessage.value = 'Rascunho de campanha criado.'
    }
    const wasEditing = editId.value !== null
    formOpen.value = false
    formRequest += 1
    await loadCampaigns(wasEditing ? page.value : 1)
  } catch (error) {
    if (error instanceof CampaignApiError && error.status === 404) {
      closeForm()
      if (await loadCampaigns()) errorMessage.value = 'Esta campanha não existe mais. A lista foi atualizada.'
    } else if (error instanceof CampaignApiError && [401, 403].includes(error.status)) {
      await handleError(error, 'Não foi possível salvar a campanha.')
    } else if (error instanceof CampaignApiError && error.status === 409) {
      conflict.value = true
      formError.value = error.message
    } else if (error instanceof CampaignApiError && error.status === 400) {
      formError.value = error.message
    } else {
      formError.value = error instanceof Error ? error.message : 'Não foi possível salvar a campanha.'
    }
  } finally {
    saving.value = false
  }
}

async function reloadEditingCampaign() {
  if (!auth.token || !editId.value) return
  const id = editId.value
  const requestId = ++formRequest
  detailLoading.value = true
  try {
    const current = await getAdminCampaign(auth.token, id)
    if (requestId !== formRequest || editId.value !== id) return
    editVersion.value = current.version
    Object.assign(form, {
      title: current.title, description: current.description, photoUrl: current.photoUrl ?? '',
      startsAt: current.startsAt, endsAt: current.endsAt ?? '',
      goals: current.goals.map((goal) => ({ itemId: goal.itemId, targetQuantity: goal.targetQuantity })),
    })
    formError.value = ''
    conflict.value = false
    errorMessage.value = ''
  } catch (error) {
    await handleError(error, 'Não foi possível recarregar a campanha.')
  } finally {
    if (requestId === formRequest) detailLoading.value = false
  }
}

function confirmDelete(campaign: AdminCampaign) {
  deleteTarget.value = campaign
  deleteError.value = ''
  deleteOpen.value = true
}

async function removeCampaign() {
  if (!auth.token || !deleteTarget.value || deleting.value) return
  const target = deleteTarget.value
  deleting.value = true
  errorMessage.value = ''
  successMessage.value = ''
  try {
    await deleteCampaign(auth.token, target.id)
    deleteOpen.value = false
    successMessage.value = 'Campanha excluída.'
    const shouldGoBack = campaigns.value.length === 1 && page.value > 1
    await loadCampaigns(shouldGoBack ? page.value - 1 : page.value)
  } catch (error) {
    if (error instanceof CampaignApiError && error.status === 404) {
      deleteOpen.value = false
      if (await loadCampaigns()) errorMessage.value = 'Esta campanha já foi removida. A lista foi atualizada.'
    } else if (error instanceof CampaignApiError && [401, 403].includes(error.status)) {
      await handleError(error, 'Não foi possível excluir a campanha.')
    } else {
      deleteError.value = error instanceof Error ? error.message : 'Não foi possível excluir a campanha.'
    }
  } finally {
    deleting.value = false
  }
}

async function changeStatus(campaign: AdminCampaign) {
  if (!auth.token) return
  const status = campaign.status === 'RASCUNHO' ? 'ATIVA' : 'ENCERRADA'
  errorMessage.value = ''
  successMessage.value = ''
  try {
    await updateCampaign(auth.token, campaign.id, campaign.version, { status })
    successMessage.value = status === 'ATIVA' ? 'Campanha publicada.' : 'Campanha encerrada.'
    await loadCampaigns()
  } catch (error) {
    await handleError(error, 'Não foi possível atualizar a campanha.')
  }
}

function statusLabel(status: Campaign['status']): string {
  return ({ RASCUNHO: 'Rascunho', ATIVA: 'Ativa', ENCERRADA: 'Encerrada' })[status]
}

function changePageSize(): void {
  page.value = 1
  void loadCampaigns(1)
}

function closeForm() {
  formRequest += 1
  formOpen.value = false
  resetForm()
}

watch(() => app.createCampaignRequest, () => { void openCreate() })
watch(() => app.focusAdminSearchRequest, () => searchInput.value?.focus())

onMounted(() => {
  void loadCampaigns()
  void loadCatalog()
})
</script>

<template>
  <q-page class="campaign-page admin-page">
    <header class="admin-page-heading">
      <div class="admin-heading-copy">
        <div class="campaign-eyebrow"><q-icon name="campaign" aria-hidden="true" /> Módulo Administrativo</div>
        <h1 class="admin-heading">Gestão de Campanhas</h1>
        <p>Acompanhe, crie e gerencie todas as campanhas de arrecadação do Conecta Sertão.</p>
      </div>
      <div class="admin-heading-actions">
        <q-btn unelevated icon="refresh" label="Atualizar" no-caps class="admin-secondary-action" :loading="loading" @click="loadCampaigns()" />
        <q-btn unelevated color="secondary" icon="add_circle" label="Nova Campanha" no-caps @click="openCreate" />
      </div>
    </header>

    <q-banner v-if="errorMessage" rounded class="bg-red-1 text-negative q-mb-md" role="alert" aria-live="assertive">{{ errorMessage }}</q-banner>
    <q-banner v-if="successMessage" rounded class="bg-green-1 text-positive q-mb-md" role="status" aria-live="polite">{{ successMessage }}</q-banner>

    <section class="admin-kpis" aria-label="Resumo das campanhas" aria-live="polite">
      <div class="admin-kpi campaign-surface"><div><span>Total de Campanhas</span><strong>{{ loading ? '—' : total }}</strong></div><div class="kpi-icon"><q-icon name="flag" size="1.5rem" aria-hidden="true" /></div><small>Em todas as páginas</small></div>
      <div class="admin-kpi campaign-surface"><div><span>Ativas</span><strong>{{ loading ? '—' : activeOnPage }}</strong></div><div class="kpi-icon"><q-icon name="volunteer_activism" size="1.5rem" aria-hidden="true" /></div><small>Nesta página</small></div>
      <div class="admin-kpi campaign-surface"><div><span>Em planejamento</span><strong>{{ loading ? '—' : draftsOnPage }}</strong></div><div class="kpi-icon"><q-icon name="edit_note" size="1.5rem" aria-hidden="true" /></div><small>Rascunhos nesta página</small></div>
      <div class="admin-kpi campaign-surface"><div><span>Prazos próximos</span><strong>{{ loading ? '—' : urgentOnPage }}</strong></div><div class="kpi-icon kpi-icon-alert"><q-icon name="notification_important" size="1.5rem" aria-hidden="true" /></div><small>Até 5 dias, nesta página</small></div>
    </section>

    <section class="admin-list-section" aria-label="Campanhas cadastradas">
      <div class="admin-controls campaign-surface">
        <label class="admin-search"><q-icon name="search" size="1.25rem" aria-hidden="true" /><input ref="searchInput" v-model="searchTerm" type="search" aria-label="Buscar campanhas nesta página" placeholder="Buscar nesta página por título ou item..." /></label>
        <div class="admin-filters" role="group" aria-label="Filtrar campanhas da página atual por status">
          <button type="button" :class="{ active: statusFilter === 'TODAS' }" :aria-pressed="statusFilter === 'TODAS'" @click="statusFilter = 'TODAS'">Todas ({{ campaigns.length }})</button>
          <button type="button" :class="{ active: statusFilter === 'ATIVA' }" :aria-pressed="statusFilter === 'ATIVA'" @click="statusFilter = 'ATIVA'">Ativas ({{ activeOnPage }})</button>
          <button type="button" :class="{ active: statusFilter === 'RASCUNHO' }" :aria-pressed="statusFilter === 'RASCUNHO'" @click="statusFilter = 'RASCUNHO'">Planejamento ({{ draftsOnPage }})</button>
          <button type="button" :class="{ active: statusFilter === 'ENCERRADA' }" :aria-pressed="statusFilter === 'ENCERRADA'" @click="statusFilter = 'ENCERRADA'">Encerradas ({{ closedOnPage }})</button>
        </div>
      </div>

      <div class="admin-table-shell campaign-surface">
        <div v-if="loading" class="admin-table-state" role="status"><q-spinner color="primary" size="2.5rem" aria-label="Carregando campanhas" /></div>
        <div v-else-if="campaigns.length === 0" class="admin-table-state" role="status">Ainda não há campanhas cadastradas.</div>
        <div v-else-if="visibleCampaigns.length === 0" class="admin-table-state" role="status">Nenhuma campanha corresponde aos filtros nesta página.</div>
        <div v-else class="admin-table-scroll">
          <table class="admin-table">
            <caption class="sr-only">Campanhas da página {{ page }}</caption>
            <thead>
              <tr>
                <th scope="col">Campanha & Metas</th>
                <th scope="col">Período de Execução</th>
                <th scope="col">Meta & Progresso</th>
                <th scope="col">Status</th>
                <th scope="col">Ações</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="campaign in visibleCampaigns" :key="campaign.id">
                <td>
                  <div class="table-campaign">
                    <div class="table-campaign-icon"><q-icon name="volunteer_activism" size="1.5rem" aria-hidden="true" /></div>
                    <div><strong>{{ campaign.title }}</strong><small>{{ categoryLabel(campaign) || goalCountLabel(campaign) }}</small></div>
                  </div>
                </td>
                <td>
                  <div class="table-period">
                    <span>{{ formatCampaignDate(campaign.startsAt) }}<span v-if="campaign.endsAt"> – {{ formatCampaignDate(campaign.endsAt) }}</span></span>
                    <small v-if="campaign.status === 'ATIVA' && isCampaignUrgent(campaign.endsAt)" class="period-urgent"><q-icon name="schedule" aria-hidden="true" /> Prazo próximo</small>
                    <small v-else-if="!campaign.endsAt">Sem data de encerramento</small>
                  </div>
                </td>
                <td>
                  <div class="table-progress">
                    <template v-if="campaign.status === 'ATIVA' && progressById[campaign.id] !== undefined && progressById[campaign.id] !== null">
                      <strong>{{ progressById[campaign.id] }}% em média</strong>
                      <div class="table-progress-track" role="progressbar" :aria-label="`Progresso médio das metas de ${campaign.title}`" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="progressById[campaign.id] ?? 0">
                        <div :style="{ width: `${progressById[campaign.id]}%` }" />
                      </div>
                    </template>
                    <span v-else>{{ goalCountLabel(campaign) }}</span>
                  </div>
                </td>
                <td><span class="table-status" :class="`table-status-${campaign.status.toLowerCase()}`"><span />{{ statusLabel(campaign.status) }}</span></td>
                <td>
                  <div class="table-actions">
                    <q-btn flat round icon="edit" :aria-label="`Editar ${campaign.title}`" :disable="campaign.status === 'ENCERRADA'" @click="openEdit(campaign)" />
                    <q-btn flat round icon="delete" color="negative" :aria-label="`Excluir ${campaign.title}`" @click="confirmDelete(campaign)" />
                    <q-btn v-if="campaign.status !== 'ENCERRADA'" flat round icon="more_vert" :aria-label="`Mais ações para ${campaign.title}`">
                      <q-menu><q-list style="min-width: 150px"><q-item clickable v-close-popup @click="changeStatus(campaign)"><q-item-section>{{ campaign.status === 'ATIVA' ? 'Encerrar campanha' : 'Publicar campanha' }}</q-item-section></q-item></q-list></q-menu>
                    </q-btn>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div v-if="!loading && total > 0" class="admin-table-footer">
          <div><span v-if="statusFilter !== 'TODAS' || searchTerm">{{ visibleCampaigns.length }} {{ visibleCampaigns.length === 1 ? 'resultado' : 'resultados' }} nesta página · </span>Exibindo {{ (page - 1) * limit + 1 }} a {{ Math.min(page * limit, total) }} de {{ total }} campanhas</div>
          <div class="admin-table-footer-actions"><label>Mostrar: <select v-model.number="limit" aria-label="Campanhas por página" @change="changePageSize"><option :value="10">10 por página</option><option :value="20">20 por página</option><option :value="50">50 por página</option></select></label><q-pagination v-if="totalPages > 1" v-model="page" :max="totalPages" :max-pages="5" boundary-numbers direction-links @update:model-value="loadCampaigns" /></div>
        </div>
      </div>
      <div class="admin-catalog-action"><q-btn flat color="primary" icon="inventory_2" label="Gerenciar catálogo de itens" no-caps @click="openCatalog" /></div>
    </section>

    <q-dialog v-model="formOpen" persistent @hide="formRequest += 1">
      <q-card class="campaign-form-dialog">
        <q-card-section class="form-header">
          <div class="campaign-eyebrow">Gestão de campanhas / {{ editId ? 'Edição' : 'Nova campanha' }}</div>
          <div class="text-h5 text-weight-bold q-mt-sm">{{ editId ? 'Editar campanha' : 'Criar campanha' }}</div>
          <div class="text-body2 text-grey-7 q-mt-xs">{{ editId ? editingCampaign?.title || 'Carregando campanha…' : 'Preencha os dados e organize as metas por item.' }}</div>
          <q-btn flat round icon="close" aria-label="Fechar formulário" class="form-close" :disable="saving" @click="closeForm" />
        </q-card-section>
        <q-separator />
        <q-card-section v-if="detailLoading || catalogLoading" class="row justify-center q-pa-xl"><q-spinner color="primary" size="2rem" aria-label="Carregando dados da campanha" /></q-card-section>
        <q-card-section v-else class="campaign-form-body">
          <q-banner v-if="catalogError" rounded class="bg-red-1 text-negative q-mb-md" role="alert">
            {{ catalogError }}
            <q-btn flat dense label="Tentar carregar catálogo" @click="loadCatalog(true)" />
          </q-banner>
          <q-banner v-if="conflict" rounded class="bg-orange-1 text-orange-10 q-mb-md" role="alert">
            A campanha mudou desde a leitura. Seus campos foram preservados.
            <q-btn flat dense label="Recarregar dados atuais" class="q-ml-sm" @click="reloadEditingCampaign" />
          </q-banner>
          <q-banner v-if="formError" rounded class="bg-red-1 text-negative q-mb-md" role="alert" aria-live="assertive">{{ formError }}</q-banner>
          <q-form class="campaign-editor" @submit.prevent="submitForm">
            <div class="campaign-editor-main">
              <section class="editor-section campaign-surface" aria-labelledby="basic-info-title">
                <h3 id="basic-info-title" class="editor-section-title"><q-icon name="edit_note" aria-hidden="true" /> Informações básicas</h3>
                <div class="row q-col-gutter-md">
                  <q-input v-model="form.title" class="col-12" outlined label="Título *" maxlength="255" required :disable="saving" />
                  <q-input v-model="form.description" class="col-12" outlined label="Descrição *" type="textarea" autogrow maxlength="10000" required :disable="saving" />
                  <q-input v-model="form.startsAt" class="col-12 col-sm-6" outlined label="Data de início *" type="date" required :disable="saving" />
                  <q-input v-model="form.endsAt" class="col-12 col-sm-6" outlined label="Data de encerramento (opcional)" type="date" :disable="saving" />
                </div>
              </section>
              <section class="editor-section campaign-surface" aria-labelledby="goals-title">
                <div class="row items-center justify-between q-col-gutter-sm q-mb-md">
                  <h3 id="goals-title" class="editor-section-title col-12 col-sm"><q-icon name="inventory_2" aria-hidden="true" /> Metas por item</h3>
                  <div class="col-12 col-sm-auto row q-gutter-sm">
                    <q-btn flat color="primary" icon="inventory_2" label="Cadastrar item" :disable="saving" @click="openCatalog" />
                    <q-btn outline color="primary" icon="add" label="Adicionar meta" :disable="saving || availableItems.length === 0" @click="addGoal" />
                  </div>
                </div>
                <div v-if="form.goals.length === 0" class="text-body2 text-grey-7">Nenhum item selecionado. Campanhas ativas precisam de ao menos uma meta.</div>
                <div v-for="(goal, index) in form.goals" :key="index" class="goal-row row q-col-gutter-sm items-start">
                  <q-select v-model="goal.itemId" class="col-12 col-sm-7" outlined :options="availableItems.filter(item => item.id === goal.itemId || !form.goals.some((other, otherIndex) => otherIndex !== index && other.itemId === item.id))" option-value="id" option-label="label" emit-value map-options label="Item e unidade *" :disable="saving" />
                  <q-input v-model="goal.targetQuantity" class="col-9 col-sm-4" outlined label="Quantidade meta *" inputmode="decimal" :disable="saving" />
                  <q-btn class="col-3 col-sm-1" flat round color="negative" icon="delete" :aria-label="`Remover meta ${index + 1}`" :disable="saving" @click="removeGoal(index)" />
                </div>
              </section>
            </div>
            <aside class="campaign-editor-side">
              <section class="editor-section campaign-surface" aria-labelledby="cover-title">
                <h3 id="cover-title" class="editor-section-title"><q-icon name="image" aria-hidden="true" /> Imagem de capa</h3>
                <q-input v-model="form.photoUrl" outlined label="URL da imagem (opcional)" type="url" :disable="saving" />
                <div v-if="form.photoUrl" class="cover-preview"><q-img :src="form.photoUrl" alt="Prévia da capa da campanha" fit="cover" /></div>
                <p class="text-caption text-grey-7 q-mb-none q-mt-sm">Use o endereço público de uma imagem para a capa.</p>
              </section>
              <section class="editor-section campaign-surface" aria-labelledby="summary-title">
                <h3 id="summary-title" class="editor-section-title"><q-icon name="summarize" aria-hidden="true" /> Resumo</h3>
                <p class="summary-title">{{ form.title.trim() || 'Campanha sem título' }}</p>
                <p class="text-body2 text-grey-7 q-mb-sm">{{ form.goals.length }} {{ form.goals.length === 1 ? 'meta selecionada' : 'metas selecionadas' }}</p>
                <p class="text-body2 text-grey-7 q-mb-none">{{ form.startsAt ? `Início: ${formatCampaignDate(form.startsAt)}` : 'Data de início pendente' }}</p>
              </section>
            </aside>
            <div class="form-actions">
              <q-btn flat label="Cancelar" :disable="saving" @click="closeForm" />
              <q-btn color="primary" :label="editId ? 'Salvar alterações' : 'Salvar rascunho'" type="submit" :loading="saving" :disable="saving" />
            </div>
          </q-form>
        </q-card-section>
      </q-card>
    </q-dialog>

    <q-dialog v-model="catalogOpen" persistent>
      <q-card class="campaign-form-dialog">
        <q-card-section>
          <div class="text-h6">Catálogo de itens</div>
          <p class="q-mb-none q-mt-sm">Cadastre categorias e itens para usar nas metas das campanhas.</p>
        </q-card-section>
        <q-separator />
        <q-card-section v-if="catalogLoading" class="row justify-center q-pa-xl">
          <q-spinner color="primary" size="2rem" aria-label="Carregando catálogo" />
        </q-card-section>
        <q-card-section v-else class="campaign-form-body">
          <q-banner v-if="catalogError" rounded class="bg-red-1 text-negative q-mb-md" role="alert">
            {{ catalogError }}
            <q-btn flat dense label="Tentar novamente" @click="loadCatalog(true)" />
          </q-banner>
          <template v-if="catalogLoaded">
            <div class="text-subtitle1 q-mb-sm">Nova categoria</div>
            <q-banner v-if="categoryError" rounded class="bg-red-1 text-negative q-mb-md" role="alert">{{ categoryError }}</q-banner>
            <q-form class="row q-col-gutter-sm items-end q-mb-lg" @submit.prevent="saveCategory">
              <q-input v-model="categoryName" class="col-12 col-sm" label="Nome da categoria *" maxlength="100" required :disable="categorySaving" />
              <div class="col-12 col-sm-auto"><q-btn color="primary" label="Cadastrar categoria" type="submit" :loading="categorySaving" :disable="categorySaving" /></div>
            </q-form>
            <q-separator class="q-mb-lg" />
            <div class="text-subtitle1 q-mb-sm">Novo item</div>
            <q-banner v-if="itemError" rounded class="bg-red-1 text-negative q-mb-md" role="alert">{{ itemError }}</q-banner>
            <q-form class="row q-col-gutter-md" @submit.prevent="saveItem">
              <q-input v-model="itemForm.name" class="col-12" label="Nome do item *" maxlength="150" required :disable="itemSaving" />
              <q-input v-model="itemForm.unit" class="col-12 col-sm-6" label="Unidade de medida *" maxlength="40" hint="Ex.: kg, litro ou unidade" required :disable="itemSaving" />
              <q-select v-model="itemForm.categoryId" class="col-12 col-sm-6" :options="categoryOptions" emit-value map-options label="Categoria *" :disable="itemSaving || categories.length === 0" />
              <div v-if="categories.length === 0" class="col-12 text-body2 text-grey-7">Cadastre uma categoria antes de adicionar itens.</div>
              <div class="col-12 text-caption text-grey-7">{{ items.length }} item(ns) ativo(s) disponível(is) para metas.</div>
              <div class="col-12 row justify-end"><q-btn color="primary" label="Cadastrar item" type="submit" :loading="itemSaving" :disable="itemSaving || !itemForm.categoryId" /></div>
            </q-form>
          </template>
        </q-card-section>
        <q-card-actions align="right"><q-btn flat label="Fechar" :disable="categorySaving || itemSaving" v-close-popup /></q-card-actions>
      </q-card>
    </q-dialog>

    <q-dialog v-model="deleteOpen" persistent>
      <q-card class="admin-delete-dialog">
        <q-card-section>
          <div class="delete-warning-icon"><q-icon name="warning" size="1.75rem" aria-hidden="true" /></div>
          <div class="text-h6">Excluir Campanha</div>
          <p class="q-mb-none q-mt-sm">A exclusão de <strong>{{ deleteTarget?.title }}</strong> é permanente quando permitida. Campanhas com doações ou agendamentos vinculados não podem ser excluídas.</p>
        </q-card-section>
        <q-card-section v-if="deleteError" class="q-pt-none">
          <q-banner rounded class="bg-red-1 text-negative" role="alert" aria-live="assertive">{{ deleteError }}</q-banner>
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat label="Cancelar" :disable="deleting" v-close-popup />
          <q-btn color="negative" label="Sim, Excluir" :loading="deleting" :disable="deleting" @click="removeCampaign" />
        </q-card-actions>
      </q-card>
    </q-dialog>
  </q-page>
</template>

<style scoped>
.admin-page-heading { display: flex; align-items: end; justify-content: space-between; gap: 24px; margin-bottom: 24px; }
.admin-heading-copy { max-width: 660px; }
.admin-heading { margin: 8px 0; font-size: clamp(28px, 3vw, 40px); font-weight: 700; line-height: 1.2; letter-spacing: -.02em; }
.admin-heading-copy p { margin: 0; color: var(--campaign-muted); font-size: 16px; line-height: 24px; }
.admin-heading-actions { display: flex; flex: none; gap: 12px; }
.admin-heading-actions .q-btn { min-height: 48px; padding: 0 20px; border-radius: 12px; }
.admin-secondary-action { background: #fff; color: var(--campaign-text); box-shadow: 0 2px 8px rgb(0 0 0 / 5%); }
.admin-kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; margin-bottom: 40px; }
.admin-kpi { position: relative; display: flex; min-height: 180px; flex-direction: column; justify-content: space-between; padding: 24px; border: 0; border-radius: 16px; box-shadow: 0 2px 8px rgb(0 0 0 / 5%); }
.admin-kpi > div:first-child { display: flex; flex-direction: column; gap: 8px; max-width: calc(100% - 48px); }
.admin-kpi span { color: var(--campaign-muted); font-size: 12px; font-weight: 600; letter-spacing: .05em; line-height: 16px; text-transform: uppercase; }
.admin-kpi strong { color: var(--campaign-text); font-size: 32px; font-weight: 700; line-height: 40px; }
.admin-kpi small { color: var(--campaign-muted); font-size: 12px; }
.kpi-icon { position: absolute; top: 24px; right: 24px; display: grid; width: 44px; height: 44px; place-items: center; border-radius: 12px; background: #dee9fc; color: var(--q-primary); }
.kpi-icon-alert { background: #ffdad6; color: #ba1a1a; }
.admin-controls { display: flex; align-items: center; justify-content: space-between; gap: 24px; margin-bottom: 8px; padding: 8px; border: 0; border-radius: 16px; box-shadow: 0 2px 8px rgb(0 0 0 / 5%); }
.admin-search { display: flex; width: min(100%, 380px); min-height: 44px; flex: 1 0 250px; align-items: center; gap: 12px; padding: 0 12px; border-radius: 8px; background: var(--campaign-surface); color: var(--campaign-muted); }
.admin-search input { width: 100%; min-width: 0; border: 0; outline: 0; background: transparent; color: var(--campaign-text); font: inherit; font-size: 14px; }
.admin-search:focus-within { outline: 2px solid var(--q-primary); }
.admin-filters { display: flex; min-width: 0; gap: 4px; overflow-x: auto; scrollbar-width: none; }
.admin-filters::-webkit-scrollbar { display: none; }
.admin-filters button { min-height: 40px; flex: none; padding: 0 10px; border: 0; border-radius: 8px; background: var(--campaign-surface); color: var(--campaign-muted); font: inherit; font-size: 14px; white-space: nowrap; cursor: pointer; }
.admin-filters button.active { background: var(--q-primary); color: #fff; }
.admin-table-shell { overflow: hidden; border: 0; border-radius: 16px; box-shadow: 0 2px 8px rgb(0 0 0 / 5%); }
.admin-table-state { display: grid; min-height: 180px; place-items: center; padding: 24px; color: var(--campaign-muted); }
.admin-table-scroll { overflow-x: auto; }
.admin-table { width: 100%; min-width: 900px; border-collapse: collapse; text-align: left; }
.admin-table th { padding: 16px; background: var(--campaign-surface-low); color: var(--campaign-muted); font-size: 12px; font-weight: 600; letter-spacing: .05em; text-transform: uppercase; white-space: nowrap; }
.admin-table td { padding: 24px 16px; border-bottom: 1px solid #eff4ff; vertical-align: middle; }
.admin-table tbody tr:hover { background: var(--campaign-surface); }
.admin-table th:first-child, .admin-table td:first-child { min-width: 280px; padding-left: 24px; }
.admin-table th:nth-child(2), .admin-table td:nth-child(2) { min-width: 190px; }
.admin-table th:nth-child(3), .admin-table td:nth-child(3) { min-width: 190px; }
.table-campaign { display: flex; align-items: center; gap: 12px; }
.table-campaign-icon { display: grid; width: 48px; height: 48px; flex: none; place-items: center; border-radius: 12px; background: #dee9fc; color: var(--q-primary); }
.table-campaign strong { display: block; font-size: 16px; font-weight: 600; line-height: 24px; }
.table-campaign small { display: block; margin-top: 4px; color: var(--campaign-muted); font-size: 12px; }
.table-period span { display: block; font-size: 14px; white-space: nowrap; }
.table-period span span { display: inline; }
.table-period small { display: flex; align-items: center; gap: 4px; margin-top: 4px; color: var(--campaign-muted); font-size: 12px; }
.table-period .period-urgent { color: #ba1a1a; }
.table-progress { display: flex; min-width: 160px; flex-direction: column; gap: 8px; color: var(--campaign-muted); font-size: 12px; }
.table-progress strong { color: var(--q-primary); font-size: 12px; }
.table-progress-track { height: 8px; overflow: hidden; border-radius: 999px; background: #dee9fc; }
.table-progress-track > div { height: 100%; border-radius: inherit; background: var(--q-primary); }
.table-status { display: inline-flex; align-items: center; gap: 8px; padding: 6px 12px; border-radius: 999px; font-size: 12px; font-weight: 600; white-space: nowrap; }
.table-status > span { width: 8px; height: 8px; border-radius: 50%; background: currentColor; }
.table-status-ativa { background: #dee9fc; color: var(--q-primary); }
.table-status-rascunho { background: #fff0dc; color: #783200; }
.table-status-encerrada { background: #e9edf3; color: var(--campaign-muted); }
.table-actions { display: flex; justify-content: flex-end; gap: 4px; }
.table-actions .q-btn { width: 40px; min-height: 40px; border-radius: 8px; }
.admin-table-footer { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 12px 16px; background: var(--campaign-surface-low); color: var(--campaign-muted); font-size: 14px; }
.admin-table-footer-actions { display: flex; align-items: center; gap: 16px; }
.admin-table-footer-actions label { display: flex; align-items: center; gap: 6px; white-space: nowrap; }
.admin-table-footer-actions select { min-height: 36px; padding: 0 8px; border: 0; border-radius: 8px; background: #fff; color: var(--campaign-text); font: inherit; font-size: 12px; }
.admin-catalog-action { margin-top: 12px; }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; }
.admin-delete-dialog { width: min(30rem, 95vw); padding: 16px; border-radius: 16px; }
.delete-warning-icon { display: grid; width: 48px; height: 48px; place-items: center; margin-bottom: 16px; border-radius: 12px; background: #ffdad6; color: #ba1a1a; }
.campaign-form-dialog { width: min(80rem, 96vw); max-width: 80rem; max-height: 94vh; border-radius: 20px; }
.campaign-form-dialog .q-btn { min-height: 48px; border-radius: 8px; }
.form-header { position: relative; padding: 28px 32px; }
.form-close { position: absolute; top: 20px; right: 20px; }
.campaign-form-body { max-height: calc(94vh - 120px); overflow-y: auto; padding: 24px 32px 0; background: var(--campaign-surface); }
.campaign-editor { display: grid; grid-template-columns: minmax(0, 2fr) minmax(250px, 1fr); gap: 20px; }
.campaign-editor-main, .campaign-editor-side { display: flex; min-width: 0; flex-direction: column; gap: 20px; }
.editor-section { padding: 24px; }
.editor-section-title { display: flex; align-items: center; gap: 8px; margin: 0 0 24px; color: var(--campaign-text); font-size: 1.15rem; font-weight: 600; }
.editor-section-title .q-icon { color: var(--q-primary); }
.goal-row + .goal-row { margin-top: 16px; }
.cover-preview { height: 160px; overflow: hidden; margin-top: 16px; border-radius: 8px; background: var(--campaign-surface-low); }
.cover-preview .q-img { height: 100%; }
.summary-title { margin: 0 0 8px; font-weight: 600; overflow-wrap: anywhere; }
.form-actions { position: sticky; bottom: 0; z-index: 1; display: flex; grid-column: 1 / -1; justify-content: flex-end; gap: 8px; margin: 4px -32px 0; padding: 16px 32px; border-top: 1px solid var(--campaign-border); background: #fff; }
@media (max-width: 1150px) { .admin-page-heading { flex-wrap: wrap; } .admin-controls { flex-wrap: wrap; } .admin-search { max-width: none; flex-basis: 100%; } .admin-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 850px) { .campaign-editor { grid-template-columns: 1fr; } }
@media (max-width: 599px) {
  .admin-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .admin-kpi { min-height: 145px; padding: 16px; }
  .kpi-icon { top: 16px; right: 16px; width: 36px; height: 36px; }
  .admin-heading-actions { flex-wrap: wrap; }
  .admin-table-footer, .admin-table-footer-actions { align-items: stretch; flex-direction: column; }
  .form-header { padding: 24px 20px; }
  .campaign-form-body { padding: 20px 16px 0; }
  .editor-section { padding: 20px; }
  .form-actions { margin: 4px -16px 0; padding: 12px 16px; }
}
</style>
