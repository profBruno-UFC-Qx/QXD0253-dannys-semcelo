<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import {
  CampaignApiError,
  createAdminCategory,
  createAdminItem,
  createCampaign,
  createLinkedCampaignItem,
  deleteCampaign,
  getAdminCampaign,
  listAdminCategories,
  listAdminItems,
  replaceCampaign,
  updateCampaign,
} from '../services/campaign-api'
import type { AdminCampaign, AdminCampaignItem, Campaign, CampaignCategory, CampaignInput } from '../types/campaign'
import { applyTextFormat, normalizeGoalQuantity, validateCampaignForm, type CampaignFormValues } from '../utils/campaign-admin-validation'
import { formatCampaignDate } from '../utils/campaign-format'
import { isCampaignUrgent } from '../utils/campaign-deadline'
import { useAppStore } from '../stores/app'
import { addCampaignGoalOnce, adminCampaignCategories, filterAdminCampaigns, loadAvailableAdminCampaignPage } from './admin-campaigns'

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
const itemForm = reactive({ name: '', unit: '', categoryId: '', minimumQuantity: '', targetQuantity: '' })
const descriptionInput = ref<HTMLTextAreaElement | null>(null)
const itemError = ref('')
const itemSaving = ref(false)
const saving = ref(false)
const deleting = ref(false)
const detailLoading = ref(false)
const statusBusyId = ref<string | null>(null)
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
let searchDebounce: ReturnType<typeof setTimeout> | undefined

function categoryLabel(campaign: AdminCampaign): string {
  return adminCampaignCategories(campaign, items.value).join(', ')
}

function goalCountLabel(campaign: AdminCampaign): string {
  return `${campaign.goals.length} ${campaign.goals.length === 1 ? 'meta cadastrada' : 'metas cadastradas'}`
}

const emptyForm = (): CampaignFormValues => ({ title: '', description: '', photoUrl: '', startsAt: '', endsAt: '', goals: [] })
const form = reactive<CampaignFormValues>(emptyForm())
const editingCampaign = computed(() => campaigns.value.find((campaign) => campaign.id === editId.value))
const saveLabel = computed(() => editingCampaign.value?.status === 'ATIVA' ? 'Salvar Alterações' : 'Salvar Rascunho')
const availableItems = computed(() => items.value.map((item) => ({
  ...item,
  label: `${item.name} · ${item.unit} · ${item.categoryName}`,
})))
const categoryOptions = computed(() => categories.value.map((category) => ({ label: category.name, value: category.id })))
const selectedItemForGoal = (itemId: string) => items.value.find((item) => item.id === itemId)

