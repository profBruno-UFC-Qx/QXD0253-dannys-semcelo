<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import AppPagination from '../components/AppPagination.vue'
import RolePermissionsDialog from '../components/admin-users/RolePermissionsDialog.vue'
import UserAuditTab from '../components/admin-users/UserAuditTab.vue'
import UserDetailDialog from '../components/admin-users/UserDetailDialog.vue'
import UserEditDialog from '../components/admin-users/UserEditDialog.vue'
import UserInviteDialog from '../components/admin-users/UserInviteDialog.vue'
import UserKpiCards from '../components/admin-users/UserKpiCards.vue'
import UserRoleDialog from '../components/admin-users/UserRoleDialog.vue'
import UserStatusDialog from '../components/admin-users/UserStatusDialog.vue'
import {
  AdminUserApiError,
  getAdminUserDetail,
  inviteAdminUser,
  listAdminUserAudit,
  listAdminUsers,
  revokeAdminUserSessions,
  triggerAdminUserPasswordReset,
  updateAdminUserData,
  updateAdminUserRole,
  updateAdminUserStatus,
} from '../services/admin-user-api'
import { useAuthStore } from '../stores/auth'
import type {
  AdminUser,
  AdminUserAuditEvent,
  AdminUserDetail,
  AdminUserSummary,
  UserAuditAction,
  UserSortField,
  UserStatusFilter,
} from '../types/admin-user'
import type { UserRole } from '../types/auth'
import {
  buildUsersCsv,
  formatActivitySummary,
  formatPhone,
  formatShortDate,
  formatUserInitials,
  userRoleLabels,
} from './admin-users'

const auth = useAuthStore()
const router = useRouter()

const activeTab = ref<'users' | 'audit'>('users')

// Users directory state
const users = ref<AdminUser[]>([])
const summary = ref<AdminUserSummary | null>(null)
const page = ref(1)
const limit = ref(20)
const total = ref(0)
const totalPages = ref(0)
const loading = ref(true)
const errorMessage = ref('')
const successMessage = ref('')
const searchInput = ref('')
const search = ref('')
const roleFilter = ref<UserRole | ''>('')
const statusFilter = ref<UserStatusFilter>('TODOS')
const sortBy = ref<UserSortField>('criadoEm')

// Audit tab state
const auditEvents = ref<AdminUserAuditEvent[]>([])
const auditLoading = ref(false)
const auditLoaded = ref(false)
const auditError = ref('')
const auditSearchInput = ref('')
const auditSearch = ref('')
const auditActionFilter = ref<UserAuditAction | ''>('')
const auditPage = ref(1)
const auditTotal = ref(0)
const auditTotalPages = ref(0)

// Modals state
const permissionsOpen = ref(false)
const inviteOpen = ref(false)
const roleOpen = ref(false)
const statusOpen = ref(false)
const editOpen = ref(false)
const detailOpen = ref(false)
const selectedUser = ref<AdminUser | null>(null)
const userDetail = ref<AdminUserDetail | null>(null)
const detailLoading = ref(false)
const detailError = ref('')
const modalBusy = ref(false)
const modalError = ref('')
const rowActionBusyId = ref<string | null>(null)

let usersRequestId = 0
let auditRequestId = 0
let detailRequestId = 0
let searchDebounce: ReturnType<typeof setTimeout> | undefined
let auditSearchDebounce: ReturnType<typeof setTimeout> | undefined

const hasActiveFilters = computed(() =>
  Boolean(search.value || roleFilter.value || statusFilter.value !== 'TODOS' || sortBy.value !== 'criadoEm'),
)

const isSelectedSelf = computed(() =>
  Boolean(userDetail.value && auth.user && userDetail.value.id === auth.user.id),
)

async function handleApiFailure(error: unknown, fallback: string, assign: (msg: string) => void): Promise<void> {
  if (error instanceof AdminUserApiError && error.status === 401) {
    auth.logout()
    await router.replace({ name: 'login', query: { returnTo: '/admin/usuarios' } })
    return
  }
  if (error instanceof AdminUserApiError && error.status === 403) {
    await router.replace({ name: 'forbidden' })
    return
  }
  assign(error instanceof Error ? error.message : fallback)
}

