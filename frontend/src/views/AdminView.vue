<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import {
  CampaignApiError,
  createCampaign,
  deleteCampaign,
  getAdminCampaign,
  listAdminCampaigns,
  listAdminItems,
  replaceCampaign,
  updateCampaign,
} from '../services/campaign-api'
import type { AdminCampaign, AdminCampaignItem, Campaign, CampaignInput } from '../types/campaign'
import { validateCampaignForm, type CampaignFormValues } from '../utils/campaign-admin-validation'

const auth = useAuthStore()
const router = useRouter()
const campaigns = ref<AdminCampaign[]>([])
const items = ref<AdminCampaignItem[]>([])
const page = ref(1)
const limit = 20
const total = ref(0)
const totalPages = computed(() => Math.ceil(total.value / limit))
const loading = ref(true)
const catalogLoading = ref(false)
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

const emptyForm = (): CampaignFormValues => ({ title: '', description: '', photoUrl: '', startsAt: '', endsAt: '', goals: [] })
const form = reactive<CampaignFormValues>(emptyForm())
const editingCampaign = computed(() => campaigns.value.find((campaign) => campaign.id === editId.value))
const availableItems = computed(() => items.value.map((item) => ({
  ...item,
  label: `${item.name} · ${item.unit} · ${item.categoryName}`,
})))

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

async function loadCampaigns(requestedPage = page.value) {
  if (!auth.token) {
    errorMessage.value = 'Sessão administrativa inválida. Entre novamente.'
    loading.value = false
    return
  }
  const requestId = ++listRequest
  loading.value = true
  errorMessage.value = ''
  try {
    const result = await listAdminCampaigns(auth.token, requestedPage, limit)
    if (requestId !== listRequest) return
    campaigns.value = result.campaigns
    page.value = result.page
    total.value = result.total
  } catch (error) {
    if (requestId === listRequest) await handleError(error, 'Não foi possível carregar as campanhas.')
  } finally {
    if (requestId === listRequest) loading.value = false
  }
}

async function loadCatalog() {
  if (!auth.token) return
  if (items.value.length) return
  catalogLoading.value = true
  try {
    items.value = await listAdminItems(auth.token)
  } catch (error) {
    await handleError(error, 'Não foi possível carregar os itens disponíveis.')
  } finally {
    catalogLoading.value = false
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
  await loadCatalog()
}

async function openEdit(campaign: AdminCampaign) {
  resetForm()
  editId.value = campaign.id
  formOpen.value = true
  detailLoading.value = true
  const requestId = ++formRequest
  await loadCatalog()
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
      errorMessage.value = 'Esta campanha não existe mais. A lista foi atualizada.'
      await loadCampaigns()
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
      errorMessage.value = 'Esta campanha já foi removida. A lista foi atualizada.'
      await loadCampaigns()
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
    await updateCampaign(auth.token, campaign.id, { status })
    successMessage.value = status === 'ATIVA' ? 'Campanha publicada.' : 'Campanha encerrada.'
    await loadCampaigns()
  } catch (error) {
    await handleError(error, 'Não foi possível atualizar a campanha.')
  }
}

function statusLabel(status: Campaign['status']): string {
  return ({ RASCUNHO: 'Rascunho', ATIVA: 'Ativa', ENCERRADA: 'Encerrada' })[status]
}

function closeForm() {
  formRequest += 1
  formOpen.value = false
  resetForm()
}

onMounted(() => loadCampaigns())
</script>