function formatDescription(format: 'bold' | 'italic' | 'list') {
  const input = descriptionInput.value
  if (!input) return
  const result = applyTextFormat(form.description, input.selectionStart, input.selectionEnd, format)
  form.description = result.text
  void nextTick(() => { input.focus(); input.setSelectionRange(result.cursor, result.cursor) })
}
const selectedGoalItems = computed(() => form.goals.map((goal) => items.value.find((item) => item.id === goal.itemId)).filter((item): item is AdminCampaignItem => Boolean(item)))
const primaryCategory = computed(() => selectedGoalItems.value[0]?.categoryName ?? 'Definida pelos itens das metas')
const validGoalCount = computed(() => form.goals.filter((goal) => goal.itemId && Number(normalizeGoalQuantity(goal.targetQuantity)) > 0).length)
const readinessChecks = computed(() => [Boolean(form.title.trim() && form.description.trim()), Boolean(form.startsAt && (!form.endsAt || form.endsAt >= form.startsAt)), validGoalCount.value > 0, Boolean(form.photoUrl.trim())])
const readiness = computed(() => Math.round(readinessChecks.value.filter(Boolean).length / readinessChecks.value.length * 100))
const goalTotals = computed(() => {
  const byUnit = new Map<string, number>()
  for (const goal of form.goals) {
    const unit = items.value.find((item) => item.id === goal.itemId)?.unit || goal.unit
    const quantity = Number(normalizeGoalQuantity(goal.targetQuantity))
    if (unit && quantity > 0) byUnit.set(unit, (byUnit.get(unit) ?? 0) + quantity)
  }
  return [...byUnit].map(([unit, amount]) => `${amount.toLocaleString('pt-BR')} ${unit}`).join(' · ')
})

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
    const activeFilters = {
      ...(statusFilter.value !== 'TODAS' ? { status: statusFilter.value } : {}),
      ...(searchTerm.value.trim() ? { search: searchTerm.value.trim() } : {}),
    }
    const result = await loadAvailableAdminCampaignPage(
      auth.token,
      requestedPage,
      limit.value,
      undefined,
      Object.keys(activeFilters).length > 0 ? activeFilters : undefined,
    )
    if (requestId !== listRequest) return false
    campaigns.value = result.campaigns
    progressById.value = result.progressById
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
    const targetQuantity = normalizeGoalQuantity(itemForm.targetQuantity)
    if (targetQuantity && (!/^(?:0|[1-9]\d{0,8})(?:\.\d{1,3})?$/.test(targetQuantity) || Number(targetQuantity) <= 0)) {
      itemError.value = 'Informe uma meta positiva com até três casas decimais.'
      return
    }
    let item: AdminCampaignItem
    if (formOpen.value && editId.value && targetQuantity) {
      const linked = await createLinkedCampaignItem(auth.token, editVersion.value, {
        campaignId: editId.value,
        categoryId: itemForm.categoryId,
        name: itemForm.name.trim(),
        unit: itemForm.unit.trim(),
        targetQuantity,
      })
      editVersion.value = linked.campaignVersion
      const categoryName = categories.value.find((c) => c.id === linked.item.categoryId)?.name ?? ''
      item = {
        id: linked.item.id,
        name: linked.item.name,
        unit: linked.item.unit,
        categoryId: linked.item.categoryId,
        categoryName,
      }
      campaigns.value = campaigns.value.map((campaign) => campaign.id === editId.value
        ? {
          ...campaign,
          version: linked.campaignVersion,
          goals: [...campaign.goals, { itemId: item.id, itemName: item.name, unit: item.unit, targetQuantity: linked.item.targetQuantity }],
        }
        : campaign)
    } else {
      item = await createAdminItem(auth.token, {
        name: itemForm.name.trim(),
        unit: itemForm.unit.trim(),
        categoryId: itemForm.categoryId,
        minimumQuantity: normalizeGoalQuantity(itemForm.minimumQuantity),
      })
    }
    items.value = [...items.value, item].sort((left, right) => left.name.localeCompare(right.name, 'pt-BR'))
    if (formOpen.value) {
      const selectedTarget = targetQuantity || form.goals.find((goal) => !goal.itemId)?.targetQuantity || ''
      form.goals = addCampaignGoalOnce(form.goals, item, selectedTarget)
    }
    Object.assign(itemForm, { name: '', unit: '', categoryId: item.categoryId, minimumQuantity: '', targetQuantity: '' })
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
  try {
    await loadCatalog(true)
    if (!auth.token) return
    const current = await getAdminCampaign(auth.token, campaign.id)
    if (requestId !== formRequest || !formOpen.value || editId.value !== campaign.id) return
    editVersion.value = current.version
    Object.assign(form, {
      title: current.title,
      description: current.description,
      photoUrl: current.photoUrl ?? '',
      startsAt: current.startsAt,
      endsAt: current.endsAt ?? '',
      goals: current.goals.map((goal) => ({ itemId: goal.itemId, targetQuantity: goal.targetQuantity, itemName: goal.itemName, unit: goal.unit })),
    })
  } catch (error) {
    if (requestId === formRequest) formError.value = error instanceof Error ? error.message : 'Não foi possível carregar os dados da campanha.'
  } finally {
    if (requestId === formRequest) detailLoading.value = false
  }
}

function addGoal() {
  if (availableItems.value.length === 0) { void openCatalog(); return }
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
    goals: form.goals.map((goal) => ({ itemId: goal.itemId, targetQuantity: normalizeGoalQuantity(goal.targetQuantity) })),
  }
}