async function loadUsers(requestedPage = page.value): Promise<void> {
  if (!auth.token) {
    errorMessage.value = 'Sessão administrativa inválida. Entre novamente.'
    loading.value = false
    return
  }
  const current = ++usersRequestId
  loading.value = true
  errorMessage.value = ''
  try {
    const result = await listAdminUsers(auth.token, {
      search: search.value,
      role: roleFilter.value,
      status: statusFilter.value,
      sortBy: sortBy.value,
      sortDirection: sortBy.value === 'criadoEm' ? 'desc' : 'asc',
      page: requestedPage,
      limit: limit.value,
    })
    if (current !== usersRequestId) return
    users.value = result.users
    summary.value = result.summary
    page.value = result.page
    total.value = result.total
    totalPages.value = result.totalPages
  } catch (error) {
    if (current === usersRequestId) {
      await handleApiFailure(error, 'Não foi possível carregar os usuários.', (msg) => { errorMessage.value = msg })
    }
  } finally {
    if (current === usersRequestId) loading.value = false
  }
}

async function loadAudit(requestedPage = auditPage.value): Promise<void> {
  if (!auth.token) return
  const current = ++auditRequestId
  auditLoading.value = true
  auditError.value = ''
  try {
    const result = await listAdminUserAudit(auth.token, {
      search: auditSearch.value,
      action: auditActionFilter.value,
      page: requestedPage,
      limit: 20,
    })
    if (current !== auditRequestId) return
    auditEvents.value = result.events
    auditPage.value = result.page
    auditTotal.value = result.total
    auditTotalPages.value = result.totalPages
    auditLoaded.value = true
  } catch (error) {
    if (current === auditRequestId) {
      await handleApiFailure(error, 'Não foi possível carregar a auditoria de acesso.', (msg) => { auditError.value = msg })
    }
  } finally {
    if (current === auditRequestId) auditLoading.value = false
  }
}

async function loadDetail(userId: string): Promise<void> {
  if (!auth.token) return
  const current = ++detailRequestId
  detailLoading.value = true
  detailError.value = ''
  userDetail.value = null
  try {
    const detail = await getAdminUserDetail(auth.token, userId)
    if (current !== detailRequestId) return
    userDetail.value = detail
  } catch (error) {
    if (current === detailRequestId) {
      await handleApiFailure(error, 'Não foi possível carregar os detalhes da conta.', (msg) => { detailError.value = msg })
    }
  } finally {
    if (current === detailRequestId) detailLoading.value = false
  }
}

function openDetail(user: AdminUser) {
  selectedUser.value = user
  detailOpen.value = true
  void loadDetail(user.id)
}

function openInvite() {
  modalError.value = ''
  inviteOpen.value = true
}

function openRoleModal(user: AdminUser) {
  selectedUser.value = user
  modalError.value = ''
  roleOpen.value = true
}

function openStatusModal(user: AdminUser) {
  selectedUser.value = user
  modalError.value = ''
  statusOpen.value = true
}

function openEditModal(user: AdminUser) {
  selectedUser.value = user
  modalError.value = ''
  editOpen.value = true
}

async function refreshAfterMutation(message: string, targetUserId?: string): Promise<void> {
  successMessage.value = message
  errorMessage.value = ''
  await loadUsers(page.value)
  if (auditLoaded.value || activeTab.value === 'audit') {
    await loadAudit(auditPage.value)
  }
  if (detailOpen.value && targetUserId && selectedUser.value?.id === targetUserId) {
    await loadDetail(targetUserId)
  }
}

async function submitInvite(payload: {
  name: string
  email: string
  phone: string
  role: UserRole
  reason: string
  currentPassword?: string
}): Promise<void> {
  if (!auth.token || modalBusy.value) return
  modalBusy.value = true
  modalError.value = ''
  try {
    const result = await inviteAdminUser(auth.token, payload)
    inviteOpen.value = false
    page.value = 1
    await refreshAfterMutation(result.message)
  } catch (error) {
    await handleApiFailure(error, 'Não foi possível enviar o convite.', (msg) => { modalError.value = msg })
  } finally {
    modalBusy.value = false
  }
}