<template>
  <q-page padding>
    <div class="row items-end justify-between q-mb-lg q-col-gutter-md">
      <div class="col-12 col-md">
        <div class="text-overline text-primary">Área administrativa</div>
        <h1 class="text-h4 q-my-sm">Gestão de campanhas</h1>
        <p class="text-body1 text-grey-8 q-mb-none">Crie e mantenha campanhas e metas da ONG.</p>
      </div>
      <div class="col-12 col-md-auto row q-gutter-sm">
        <q-btn flat icon="refresh" label="Atualizar" :loading="loading" @click="loadCampaigns()" />
        <q-btn color="primary" icon="add" label="Nova campanha" @click="openCreate" />
      </div>
    </div>

    <q-banner v-if="errorMessage" rounded class="bg-red-1 text-negative q-mb-md" role="alert" aria-live="assertive">{{ errorMessage }}</q-banner>
    <q-banner v-if="successMessage" rounded class="bg-green-1 text-positive q-mb-md" role="status" aria-live="polite">{{ successMessage }}</q-banner>

    <div class="row items-center justify-between q-mb-md">
      <h2 class="text-h5 q-my-none">Campanhas cadastradas</h2>
      <div class="text-caption text-grey-7">{{ total }} campanha(s)</div>
    </div>
    <div v-if="loading" class="row justify-center q-pa-xl"><q-spinner color="primary" size="2.5rem" aria-label="Carregando campanhas" /></div>
    <q-banner v-else-if="campaigns.length === 0" rounded class="bg-blue-1 text-primary" role="status">Ainda não há campanhas cadastradas.</q-banner>
    <div v-else class="column q-gutter-md">
      <q-card v-for="campaign in campaigns" :key="campaign.id" bordered flat>
        <q-card-section class="row items-start justify-between q-col-gutter-md">
          <div class="col-12 col-md">
            <div class="row items-center q-gutter-sm">
              <div class="text-h6">{{ campaign.title }}</div>
              <q-badge :color="campaign.status === 'ATIVA' ? 'positive' : campaign.status === 'ENCERRADA' ? 'grey' : 'warning'">{{ statusLabel(campaign.status) }}</q-badge>
            </div>
            <div class="text-caption text-grey-7 q-mt-xs">{{ campaign.startsAt }}<span v-if="campaign.endsAt"> · {{ campaign.endsAt }}</span></div>
            <p class="q-mb-sm q-mt-sm">{{ campaign.description }}</p>
            <div class="text-caption text-grey-7">{{ campaign.goals.length }} meta(s)</div>
          </div>
          <div class="col-12 col-md-auto row q-gutter-sm justify-end">
            <q-btn color="primary" flat icon="edit" label="Editar" :disable="campaign.status === 'ENCERRADA'" @click="openEdit(campaign)" />
            <q-btn v-if="campaign.status !== 'ENCERRADA'" :color="campaign.status === 'ATIVA' ? 'grey-8' : 'positive'" :label="campaign.status === 'ATIVA' ? 'Encerrar' : 'Publicar'" @click="changeStatus(campaign)" />
            <q-btn color="negative" flat icon="delete" label="Excluir" @click="confirmDelete(campaign)" />
          </div>
        </q-card-section>
      </q-card>
      <div v-if="totalPages > 1" class="row justify-center q-pt-md">
        <q-pagination v-model="page" :max="totalPages" :max-pages="7" boundary-numbers direction-links @update:model-value="loadCampaigns" />
      </div>
    </div>

    <q-dialog v-model="formOpen" persistent @hide="formRequest += 1">
      <q-card class="campaign-form-dialog">
        <q-card-section>
          <div class="text-h6">{{ editId ? 'Editar campanha' : 'Nova campanha' }}</div>
          <div v-if="editId" class="text-caption text-grey-7">{{ editingCampaign?.title || 'Carregando campanha…' }}</div>
        </q-card-section>
        <q-separator />
        <q-card-section v-if="detailLoading || catalogLoading" class="row justify-center q-pa-xl"><q-spinner color="primary" size="2rem" aria-label="Carregando dados da campanha" /></q-card-section>
        <q-card-section v-else class="campaign-form-body">
          <q-banner v-if="conflict" rounded class="bg-orange-1 text-orange-10 q-mb-md" role="alert">
            A campanha mudou desde a leitura. Seus campos foram preservados.
            <q-btn flat dense label="Recarregar dados atuais" class="q-ml-sm" @click="reloadEditingCampaign" />
          </q-banner>
          <q-banner v-if="formError" rounded class="bg-red-1 text-negative q-mb-md" role="alert" aria-live="assertive">{{ formError }}</q-banner>
          <q-form class="row q-col-gutter-md" @submit.prevent="submitForm">
            <q-input v-model="form.title" class="col-12" label="Título *" maxlength="255" required :disable="saving" />
            <q-input v-model="form.description" class="col-12" label="Descrição *" type="textarea" autogrow maxlength="10000" required :disable="saving" />
            <q-input v-model="form.photoUrl" class="col-12" label="URL da imagem (opcional)" type="url" :disable="saving" />
            <q-input v-model="form.startsAt" class="col-12 col-sm-6" label="Data de início *" type="date" required :disable="saving" />
            <q-input v-model="form.endsAt" class="col-12 col-sm-6" label="Data de encerramento (opcional)" type="date" :disable="saving" />
            <div class="col-12 row items-center justify-between q-mt-sm">
              <div class="text-subtitle1">Metas por item</div>
              <q-btn flat color="primary" icon="add" label="Adicionar item" :disable="saving || availableItems.length === 0" @click="addGoal" />
            </div>
            <div v-if="form.goals.length === 0" class="col-12 text-body2 text-grey-7">Nenhum item selecionado. Campanhas ativas precisam de ao menos uma meta.</div>
            <div v-for="(goal, index) in form.goals" :key="index" class="col-12 row q-col-gutter-sm items-start">
              <q-select v-model="goal.itemId" class="col-12 col-sm-7" :options="availableItems.filter(item => item.id === goal.itemId || !form.goals.some((other, otherIndex) => otherIndex !== index && other.itemId === item.id))" option-value="id" option-label="label" emit-value map-options label="Item e unidade *" :disable="saving" />
              <q-input v-model="goal.targetQuantity" class="col-9 col-sm-4" label="Quantidade meta *" inputmode="decimal" :disable="saving" />
              <q-btn class="col-3 col-sm-1" flat round color="negative" icon="delete" :aria-label="`Remover meta ${index + 1}`" :disable="saving" @click="removeGoal(index)" />
            </div>
            <div class="col-12 row justify-end q-gutter-sm q-pt-sm">
              <q-btn v-close-popup flat label="Cancelar" :disable="saving" @click="closeForm" />
              <q-btn color="primary" :label="editId ? 'Salvar alterações' : 'Salvar rascunho'" type="submit" :loading="saving" :disable="saving" />
            </div>
          </q-form>
        </q-card-section>
      </q-card>
    </q-dialog>

    <q-dialog v-model="deleteOpen" persistent>
      <q-card style="width: min(30rem, 95vw)">
        <q-card-section>
          <div class="text-h6">Excluir campanha?</div>
          <p class="q-mb-none q-mt-sm">A exclusão de <strong>{{ deleteTarget?.title }}</strong> é permanente quando permitida. Campanhas com doações ou agendamentos vinculados não podem ser excluídas.</p>
        </q-card-section>
        <q-card-section v-if="deleteError" class="q-pt-none">
          <q-banner rounded class="bg-red-1 text-negative" role="alert" aria-live="assertive">{{ deleteError }}</q-banner>
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat label="Cancelar" :disable="deleting" v-close-popup />
          <q-btn color="negative" label="Excluir campanha" :loading="deleting" :disable="deleting" @click="removeCampaign" />
        </q-card-actions>
      </q-card>
    </q-dialog>
  </q-page>
</template>

<style scoped>
.campaign-form-dialog { width: min(48rem, 95vw); max-width: 48rem; }
.campaign-form-body { max-height: 72vh; overflow-y: auto; }
</style>