async function submitForm(publish = false) {
  formError.value = validateCampaignForm(form) ?? ''
  if (formError.value) return
  if (publish && form.goals.length === 0) {
    formError.value = 'Adicione pelo menos uma meta antes de publicar a campanha.'
    return
  }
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
      editVersion.value = saved.version
      if (publish && saved.status === 'RASCUNHO') await updateCampaign(auth.token, saved.id, saved.version, { status: 'ATIVA' })
      successMessage.value = publish ? 'Campanha salva e publicada.' : 'Campanha atualizada.'
    } else {
      const saved = await createCampaign(auth.token, input)
      if (publish) {
        try {
          const current = await getAdminCampaign(auth.token, saved.id)
          editVersion.value = current.version
          await updateCampaign(auth.token, saved.id, current.version, { status: 'ATIVA' })
        } catch (error) {
          editId.value = saved.id
          formError.value = 'Rascunho criado, mas não foi possível publicar. Tente publicar novamente.'
          throw error
        }
      }
      page.value = 1
      successMessage.value = publish ? 'Campanha publicada.' : 'Rascunho de campanha criado.'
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
      conflict.value = error.code === 'EDICAO_CONCORRENTE'
      formError.value = formError.value || error.message
    } else if (error instanceof CampaignApiError && error.status === 400) {
      formError.value = formError.value || error.message
    } else {
      formError.value = formError.value || (error instanceof Error ? error.message : 'Não foi possível salvar a campanha.')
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
      goals: current.goals.map((goal) => ({ itemId: goal.itemId, targetQuantity: goal.targetQuantity, itemName: goal.itemName, unit: goal.unit })),
    })
    formError.value = ''
    conflict.value = false
    errorMessage.value = ''
  } catch (error) {
    formError.value = error instanceof Error ? error.message : 'Não foi possível recarregar a campanha.'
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
  if (!auth.token || statusBusyId.value) return
  statusBusyId.value = campaign.id
  const status = campaign.status === 'RASCUNHO' ? 'ATIVA' : 'ENCERRADA'
  errorMessage.value = ''
  successMessage.value = ''
  try {
    await updateCampaign(auth.token, campaign.id, campaign.version, { status })
    successMessage.value = status === 'ATIVA' ? 'Campanha publicada.' : 'Campanha encerrada.'
    await loadCampaigns()
  } catch (error) {
    await handleError(error, 'Não foi possível atualizar a campanha.')
  } finally {
    statusBusyId.value = null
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
watch(() => app.focusAdminSearchRequest, async () => { if (formOpen.value) closeForm(); await nextTick(); searchInput.value?.focus() })

watch(statusFilter, () => {
  page.value = 1
  void loadCampaigns(1)
})

watch(searchTerm, () => {
  if (searchDebounce) clearTimeout(searchDebounce)
  searchDebounce = setTimeout(() => {
    page.value = 1
    void loadCampaigns(1)
  }, 250)
})

onMounted(() => {
  void loadCampaigns()
  void loadCatalog()
})
</script>

<template>
  <q-page class="campaign-page admin-page" :class="{ 'admin-form-page': formOpen }">
    <div v-if="!formOpen">
    <header class="admin-page-heading">
      <div class="admin-heading-copy">
        <div class="campaign-eyebrow"><q-icon name="campaign" aria-hidden="true" /> Módulo Administrativo</div>
        <h1 class="admin-heading">Gestão de Campanhas</h1>
        <p>Acompanhe, crie e gerencie todas as campanhas de arrecadação do Conecta Sertão.</p>
      </div>
      <div class="admin-heading-actions">
        <q-btn unelevated icon="refresh" label="Atualizar" no-caps class="admin-secondary-action" :loading="loading" @click="loadCampaigns()" />
        <q-btn data-cy="admin-campaign-new" unelevated color="secondary" icon="add_circle" label="Nova Campanha" no-caps @click="openCreate" />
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
        <label class="admin-search"><q-icon name="search" size="1.25rem" aria-hidden="true" /><input ref="searchInput" v-model="searchTerm" data-cy="admin-campaign-search" type="search" aria-label="Buscar campanhas nesta página" placeholder="Buscar nesta página por título ou item..." /></label>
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
                    <q-btn flat round icon="inventory_2" :aria-label="`Ver itens no estoque de ${campaign.title}`" @click="router.push({ name: 'inventory', query: { campanhaId: campaign.id } })" />
                    <q-btn v-if="campaign.status !== 'ENCERRADA'" flat round icon="more_vert" :aria-label="`Mais ações para ${campaign.title}`">
                      <q-menu><q-list style="min-width: 190px"><q-item clickable v-close-popup :disable="Boolean(statusBusyId)" @click="changeStatus(campaign)"><q-item-section>{{ campaign.status === 'ATIVA' ? 'Encerrar campanha' : 'Publicar campanha' }}</q-item-section></q-item><q-item clickable v-close-popup @click="router.push({ name: 'inventory', query: { campanhaId: campaign.id } })"><q-item-section>Ver itens no estoque</q-item-section></q-item></q-list></q-menu>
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
      <div class="admin-catalog-action"><q-btn data-cy="admin-open-catalog" flat color="primary" icon="inventory_2" label="Gerenciar catálogo de itens" no-caps @click="openCatalog" /></div>
    </section>

    </div>
    <section v-if="formOpen" class="campaign-form-page" aria-labelledby="form-page-title">
      <header class="form-page-heading">
        <div>
          <nav class="form-breadcrumb" aria-label="Navegação estrutural"><button type="button" @click="closeForm"><q-icon name="volunteer_activism" aria-hidden="true" /> Campanhas</button><q-icon name="chevron_right" aria-hidden="true" /><span>{{ editId ? 'Editar Campanha' : 'Nova Campanha' }}</span></nav>
          <div class="form-title-row"><h1 id="form-page-title">{{ editId ? 'Editar Campanha' : 'Cadastrar Nova Campanha' }}</h1><span class="form-status">{{ editId && editingCampaign?.status === 'ATIVA' ? 'Campanha ativa' : 'Rascunho ativo' }}</span></div>
          <p>Preencha as informações básicas e configure as metas de itens necessários para mobilizar voluntários e doadores em Quixadá e região central.</p>
        </div>
        <div class="form-top-actions"><q-btn unelevated icon="save" :label="saveLabel" no-caps :disable="saving || detailLoading" @click="submitForm(false)" /><q-btn v-if="editingCampaign?.status !== 'ATIVA'" class="publish-action" unelevated icon="check_circle" label="Publicar Campanha" no-caps :disable="saving || detailLoading" @click="submitForm(true)" /></div>
      </header>
      <div v-if="detailLoading || catalogLoading" class="form-loading" role="status"><q-spinner color="primary" size="2rem" aria-label="Carregando dados da campanha" /></div>
      <div v-else>
          <q-banner v-if="catalogError" rounded class="bg-red-1 text-negative q-mb-md" role="alert">
            {{ catalogError }}
            <q-btn flat dense label="Tentar carregar catálogo" @click="loadCatalog(true)" />
          </q-banner>
          <q-banner v-if="conflict" data-cy="admin-campaign-conflict-banner" rounded class="bg-orange-1 text-orange-10 q-mb-md" role="alert">
            A campanha mudou desde a leitura. Seus campos foram preservados.
            <q-btn data-cy="admin-campaign-reload" flat dense label="Recarregar dados atuais" class="q-ml-sm" @click="reloadEditingCampaign" />
          </q-banner>
          <q-banner v-if="formError" data-cy="admin-campaign-form-error" rounded class="bg-red-1 text-negative q-mb-md" role="alert" aria-live="assertive">{{ formError }}</q-banner>
          <q-form id="campaign-form" class="campaign-editor" @submit.prevent="submitForm(false)">
            <div class="campaign-editor-main">
              <section class="editor-section campaign-surface" aria-labelledby="basic-info-title">
                <div class="editor-section-heading"><span class="editor-icon"><q-icon name="info" aria-hidden="true" /></span><div><h2 id="basic-info-title">1. Informações Básicas da Campanha</h2><p>Identificação pública e período de arrecadação</p></div><small>Obrigatório</small></div>
                <div class="form-fields">
                  <label class="form-field form-field-wide"><span>Título da Campanha <small>Exibido no portal cidadão</small></span><input v-model="form.title" data-cy="campaign-title" maxlength="255" required :disabled="saving" placeholder="Ex: Campanha de Alimentos Quixadá Solidário" /></label>
                  <div class="form-field"><span>Categoria Principal</span><div class="form-readonly" title="A categoria vem dos itens cadastrados nas metas">{{ primaryCategory }}</div></div>
                  <div class="form-field"><span>Itens do catálogo</span><button class="form-catalog-link" type="button" :disabled="saving" @click="openCatalog"><q-icon name="inventory_2" /> Gerenciar catálogo de itens</button></div>
                  <label class="form-field"><span>Data de Início</span><input v-model="form.startsAt" data-cy="campaign-starts-at" type="date" required :disabled="saving" /></label>
                  <label class="form-field"><span>Data de Término Estimada</span><input v-model="form.endsAt" data-cy="campaign-ends-at" type="date" :disabled="saving" /></label>
                  <label class="form-field form-field-wide"><span>Descrição e Apelo da Campanha <small>{{ form.description.length }} / 10000 caracteres</small></span><div class="description-toolbar" aria-label="Formatação visual simplificada"><span>Formatação visual simplificada</span><button type="button" aria-label="Negrito" :disabled="saving" @click="formatDescription('bold')"><q-icon name="format_bold" /></button><button type="button" aria-label="Itálico" :disabled="saving" @click="formatDescription('italic')"><q-icon name="format_italic" /></button><button type="button" aria-label="Lista de marcadores" :disabled="saving" @click="formatDescription('list')"><q-icon name="format_list_bulleted" /></button></div><textarea ref="descriptionInput" v-model="form.description" data-cy="campaign-description" rows="5" maxlength="10000" required :disabled="saving" placeholder="Descreva as motivações, famílias impactadas e como a doação fará a diferença..."></textarea></label>
                </div>
              </section>
              <section class="editor-section campaign-surface" aria-labelledby="goals-title">
                <div class="editor-section-heading goals-heading"><span class="editor-icon editor-icon-orange"><q-icon name="inventory_2" aria-hidden="true" /></span><div><h2 id="goals-title">2. Itens Necessários e Metas de Arrecadação</h2><p>Defina os produtos e quantidades essenciais solicitados nesta campanha.</p></div><q-btn flat icon="add_circle" label="Adicionar Item Necessário" no-caps :disable="saving" @click="addGoal" /></div>
                <div class="goal-table-scroll"><table class="goal-table"><thead><tr><th>Nome do Item</th><th>Unidade</th><th>Categoria</th><th>Meta Quantitativa</th><th>Ações</th></tr></thead><tbody><tr v-for="(goal, index) in form.goals" :key="index"><td><q-icon name="drag_indicator" class="goal-drag-icon" aria-hidden="true"/><select v-model="goal.itemId" :aria-label="`Item da meta ${index + 1}`" :disabled="saving"><option value="">Selecione um item</option><option v-if="goal.itemId && !items.some(item => item.id === goal.itemId)" :value="goal.itemId">{{ goal.itemName || 'Item inativo' }} (Inativo)</option><option v-for="item in availableItems.filter(item => item.id === goal.itemId || !form.goals.some((other, otherIndex) => otherIndex !== index && other.itemId === item.id))" :key="item.id" :value="item.id">{{ item.name }}</option></select></td><td><span class="goal-readonly-box">{{ selectedItemForGoal(goal.itemId)?.unit || goal.unit || '—' }}</span></td><td><span class="goal-readonly-box">{{ selectedItemForGoal(goal.itemId)?.categoryName || '—' }}</span></td><td><div class="goal-input-wrap"><input v-model="goal.targetQuantity" :aria-label="`Quantidade meta ${index + 1}`" inputmode="decimal" :disabled="saving" placeholder="0" /><span class="goal-unit-suffix">{{ selectedItemForGoal(goal.itemId)?.unit || goal.unit || 'un' }}</span></div></td><td><button type="button" class="goal-delete" :aria-label="`Remover meta ${index + 1}`" :disabled="saving" @click="removeGoal(index)"><q-icon name="delete" /></button></td></tr></tbody></table><p v-if="form.goals.length === 0" class="goals-empty">Nenhum item selecionado. Campanhas ativas precisam de ao menos uma meta.</p></div>
                <div class="goals-balance"><span class="balance-icon"><q-icon name="bar_chart" /></span><div><small>Balanço das Metas</small><strong>{{ form.goals.length }} {{ form.goals.length === 1 ? 'item cadastrado' : 'itens cadastrados' }} <span v-if="goalTotals"> • {{ goalTotals }}</span></strong></div><button type="button" :disabled="saving" @click="addGoal"><q-icon name="add" /> Inserir Linha</button></div>
                <button type="button" class="new-item-link" :disabled="saving" @click="openCatalog">Não encontrou um item? Cadastre no catálogo</button>
              </section>
              <section class="editor-section campaign-surface" aria-labelledby="collection-settings-title"><div class="editor-section-heading"><span class="editor-icon"><q-icon name="tune" aria-hidden="true" /></span><div><h2 id="collection-settings-title">3. Configurações de Coleta e Notificação</h2><p>Parâmetros logísticos de engajamento comunitário</p></div></div><div class="collection-settings"><div><q-icon name="local_shipping" /><strong>Coleta Domiciliar</strong><span>Configuração indisponível neste cadastro.</span></div><div><q-icon name="campaign" /><strong>Destaque Público Urgente</strong><span>Configuração indisponível neste cadastro.</span></div><div><q-icon name="mark_email_unread" /><strong>Disparo Automático</strong><span>Configuração indisponível neste cadastro.</span></div></div></section>
            </div>
            <aside class="campaign-editor-side">
              <section class="editor-section campaign-surface" aria-labelledby="cover-title">
                <div class="side-heading"><h2 id="cover-title"><q-icon name="image" aria-hidden="true" /> Capa da Campanha</h2><small>Proporção 16:9</small></div>
                <div class="cover-preview"><q-img v-if="form.photoUrl" :src="form.photoUrl" alt="Prévia da capa da campanha" fit="cover" /><div class="cover-overlay"><q-icon name="link" size="1.75rem" /><strong>{{ form.photoUrl ? 'Imagem de capa selecionada' : 'Adicione uma imagem de capa' }}</strong><span>Informe uma URL pública abaixo</span></div></div>
                <label class="form-field cover-url"><span>URL da imagem (opcional)</span><input v-model="form.photoUrl" data-cy="campaign-photo-url" type="url" :disabled="saving" placeholder="https://exemplo.com/capa.jpg" /></label>
                <div class="cover-foot"><span><q-icon name="aspect_ratio" /> Proporção ideal 16:9</span><button type="button" :disabled="saving || !form.photoUrl" @click="form.photoUrl = ''"><q-icon name="delete" /> Remover</button></div>
              </section>
              <section class="editor-section campaign-surface" aria-labelledby="collection-title"><div class="side-heading"><h2 id="collection-title"><q-icon name="warehouse" aria-hidden="true" /> Ponto de Triagem</h2><small>Central</small></div><p class="collection-copy">As informações de ponto de entrega ainda não são configuráveis neste cadastro.</p><div class="collection-preview"><q-icon name="location_on" /> Quixadá, Ceará</div></section>
              <section class="editor-section campaign-surface" aria-labelledby="summary-title">
                <div class="readiness-heading"><h2 id="summary-title">Índice de Prontidão</h2><strong>{{ readiness }}%</strong></div><div class="readiness-track" role="progressbar" aria-label="Índice de prontidão da campanha" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="readiness"><span :style="{ width: `${readiness}%` }" /></div><ul class="readiness-list"><li><q-icon :name="readinessChecks[0] ? 'check_circle' : 'pending'" /> Informações e justificativa {{ readinessChecks[0] ? 'preenchidas' : 'pendentes' }}</li><li><q-icon :name="readinessChecks[1] ? 'check_circle' : 'pending'" /> Datas {{ readinessChecks[1] ? 'definidas' : 'pendentes' }}</li><li><q-icon :name="readinessChecks[2] ? 'check_circle' : 'pending'" /> {{ validGoalCount }} {{ validGoalCount === 1 ? 'meta numérica parametrizada' : 'metas numéricas parametrizadas' }}</li><li><q-icon :name="readinessChecks[3] ? 'check_circle' : 'pending'" /> Imagem de capa {{ readinessChecks[3] ? 'informada' : 'pendente' }}</li></ul><p class="readiness-note"><q-icon name="lightbulb" /> Informe uma imagem e metas específicas para tornar a campanha mais clara para os doadores.</p>
              </section>
            </aside>
          </q-form>
          <div class="form-actions"><p><span /> Alterações não salvas serão perdidas ao sair.</p><div><q-btn data-cy="campaign-cancel-btn" flat label="Cancelar" no-caps :disable="saving" @click="closeForm" /><q-btn data-cy="campaign-save-btn" unelevated icon="save" :label="saveLabel" no-caps :loading="saving" :disable="saving" @click="submitForm(false)" /><q-btn v-if="editingCampaign?.status !== 'ATIVA'" data-cy="campaign-publish-btn" class="publish-action" unelevated icon="send" label="Salvar e Publicar Campanha" no-caps :loading="saving" :disable="saving" @click="submitForm(true)" /></div></div>
      </div>
    </section>

    <q-dialog v-model="catalogOpen" persistent>
      <q-card data-cy="admin-catalog-dialog" class="campaign-form-dialog">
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
              <q-input v-model="itemForm.minimumQuantity" class="col-12 col-sm-6" label="Quantidade mínima (opcional)" inputmode="decimal" hint="Usada para calcular o nível do estoque" :disable="itemSaving || Boolean(formOpen && editId && itemForm.targetQuantity.trim())" />
              <div v-if="formOpen && editId && itemForm.targetQuantity.trim()" class="col-12 text-caption text-grey-7">O cadastro vinculado à meta não altera a quantidade mínima do estoque. Cadastre o item sem meta para definir esse valor.</div>
              <q-input v-if="formOpen" v-model="itemForm.targetQuantity" class="col-12 col-sm-6" label="Meta na campanha (opcional)" inputmode="decimal" hint="Ao editar, vincula o novo item diretamente à campanha" :disable="itemSaving" />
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
      <q-card data-cy="admin-delete-dialog" class="admin-delete-dialog">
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
:global(.q-page.campaign-page.admin-page.admin-form-page) { padding-bottom: 0; }
.campaign-form-page { color: var(--campaign-text); }
.form-page-heading { display: flex; align-items: center; justify-content: space-between; gap: 24px; margin-bottom: 40px; }
.form-page-heading > div:first-child { max-width: 680px; }
.form-breadcrumb { display: flex; align-items: center; gap: 6px; margin-bottom: 8px; font-size: 14px; }
.form-breadcrumb button { display: flex; align-items: center; gap: 6px; padding: 0; border: 0; background: transparent; color: var(--campaign-muted); font: inherit; cursor: pointer; }
.form-breadcrumb > .q-icon { color: var(--campaign-muted); }
.form-title-row { display: flex; align-items: center; gap: 12px; }
.form-title-row h1 { margin: 0; color: var(--q-primary); font-size: clamp(26px, 3vw, 36px); font-weight: 700; line-height: 1.18; letter-spacing: -.02em; }
.form-status { padding: 6px 12px; border-radius: 999px; background: #dee9fc; color: var(--q-primary); font-size: 11px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; }
.form-page-heading p { margin: 8px 0 0; color: var(--campaign-muted); font-size: 14px; line-height: 1.5; }
.form-top-actions { display: flex; flex: none; gap: 8px; }
.form-top-actions .q-btn:first-child, .form-actions .q-btn:nth-child(2) { background: #e6eeff; color: var(--campaign-text); }
.form-top-actions .publish-action, .form-actions .publish-action { background: #fd761a; color: #fff; }
.form-loading { display: grid; min-height: 300px; place-items: center; }
.campaign-editor { display: grid; grid-template-columns: minmax(0, 2fr) minmax(260px, 1fr); gap: 28px; }
.campaign-editor-main, .campaign-editor-side { display: flex; min-width: 0; flex-direction: column; gap: 28px; }
.editor-section { padding: 28px; border: 0; border-radius: 16px; box-shadow: 0 4px 20px rgb(0 40 142 / 6%); }
.editor-section-heading { display: flex; align-items: center; gap: 12px; margin-bottom: 24px; }
.editor-section-heading > div { flex: 1; }
.editor-section-heading h2, .side-heading h2 { margin: 0; font-size: 18px; font-weight: 600; line-height: 1.3; }
.editor-section-heading p { margin: 4px 0 0; color: var(--campaign-muted); font-size: 13px; }
.editor-section-heading > small { color: var(--campaign-muted); font-size: 11px; letter-spacing: .08em; text-transform: uppercase; }
.editor-icon { display: grid; width: 40px; height: 40px; flex: none; place-items: center; border-radius: 12px; background: #e6eeff; color: var(--q-primary); font-size: 22px; }
.editor-icon-orange { background: #fff0e5; color: #9d4300; }
.form-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 20px 24px; }
.form-field { display: flex; min-width: 0; flex-direction: column; gap: 6px; color: var(--campaign-text); font-size: 14px; }
.form-field > span:first-child { display: flex; justify-content: space-between; gap: 8px; font-weight: 500; }
.form-field small { color: var(--campaign-muted); font-size: 11px; font-weight: 400; }
.form-field-wide { grid-column: 1 / -1; }
.form-field input, .form-field textarea, .form-readonly, .form-catalog-link { width: 100%; min-height: 48px; padding: 12px; border: 0; border-radius: 10px; background: #eff4ff; color: var(--campaign-text); font: inherit; text-align: left; }
.form-field textarea { min-height: 112px; resize: vertical; }
.description-toolbar { display:flex; align-items:center; gap:6px; padding:6px 10px; border-radius:8px; background:#eff4ff; color:var(--campaign-muted); }
.description-toolbar span { flex:1; font-size:12px; }
.description-toolbar button { width:34px; height:34px; border:0; border-radius:6px; background:white; color:var(--q-primary); cursor:pointer; }
.form-readonly { color: var(--campaign-muted); }
.form-catalog-link { display: flex; align-items: center; gap: 6px; color: var(--q-primary); cursor: pointer; }
.form-field input:focus, .form-field textarea:focus, .goal-table input:focus, .goal-table select:focus { outline: 2px solid #a8b8ff; background: #fff; }
.goals-heading { flex-wrap: wrap; }
.goals-heading .q-btn { min-height: 40px; padding: 0 12px; background: #e6eeff; color: var(--q-primary); font-size: 13px; }
.goal-table-scroll { overflow-x: auto; padding: 4px; border-radius: 12px; background: #f5f7ff; }
.goal-table { width: 100%; min-width: 640px; border-collapse: separate; border-spacing: 0 4px; text-align: left; }
.goal-table th { padding: 8px 10px; color: var(--campaign-muted); font-size: 10px; font-weight: 600; letter-spacing: .04em; text-transform: uppercase; }
.goal-table td { padding: 8px 10px; background: #fff; font-size: 13px; }
.goal-table td:first-child { display:flex; min-width:220px; align-items:center; gap:6px; border-radius:8px 0 0 8px; }
.goal-table td:first-child .goal-drag-icon { flex:none; }
.goal-table td:first-child select { flex:1; min-width:0; }
.goal-table td:nth-child(2) { min-width: 65px; }
.goal-table td:nth-child(3) { min-width: 90px; }
.goal-table td:nth-child(4) { min-width: 115px; }
.goal-table td:last-child { border-radius: 0 8px 8px 0; text-align: center; }
.goal-table select, .goal-table input { width: 100%; min-height: 40px; padding: 8px; border: 0; border-radius: 8px; background: #eff4ff; color: var(--campaign-text); font: inherit; }
.goal-readonly-box { display:block; min-height:40px; padding:8px 10px; border-radius:8px; background:#eff4ff; }
.goal-input-wrap { position:relative; }
.goal-input-wrap input { padding-right:36px; }
.goal-unit-suffix { position:absolute; top:50%; right:10px; transform:translateY(-50%); color:var(--campaign-muted); font-size:12px; }
.goal-drag-icon { margin-right:4px; color:var(--campaign-muted); vertical-align:middle; }
.goal-table input { color: var(--q-primary); font-weight: 700; text-align: right; }
.goal-delete { width: 36px; height: 36px; border: 0; border-radius: 8px; background: transparent; color: var(--campaign-muted); cursor: pointer; }
.goal-delete:hover { background: #ffdad6; color: #ba1a1a; }
.goals-empty { margin: 12px; color: var(--campaign-muted); font-size: 13px; }
.goals-balance { display: flex; align-items: center; gap: 12px; margin-top: 20px; padding: 16px; border-radius: 12px; background: #e6eeff; }
.balance-icon { display: grid; width: 40px; height: 40px; flex: none; place-items: center; border-radius: 50%; background: var(--q-primary); color: #fff; }
.goals-balance > div { flex: 1; }
.goals-balance small, .goals-balance strong { display: block; }
.goals-balance small { color: var(--campaign-muted); font-size: 11px; letter-spacing: .05em; text-transform: uppercase; }
.goals-balance strong { color: var(--q-primary); font-size: 15px; font-weight: 600; }
.goals-balance button { display: flex; align-items: center; gap: 4px; padding: 10px; border: 0; border-radius: 8px; background: #fff; color: var(--q-primary); cursor: pointer; }
.new-item-link { margin-top: 14px; padding: 0; border: 0; background: transparent; color: var(--q-primary); font: inherit; font-size: 13px; cursor: pointer; }
.collection-settings { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.collection-settings > div { display: flex; min-height: 130px; flex-direction: column; gap: 8px; padding: 12px; border-radius: 10px; background: #eff4ff; }
.collection-settings .q-icon { color: var(--q-primary); font-size: 22px; }
.collection-settings strong { font-size: 12px; font-weight: 600; }
.collection-settings span { color: var(--campaign-muted); font-size: 11px; line-height: 1.35; }
.side-heading, .cover-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.side-heading h2 { display: flex; align-items: center; gap: 6px; }
.side-heading h2 .q-icon { color: var(--q-primary); }
.side-heading small { color: var(--campaign-muted); font-size: 11px; }
.cover-preview { position: relative; height: auto; aspect-ratio: 16 / 9; overflow: hidden; margin-top: 18px; border-radius: 10px; background: #dee9fc; }
.cover-preview .q-img { width: 100%; height: 100%; }
.cover-overlay { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; text-align: center; }
.cover-overlay { padding: 12px; background: rgb(0 40 142 / 55%); color: #fff; font-size: 11px; }
.cover-overlay strong { font-size: 13px; }
.cover-url { margin-top: 16px; }
.cover-foot { margin-top: 10px; color: var(--campaign-muted); font-size: 11px; }
.cover-foot button { border: 0; background: transparent; color: #ba1a1a; font: inherit; cursor: pointer; }
.collection-copy { margin: 16px 0 8px; color: var(--campaign-muted); font-size: 13px; line-height: 1.5; }
.collection-preview { display: flex; align-items: end; gap: 6px; min-height: 130px; padding: 12px; border-radius: 10px; background: #eff4ff; color: var(--campaign-text); font-size: 12px; }
.collection-preview .q-icon { color: #9d4300; }
.campaign-editor-side .editor-section:last-child { background: #e6eeff; }
.readiness-heading { display: flex; justify-content: space-between; gap: 8px; align-items: center; }
.readiness-heading h2 { margin: 0; color: var(--campaign-muted); font-size: 11px; font-weight: 600; letter-spacing: .05em; text-transform: uppercase; }
.readiness-heading strong { color: var(--q-primary); font-size: 18px; }
.readiness-track { height: 6px; overflow: hidden; margin: 20px 0; border-radius: 99px; background: #c4c5d5; }
.readiness-track span { display: block; height: 100%; border-radius: inherit; background: #fd761a; }
.readiness-list { display: grid; gap: 10px; margin: 0; padding: 0; list-style: none; font-size: 12px; }
.readiness-list li { display: flex; align-items: center; gap: 8px; }
.readiness-list .q-icon { color: var(--q-primary); font-size: 18px; }
.readiness-note { display: flex; align-items: start; gap: 8px; margin: 20px 0 0; padding: 12px; border-radius: 10px; background: #fff; color: var(--campaign-muted); font-size: 12px; line-height: 1.5; }
.readiness-note .q-icon { flex: none; color: #9d4300; font-size: 18px; }
.form-actions { position: sticky; bottom: 0; z-index: 2; display: flex; justify-content: space-between; align-items: center; gap: 20px; margin: 40px -32px 0; padding: 8px 32px; border-top: 1px solid #d9e3f6; background: rgb(255 255 255 / 97%); box-shadow: 0 -4px 20px rgb(0 0 0 / 6%); }
.form-actions p { display: flex; align-items: center; gap: 8px; margin: 0; color: var(--campaign-muted); font-size: 12px; }
.form-actions p span { width: 8px; height: 8px; flex: none; border-radius: 50%; background: #9d4300; }
.form-actions > div { display: flex; gap: 8px; }
@media (max-width: 1150px) { .admin-page-heading { flex-wrap: wrap; } .admin-controls { flex-wrap: wrap; } .admin-search { max-width: none; flex-basis: 100%; } .admin-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 1100px) { .form-page-heading { align-items: flex-start; flex-direction: column; } .campaign-editor { grid-template-columns: minmax(0, 1.5fr) minmax(240px, 1fr); gap: 16px; } .campaign-editor-main, .campaign-editor-side { gap: 16px; } .editor-section { padding: 20px; } }
@media (max-width: 850px) { .campaign-editor { grid-template-columns: 1fr; } .campaign-editor-side { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); } .campaign-editor-side .editor-section:last-child { grid-column: 1 / -1; } }
@media (max-width: 599px) {
  .admin-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .admin-kpi { min-height: 145px; padding: 16px; }
  .kpi-icon { top: 16px; right: 16px; width: 36px; height: 36px; }
  .admin-heading-actions { flex-wrap: wrap; }
  .admin-table-footer, .admin-table-footer-actions { align-items: stretch; flex-direction: column; }
  .form-page-heading { margin-bottom: 24px; }
  .form-title-row { align-items: flex-start; flex-direction: column; }
  .form-top-actions { width: 100%; flex-wrap: wrap; }
  .form-top-actions .q-btn { flex: 1; }
  .form-fields, .campaign-editor-side { grid-template-columns: 1fr; }
  .collection-settings { grid-template-columns: 1fr; }
  .collection-settings > div { min-height: auto; }
  .campaign-editor-side .editor-section:last-child { grid-column: auto; }
  .goals-heading .q-btn { width: 100%; }
  .goals-balance { flex-wrap: wrap; }
  .form-actions { flex-direction: column; align-items: stretch; margin: 24px -16px 0; padding: 12px 16px; }
  .form-actions > div { justify-content: flex-end; flex-wrap: wrap; }
}
</style>