async function submitRoleChange(payload: {
  role: UserRole
  reason: string
  currentPassword?: string
}): Promise<void> {
  const target = selectedUser.value
  if (!auth.token || !target || modalBusy.value) return
  modalBusy.value = true
  modalError.value = ''
  try {
    const result = await updateAdminUserRole(auth.token, target.id, payload)
    roleOpen.value = false
    await refreshAfterMutation(result.message, target.id)
  } catch (error) {
    await handleApiFailure(error, 'Não foi possível alterar o papel do usuário.', (msg) => { modalError.value = msg })
  } finally {
    modalBusy.value = false
  }
}

async function submitStatusChange(payload: { active: boolean; reason: string }): Promise<void> {
  const target = selectedUser.value
  if (!auth.token || !target || modalBusy.value) return
  modalBusy.value = true
  modalError.value = ''
  try {
    const result = await updateAdminUserStatus(auth.token, target.id, payload)
    statusOpen.value = false
    await refreshAfterMutation(result.message, target.id)
  } catch (error) {
    await handleApiFailure(error, 'Não foi possível atualizar o status da conta.', (msg) => { modalError.value = msg })
  } finally {
    modalBusy.value = false
  }
}

async function submitEditUser(payload: { name: string; phone: string; reason: string }): Promise<void> {
  const target = selectedUser.value
  if (!auth.token || !target || modalBusy.value) return
  modalBusy.value = true
  modalError.value = ''
  try {
    const result = await updateAdminUserData(auth.token, target.id, payload)
    if (target.id === auth.user?.id && auth.user) {
      auth.user.name = payload.name.trim()
    }
    editOpen.value = false
    await refreshAfterMutation(result.message, target.id)
  } catch (error) {
    await handleApiFailure(error, 'Não foi possível atualizar os dados do usuário.', (msg) => { modalError.value = msg })
  } finally {
    modalBusy.value = false
  }
}

async function handleRevokeSessions(user: AdminUser): Promise<void> {
  if (!auth.token || rowActionBusyId.value) return
  rowActionBusyId.value = user.id
  errorMessage.value = ''
  successMessage.value = ''
  try {
    const result = await revokeAdminUserSessions(auth.token, user.id)
    await refreshAfterMutation(result.message, user.id)
  } catch (error) {
    await handleApiFailure(error, 'Não foi possível revogar as sessões do usuário.', (msg) => { errorMessage.value = msg })
  } finally {
    rowActionBusyId.value = null
  }
}

async function handleResetPassword(user: AdminUser): Promise<void> {
  if (!auth.token || rowActionBusyId.value) return
  rowActionBusyId.value = user.id
  errorMessage.value = ''
  successMessage.value = ''
  try {
    const message = await triggerAdminUserPasswordReset(auth.token, user.id)
    await refreshAfterMutation(message, user.id)
  } catch (error) {
    await handleApiFailure(error, 'Não foi possível enviar o link de redefinição.', (msg) => { errorMessage.value = msg })
  } finally {
    rowActionBusyId.value = null
  }
}

function exportCsv() {
  if (users.value.length === 0) return
  const csv = buildUsersCsv(users.value)
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `usuarios-conecta-sertao-${new Date().toISOString().slice(0, 10)}.csv`
  link.click()
  URL.revokeObjectURL(url)
}

function selectRoleFilter(role: UserRole | '') {
  roleFilter.value = role
  if (role === '') {
    statusFilter.value = 'TODOS'
  } else if (statusFilter.value === 'TODOS') {
    statusFilter.value = 'ATIVOS'
  }
}

function resetFilters() {
  searchInput.value = ''
  search.value = ''
  roleFilter.value = ''
  statusFilter.value = 'TODOS'
  sortBy.value = 'criadoEm'
  page.value = 1
  void loadUsers(1)
}

function changePageSize() {
  page.value = 1
  void loadUsers(1)
}

function refreshActiveTab() {
  if (activeTab.value === 'users') void loadUsers(page.value)
  else void loadAudit(auditPage.value)
}

watch(searchInput, (value) => {
  if (searchDebounce) clearTimeout(searchDebounce)
  searchDebounce = setTimeout(() => {
    search.value = value.trim()
    page.value = 1
    void loadUsers(1)
  }, 300)
})

watch([roleFilter, statusFilter, sortBy], () => {
  page.value = 1
  void loadUsers(1)
})

