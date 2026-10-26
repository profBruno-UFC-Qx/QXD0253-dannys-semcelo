<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import {
  CampaignApiError,
  createCampaign,
  deleteCampaign,
  listAdminCampaigns,
  updateCampaign,
} from '../services/campaign-api'
import type { Campaign, CampaignInput } from '../types/campaign'

const auth = useAuthStore()
const router = useRouter()
const campaigns = ref<Campaign[]>([])
const loading = ref(true)
const submitting = ref(false)
const editing = ref(false)
const editDialogOpen = ref(false)
const editingCampaignId = ref('')
const errorMessage = ref('')
const successMessage = ref('')
const form = reactive({ title: '', description: '', photoUrl: '', startsAt: new Date().toISOString().slice(0, 10), endsAt: '' })
const editForm = reactive({ title: '', description: '', photoUrl: '', startsAt: '', endsAt: '' })

async function handleError(error: unknown, fallback: string) {
  if (error instanceof CampaignApiError && error.status === 401) {
    auth.logout()
    await router.replace({ name: 'login', query: { returnTo: '/admin' } })
    return
  }
  errorMessage.value = error instanceof Error ? error.message : fallback
}

async function loadCampaigns() {
  if (!auth.token) {
    errorMessage.value = 'Sessão administrativa inválida. Entre novamente.'
    loading.value = false
    return
  }
  loading.value = true
  errorMessage.value = ''
  try {
    campaigns.value = await listAdminCampaigns(auth.token)
  } catch (error) {
    await handleError(error, 'Não foi possível carregar as campanhas.')
  } finally {
    loading.value = false
  }
}

async function submitCampaign() {
  if (!auth.token) return
  submitting.value = true
  errorMessage.value = ''
  successMessage.value = ''
  const input: CampaignInput = {
    title: form.title,
    description: form.description,
    startsAt: form.startsAt,
    photoUrl: form.photoUrl.trim() || null,
    ...(form.endsAt ? { endsAt: form.endsAt } : {}),
  }

  try {
    await createCampaign(auth.token, input)
    form.title = ''
    form.description = ''
    form.photoUrl = ''
    form.endsAt = ''
    successMessage.value = 'Rascunho de campanha criado.'
    await loadCampaigns()
  } catch (error) {
    await handleError(error, 'Não foi possível criar a campanha.')
  } finally {
    submitting.value = false
  }
}

async function changeStatus(campaign: Campaign) {
  if (!auth.token) return
  errorMessage.value = ''
  successMessage.value = ''
  const status = campaign.status === 'RASCUNHO' ? 'ATIVA' : 'ENCERRADA'
  try {
    await updateCampaign(auth.token, campaign.id, { status })
    successMessage.value = status === 'ATIVA' ? 'Campanha publicada.' : 'Campanha encerrada.'
    await loadCampaigns()
  } catch (error) {
    await handleError(error, 'Não foi possível atualizar a campanha.')
  }
}

function openEdit(campaign: Campaign) {
  editingCampaignId.value = campaign.id
  editForm.title = campaign.title
  editForm.description = campaign.description
  editForm.photoUrl = campaign.photoUrl ?? ''
  editForm.startsAt = campaign.startsAt
  editForm.endsAt = campaign.endsAt ?? ''
  errorMessage.value = ''
  editDialogOpen.value = true
}

async function saveEdit() {
  if (!auth.token || !editingCampaignId.value) return
  editing.value = true
  errorMessage.value = ''
  successMessage.value = ''
  const input: CampaignInput = {
    title: editForm.title,
    description: editForm.description,
    photoUrl: editForm.photoUrl.trim() || null,
    startsAt: editForm.startsAt,
    endsAt: editForm.endsAt || null,
  }
  try {
    await updateCampaign(auth.token, editingCampaignId.value, input)
    editDialogOpen.value = false
    successMessage.value = 'Campanha atualizada.'
    await loadCampaigns()
  } catch (error) {
    await handleError(error, 'Não foi possível atualizar a campanha.')
  } finally {
    editing.value = false
  }
}

async function removeCampaign(campaign: Campaign) {
  if (!auth.token || !window.confirm(`Excluir a campanha “${campaign.title}”?`)) return
  errorMessage.value = ''
  successMessage.value = ''
  try {
    await deleteCampaign(auth.token, campaign.id)
    successMessage.value = 'Campanha excluída.'
    await loadCampaigns()
  } catch (error) {
    await handleError(error, 'Não foi possível excluir a campanha.')
  }
}

function statusLabel(status: Campaign['status']): string {
  return ({ RASCUNHO: 'Rascunho', ATIVA: 'Ativa', ENCERRADA: 'Encerrada' })[status]
}

onMounted(loadCampaigns)
</script>