watch(auditSearchInput, (value) => {
  if (auditSearchDebounce) clearTimeout(auditSearchDebounce)
  auditSearchDebounce = setTimeout(() => {
    auditSearch.value = value.trim()
    auditPage.value = 1
    void loadAudit(1)
  }, 300)
})

watch(auditActionFilter, () => {
  auditPage.value = 1
  void loadAudit(1)
})

watch(activeTab, (tab) => {
  if (tab === 'audit' && !auditLoaded.value) {
    void loadAudit(1)
  }
})

onMounted(() => {
  void loadUsers(1)
})

onBeforeUnmount(() => {
  if (searchDebounce) clearTimeout(searchDebounce)
  if (auditSearchDebounce) clearTimeout(auditSearchDebounce)
  usersRequestId += 1
  auditRequestId += 1
  detailRequestId += 1
})
</script>

<template>
  <q-page class="campaign-page admin-page">
    <header class="admin-page-heading">
      <div class="admin-heading-copy">
        <div class="campaign-eyebrow">
          <q-icon name="manage_accounts" aria-hidden="true" />
          Módulo Administrativo
        </div>
        <h1 class="admin-heading">Usuários e Controle de Acesso</h1>
        <p>Gerencie papéis, convites de equipe, status das contas, sessões ativas e a trilha de auditoria do Conecta Sertão.</p>
      </div>
      <div class="admin-heading-actions">
        <q-btn
          unelevated
          no-caps
          icon="shield"
          label="Permissões"
          class="admin-secondary-action"
          @click="permissionsOpen = true"
        />
        <q-btn
          v-if="activeTab === 'users'"
          unelevated
          no-caps
          icon="download"
          label="Exportar CSV"
          class="admin-secondary-action"
          :disable="loading || users.length === 0"
          @click="exportCsv"
        />
        <q-btn
          unelevated
          no-caps
          icon="refresh"
          label="Atualizar"
          class="admin-secondary-action"
          :loading="activeTab === 'users' ? loading : auditLoading"
          @click="refreshActiveTab"
        />
        <q-btn
          data-cy="users-invite-btn"
          unelevated
          no-caps
          color="secondary"
          icon="person_add"
          label="Convidar Usuário"
          @click="openInvite"
        />
      </div>
    </header>

    <q-banner v-if="errorMessage" rounded class="bg-red-1 text-negative q-mb-md" role="alert" aria-live="assertive">
      {{ errorMessage }}
    </q-banner>
    <q-banner v-if="successMessage" rounded class="bg-green-1 text-positive q-mb-md" role="status" aria-live="polite">
      {{ successMessage }}
    </q-banner>

    <UserKpiCards :summary="summary" :loading="loading" />

    <div class="section-tabs" role="tablist" aria-label="Visões da gestão de usuários">
      <button
        type="button"
        role="tab"
        data-cy="users-tab-directory"
        :aria-selected="activeTab === 'users'"
        :class="{ active: activeTab === 'users' }"
        @click="activeTab = 'users'"
      >
        <q-icon name="people" size="1.15rem" aria-hidden="true" />
        Diretório de Usuários
      </button>
      <button
        type="button"
        role="tab"
        data-cy="users-tab-audit"
        :aria-selected="activeTab === 'audit'"
        :class="{ active: activeTab === 'audit' }"
        @click="activeTab = 'audit'"
      >
        <q-icon name="history" size="1.15rem" aria-hidden="true" />
        Auditoria de Acesso
      </button>
    </div>

    <section v-if="activeTab === 'users'" class="admin-list-section" aria-label="Usuários cadastrados">
      <div class="admin-controls campaign-surface">
        <label class="admin-search">
          <q-icon name="search" size="1.25rem" aria-hidden="true" />
          <input
            v-model="searchInput"
            data-cy="users-search"
            type="search"
            aria-label="Buscar usuários por nome, e-mail ou telefone"
            placeholder="Buscar por nome, e-mail ou telefone..."
          />
        </label>

        <div class="admin-filters" role="group" aria-label="Filtrar usuários por papel">
          <button
            type="button"
            :class="{ active: roleFilter === '' }"
            :aria-pressed="roleFilter === ''"
            @click="selectRoleFilter('')"
          >
            Todos ({{ summary?.total ?? 0 }})
          </button>
          <button
            type="button"
            :class="{ active: roleFilter === 'ADMINISTRADOR' }"
            :aria-pressed="roleFilter === 'ADMINISTRADOR'"
            @click="selectRoleFilter('ADMINISTRADOR')"
          >
            Admins ({{ summary?.byRole.ADMINISTRADOR ?? 0 }})
          </button>
          <button
            type="button"
            :class="{ active: roleFilter === 'VOLUNTARIO' }"
            :aria-pressed="roleFilter === 'VOLUNTARIO'"
            @click="selectRoleFilter('VOLUNTARIO')"
          >
            Voluntários ({{ summary?.byRole.VOLUNTARIO ?? 0 }})
          </button>
          <button
            type="button"
            :class="{ active: roleFilter === 'DOADOR' }"
            :aria-pressed="roleFilter === 'DOADOR'"
            @click="selectRoleFilter('DOADOR')"
          >
            Doadores ({{ summary?.byRole.DOADOR ?? 0 }})
          </button>
        </div>

        <div class="extra-filters">
          <select v-model="statusFilter" aria-label="Filtrar por status da conta">
            <option value="TODOS">Todos os status</option>
            <option value="ATIVOS">Contas ativas</option>
            <option value="DESATIVADOS">Desativadas</option>
          </select>

          <select v-model="sortBy" aria-label="Ordenar usuários">
            <option value="criadoEm">Mais recentes</option>
            <option value="nome">Nome (A–Z)</option>
            <option value="papel">Papel</option>
          </select>

          <button v-if="hasActiveFilters" type="button" class="clear-filters" @click="resetFilters">
            Limpar
          </button>
        </div>
      </div>

      <div class="admin-table-shell campaign-surface">
        <div v-if="loading" class="admin-table-state" role="status">
          <q-spinner color="primary" size="2.5rem" aria-label="Carregando usuários" />
        </div>
        <div v-else-if="users.length === 0" class="admin-table-state" role="status">
          {{ hasActiveFilters ? 'Nenhum usuário corresponde aos filtros selecionados.' : 'Nenhum usuário cadastrado.' }}
        </div>
        <div v-else class="admin-table-scroll">
          <table class="admin-table">
            <caption class="sr-only">Usuários cadastrados na página {{ page }}</caption>
            <thead>
              <tr>
                <th scope="col">Usuário & Contato</th>
                <th scope="col">Papel</th>
                <th scope="col">Status</th>
                <th scope="col">Cadastro & Atividade</th>
                <th scope="col">Ações</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="user in users" :key="user.id" :data-cy="`user-row-${user.email}`" :class="{ 'row-inactive': !user.active }">
                <td>
                  <div class="table-user">
                    <div class="table-avatar" :class="`avatar-${user.role.toLowerCase()}`" aria-hidden="true">
                      {{ formatUserInitials(user.name) }}
                    </div>
                    <div class="table-user-copy">
                      <div class="user-title-row">
                        <strong>{{ user.name }}</strong>
                        <span v-if="user.id === auth.user?.id" class="self-badge">Você</span>
                        <span v-if="user.hasPendingPasswordReset" class="pending-badge">Ativação / senha pendente</span>
                        <span v-if="user.hasPendingEmail" class="pending-badge">E-mail pendente</span>
                      </div>
                      <small>{{ user.email }}<span v-if="user.phone"> · {{ formatPhone(user.phone) }}</span></small>
                    </div>
                  </div>
                </td>
                <td>
                  <span class="table-pill" :class="`role-${user.role.toLowerCase()}`">
                    <span />
                    {{ userRoleLabels[user.role] }}
                  </span>
                </td>
                <td>
                  <span class="table-pill" :class="user.active ? 'status-active' : 'status-inactive'">
                    <span />
                    {{ user.active ? 'Ativa' : 'Desativada' }}
                  </span>
                  <small v-if="user.deactivatedAt" class="sub-meta">
                    Desde {{ formatShortDate(user.deactivatedAt) }}
                  </small>
                </td>
                <td>
                  <div class="table-activity">
                    <span>{{ formatShortDate(user.createdAt) }}</span>
                    <small>{{ formatActivitySummary(user.counts) }}</small>
                  </div>
                </td>
                <td>
                  <div class="table-actions">
                    <q-btn
                      flat
                      round
                      icon="visibility"
                      :aria-label="`Ver detalhes de ${user.name}`"
                      @click="openDetail(user)"
                    />
                    <q-btn
                      flat
                      round
                      icon="admin_panel_settings"
                      :aria-label="`Alterar papel de ${user.name}`"
                      :disable="user.id === auth.user?.id || !user.active"
                      @click="openRoleModal(user)"
                    />
                    <q-btn
                      flat
                      round
                      icon="more_vert"
                      :loading="rowActionBusyId === user.id"
                      :aria-label="`Mais ações para ${user.name}`"
                    >
                      <q-menu>
                        <q-list style="min-width: 220px">
                          <q-item clickable v-close-popup @click="openDetail(user)">
                            <q-item-section avatar><q-icon name="visibility" /></q-item-section>
                            <q-item-section>Detalhes e histórico</q-item-section>
                          </q-item>
                          <q-item clickable v-close-popup @click="openEditModal(user)">
                            <q-item-section avatar><q-icon name="edit" /></q-item-section>
                            <q-item-section>Editar nome / telefone</q-item-section>
                          </q-item>
                          <q-item
                            v-if="user.id !== auth.user?.id && user.active"
                            clickable
                            v-close-popup
                            @click="openRoleModal(user)"
                          >
                            <q-item-section avatar><q-icon name="admin_panel_settings" /></q-item-section>
                            <q-item-section>Alterar papel</q-item-section>
                          </q-item>
                          <q-item
                            v-if="user.id !== auth.user?.id && user.active"
                            clickable
                            v-close-popup
                            :disable="Boolean(rowActionBusyId)"
                            @click="handleRevokeSessions(user)"
                          >
                            <q-item-section avatar><q-icon name="logout" /></q-item-section>
                            <q-item-section>Revogar sessões ativas</q-item-section>
                          </q-item>
                          <q-item
                            v-if="user.active"
                            clickable
                            v-close-popup
                            :disable="Boolean(rowActionBusyId)"
                            @click="handleResetPassword(user)"
                          >
                            <q-item-section avatar><q-icon name="lock_reset" /></q-item-section>
                            <q-item-section>Enviar redefinição de senha</q-item-section>
                          </q-item>
                          <q-separator v-if="user.id !== auth.user?.id" />
                          <q-item
                            v-if="user.id !== auth.user?.id"
                            clickable
                            v-close-popup
                            :class="user.active ? 'text-negative' : 'text-positive'"
                            @click="openStatusModal(user)"
                          >
                            <q-item-section avatar>
                              <q-icon :name="user.active ? 'person_off' : 'how_to_reg'" />
                            </q-item-section>
                            <q-item-section>
                              {{ user.active ? 'Desativar conta' : 'Reativar conta' }}
                            </q-item-section>
                          </q-item>
                        </q-list>
                      </q-menu>
                    </q-btn>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div v-if="!loading && total > 0" class="admin-table-footer">
          <div>
            Exibindo {{ (page - 1) * limit + 1 }} a {{ Math.min(page * limit, total) }} de {{ total }}
            {{ total === 1 ? 'usuário' : 'usuários' }}
          </div>
          <div class="admin-table-footer-actions">
            <label>
              Mostrar:
              <select v-model.number="limit" aria-label="Usuários por página" @change="changePageSize">
                <option :value="10">10 por página</option>
                <option :value="20">20 por página</option>
                <option :value="50">50 por página</option>
              </select>
            </label>
            <AppPagination
              :page="page"
              :total-pages="totalPages"
              aria-label="Paginação dos usuários"
              @update:page="loadUsers"
            />
          </div>
        </div>
      </div>
    </section>

    <UserAuditTab
      v-else
      :events="auditEvents"
      :loading="auditLoading"
      :error="auditError"
      :search="auditSearchInput"
      :action-filter="auditActionFilter"
      :page="auditPage"
      :total="auditTotal"
      :total-pages="auditTotalPages"
      @update:search="auditSearchInput = $event"
      @update:action-filter="auditActionFilter = $event"
      @update:page="loadAudit"
      @retry="loadAudit(auditPage)"
    />

    <UserInviteDialog
      v-model="inviteOpen"
      :busy="modalBusy"
      :error="modalError"
      @submit="submitInvite"
    />

    <UserRoleDialog
      v-model="roleOpen"
      :user="selectedUser"
      :busy="modalBusy"
      :error="modalError"
      @submit="submitRoleChange"
    />

    <UserStatusDialog
      v-model="statusOpen"
      :user="selectedUser"
      :busy="modalBusy"
      :error="modalError"
      @submit="submitStatusChange"
    />

    <UserEditDialog
      v-model="editOpen"
      :user="selectedUser"
      :busy="modalBusy"
      :error="modalError"
      @submit="submitEditUser"
    />

    <UserDetailDialog
      v-model="detailOpen"
      :detail="userDetail"
      :loading="detailLoading"
      :error="detailError"
      :is-self="isSelectedSelf"
      :action-busy="Boolean(rowActionBusyId)"
      @retry="selectedUser && loadDetail(selectedUser.id)"
      @edit="selectedUser && openEditModal(selectedUser)"
      @change-role="selectedUser && openRoleModal(selectedUser)"
      @toggle-status="selectedUser && openStatusModal(selectedUser)"
      @revoke-sessions="selectedUser && handleRevokeSessions(selectedUser)"
      @reset-password="selectedUser && handleResetPassword(selectedUser)"
    />

    <RolePermissionsDialog v-model="permissionsOpen" />
  </q-page>
</template>

<style scoped>
.admin-page-heading {
  display: flex;
  align-items: end;
  justify-content: space-between;
  gap: 24px;
  margin-bottom: 24px;
}

.admin-heading-copy {
  max-width: 680px;
}

.admin-heading {
  margin: 8px 0;
  font-size: clamp(28px, 3vw, 40px);
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: -0.02em;
}

.admin-heading-copy p {
  margin: 0;
  color: var(--campaign-muted);
  font-size: 16px;
  line-height: 24px;
}

.admin-heading-actions {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  gap: 10px;
}

.admin-heading-actions .q-btn {
  min-height: 48px;
  padding: 0 18px;
  border-radius: 12px;
}

.admin-secondary-action {
  background: #fff;
  color: var(--campaign-text);
  box-shadow: 0 2px 8px rgb(0 0 0 / 5%);
}

.section-tabs {
  display: inline-flex;
  gap: 6px;
  padding: 6px;
  margin-bottom: 16px;
  border-radius: 12px;
  background: #e6eeff;
}

.section-tabs button {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 42px;
  padding: 0 16px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--campaign-muted);
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}

.section-tabs button.active {
  background: #fff;
  color: var(--q-primary);
  box-shadow: 0 2px 6px rgb(0 40 142 / 10%);
}