<template>
  <q-page padding>
    <div class="row items-end justify-between q-mb-lg">
      <div>
        <div class="text-overline text-primary">Área administrativa</div>
        <h1 class="text-h4 q-my-sm">Gestão de campanhas</h1>
        <p class="text-body1 text-grey-8 q-mb-none">Crie rascunhos, publique e encerre campanhas da ONG.</p>
      </div>
    </div>

    <q-banner v-if="errorMessage" rounded class="bg-red-1 text-negative q-mb-md" role="alert" aria-live="assertive">
      {{ errorMessage }}
    </q-banner>
    <q-banner v-if="successMessage" rounded class="bg-green-1 text-positive q-mb-md" role="status" aria-live="polite">
      {{ successMessage }}
    </q-banner>

    <q-card bordered flat class="q-mb-lg">
      <q-card-section>
        <div class="text-h6">Nova campanha</div>
      </q-card-section>
      <q-card-section class="q-pt-none">
        <q-form class="row q-col-gutter-md" @submit.prevent="submitCampaign">
          <q-input v-model="form.title" class="col-12 col-md-6" label="Título" maxlength="255" required :disable="submitting" />
          <q-input v-model="form.photoUrl" class="col-12 col-md-6" label="URL da imagem (opcional)" type="url" :disable="submitting" />
          <q-input v-model="form.startsAt" class="col-12 col-md-6" label="Data de início" type="date" required :disable="submitting" />
          <q-input v-model="form.endsAt" class="col-12 col-md-6" label="Data de encerramento (opcional)" type="date" :disable="submitting" />
          <q-input v-model="form.description" class="col-12" label="Descrição" type="textarea" autogrow maxlength="10000" required :disable="submitting" />
          <div class="col-12 row justify-end">
            <q-btn color="primary" label="Criar rascunho" type="submit" :loading="submitting" :disable="submitting" />
          </div>
        </q-form>
      </q-card-section>
    </q-card>

    <div class="row items-center justify-between q-mb-md">
      <h2 class="text-h5 q-my-none">Campanhas cadastradas</h2>
      <q-btn flat icon="refresh" label="Atualizar" :loading="loading" @click="loadCampaigns" />
    </div>

    <div v-if="loading" class="row justify-center q-pa-xl">
      <q-spinner color="primary" size="2.5rem" aria-label="Carregando campanhas" />
    </div>
    <q-banner v-else-if="campaigns.length === 0" rounded class="bg-blue-1 text-primary">
      Ainda não há campanhas cadastradas.
    </q-banner>
    <div v-else class="column q-gutter-md">
      <q-card v-for="campaign in campaigns" :key="campaign.id" bordered flat>
        <q-card-section class="row items-start justify-between q-col-gutter-md">
          <div class="col">
            <div class="row items-center q-gutter-sm">
              <div class="text-h6">{{ campaign.title }}</div>
              <q-badge :color="campaign.status === 'ATIVA' ? 'positive' : campaign.status === 'ENCERRADA' ? 'grey' : 'warning'">
                {{ statusLabel(campaign.status) }}
              </q-badge>
            </div>
            <div class="text-caption text-grey-7 q-mt-xs">
              {{ campaign.startsAt }}<span v-if="campaign.endsAt"> · {{ campaign.endsAt }}</span>
            </div>
            <p class="q-mb-none q-mt-sm">{{ campaign.description }}</p>
          </div>
          <div class="row q-gutter-sm">
            <q-btn color="primary" flat icon="edit" label="Editar" @click="openEdit(campaign)" />
            <q-btn
              v-if="campaign.status !== 'ENCERRADA'"
              :color="campaign.status === 'ATIVA' ? 'grey-8' : 'positive'"
              :label="campaign.status === 'ATIVA' ? 'Encerrar' : 'Publicar'"
              @click="changeStatus(campaign)"
            />
            <q-btn color="negative" flat icon="delete" aria-label="Excluir campanha" @click="removeCampaign(campaign)" />
          </div>
        </q-card-section>
      </q-card>
    </div>

    <q-dialog v-model="editDialogOpen">
      <q-card style="width: min(42rem, 95vw)">
        <q-card-section>
          <div class="text-h6">Editar campanha</div>
        </q-card-section>
        <q-card-section class="q-pt-none">
          <q-form class="row q-col-gutter-md" @submit.prevent="saveEdit">
            <q-input v-model="editForm.title" class="col-12" label="Título" maxlength="255" required :disable="editing" />
            <q-input v-model="editForm.photoUrl" class="col-12" label="URL da imagem (opcional)" type="url" :disable="editing" />
            <q-input v-model="editForm.startsAt" class="col-12 col-sm-6" label="Data de início" type="date" required :disable="editing" />
            <q-input v-model="editForm.endsAt" class="col-12 col-sm-6" label="Data de encerramento (opcional)" type="date" :disable="editing" />
            <q-input v-model="editForm.description" class="col-12" label="Descrição" type="textarea" autogrow maxlength="10000" required :disable="editing" />
            <div class="col-12 row justify-end q-gutter-sm">
              <q-btn v-close-popup flat label="Cancelar" :disable="editing" />
              <q-btn color="primary" label="Salvar alterações" type="submit" :loading="editing" :disable="editing" />
            </div>
          </q-form>
        </q-card-section>
      </q-card>
    </q-dialog>
  </q-page>
</template>