.admin-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
  padding: 10px;
  border: 0;
  border-radius: 16px;
  box-shadow: 0 2px 8px rgb(0 0 0 / 5%);
}

.admin-search {
  display: flex;
  width: min(100%, 360px);
  min-height: 44px;
  flex: 1 1 240px;
  align-items: center;
  gap: 10px;
  padding: 0 12px;
  border-radius: 8px;
  background: var(--campaign-surface);
  color: var(--campaign-muted);
}

.admin-search input {
  width: 100%;
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--campaign-text);
  font: inherit;
  font-size: 14px;
}

.admin-search:focus-within {
  outline: 2px solid var(--q-primary);
}

.admin-filters {
  display: flex;
  min-width: 0;
  gap: 4px;
  overflow-x: auto;
  scrollbar-width: none;
}

.admin-filters::-webkit-scrollbar {
  display: none;
}

.admin-filters button {
  min-height: 40px;
  flex: none;
  padding: 0 12px;
  border: 0;
  border-radius: 8px;
  background: var(--campaign-surface);
  color: var(--campaign-muted);
  font: inherit;
  font-size: 14px;
  white-space: nowrap;
  cursor: pointer;
}

.admin-filters button.active {
  background: var(--q-primary);
  color: #fff;
  font-weight: 600;
}

.extra-filters {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.extra-filters select {
  min-height: 40px;
  padding: 0 10px;
  border: 0;
  border-radius: 8px;
  background: var(--campaign-surface);
  color: var(--campaign-text);
  font: inherit;
  font-size: 13px;
}

.clear-filters {
  min-height: 40px;
  padding: 0 12px;
  border: 0;
  border-radius: 8px;
  background: #ffdad6;
  color: #93000a;
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}

.admin-table-shell {
  overflow: hidden;
  border: 0;
  border-radius: 16px;
  box-shadow: 0 2px 8px rgb(0 0 0 / 5%);
}

.admin-table-state {
  display: grid;
  min-height: 180px;
  place-items: center;
  padding: 24px;
  color: var(--campaign-muted);
}

.admin-table-scroll {
  overflow-x: auto;
}

.admin-table {
  width: 100%;
  min-width: 900px;
  border-collapse: collapse;
  text-align: left;
}

.admin-table th {
  padding: 16px;
  background: var(--campaign-surface-low);
  color: var(--campaign-muted);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  white-space: nowrap;
}

.admin-table td {
  padding: 20px 16px;
  border-bottom: 1px solid #eff4ff;
  vertical-align: middle;
}

.admin-table tbody tr:hover {
  background: var(--campaign-surface);
}

.admin-table tbody tr.row-inactive {
  opacity: 0.78;
}

.admin-table th:first-child,
.admin-table td:first-child {
  min-width: 300px;
  padding-left: 24px;
}

.table-user {
  display: flex;
  align-items: center;
  gap: 12px;
}

.table-avatar {
  display: grid;
  width: 46px;
  height: 46px;
  flex: none;
  place-items: center;
  border-radius: 12px;
  font-size: 15px;
  font-weight: 700;
}

.avatar-administrador { background: #dee9fc; color: var(--q-primary); }
.avatar-voluntario { background: #fff0dc; color: #9d4300; }
.avatar-doador { background: #eff4ff; color: var(--campaign-muted); }

.table-user-copy {
  min-width: 0;
}

.user-title-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}

.table-user-copy strong {
  font-size: 15px;
  font-weight: 600;
  line-height: 22px;
}

.table-user-copy small {
  display: block;
  margin-top: 2px;
  color: var(--campaign-muted);
  font-size: 12px;
}

.self-badge {
  padding: 2px 8px;
  border-radius: 999px;
  background: #e6eeff;
  color: var(--q-primary);
  font-size: 11px;
  font-weight: 700;
}

.pending-badge {
  padding: 2px 8px;
  border-radius: 999px;
  background: #fef3c7;
  color: #92400e;
  font-size: 11px;
  font-weight: 600;
}

.table-pill {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 6px 12px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
}

.table-pill > span {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: currentColor;
}

.role-administrador { background: #dee9fc; color: var(--q-primary); }
.role-voluntario { background: #fff0dc; color: #783200; }
.role-doador { background: #eff4ff; color: var(--campaign-muted); }
.status-active { background: #d1fae5; color: #047857; }
.status-inactive { background: #ffdad6; color: #93000a; }

.sub-meta {
  display: block;
  margin-top: 4px;
  color: var(--campaign-muted);
  font-size: 11px;
}

.table-activity span {
  display: block;
  font-size: 14px;
}

.table-activity small {
  display: block;
  margin-top: 2px;
  color: var(--campaign-muted);
  font-size: 12px;
}

.table-actions {
  display: flex;
  justify-content: flex-end;
  gap: 4px;
}

.table-actions .q-btn {
  width: 40px;
  min-height: 40px;
  border-radius: 8px;
}

.admin-table-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 12px 16px;
  background: var(--campaign-surface-low);
  color: var(--campaign-muted);
  font-size: 14px;
}

.admin-table-footer-actions {
  display: flex;
  align-items: center;
  gap: 16px;
}

.admin-table-footer-actions label {
  display: flex;
  align-items: center;
  gap: 6px;
  white-space: nowrap;
}

.admin-table-footer-actions select {
  min-height: 36px;
  padding: 0 8px;
  border: 0;
  border-radius: 8px;
  background: #fff;
  color: var(--campaign-text);
  font: inherit;
  font-size: 12px;
}

.admin-table-footer-actions :deep(.app-pagination) {
  margin-top: 0;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
}

@media (max-width: 1150px) {
  .admin-page-heading {
    flex-wrap: wrap;
  }

  .admin-search {
    max-width: none;
    flex-basis: 100%;
  }
}

@media (max-width: 760px) {
  .admin-table-footer,
  .admin-table-footer-actions {
    flex-direction: column;
    align-items: stretch;
  }
}
</style>
