<script setup lang="ts">
import AppPagination from '../AppPagination.vue'
import type { AdminUserAuditEvent, UserAuditAction } from '../../types/admin-user'
import { userAuditActions } from '../../types/admin-user'
import { auditActionMeta, formatAuditDetails, formatDateTime } from '../../views/admin-users'

defineProps<{
  events: AdminUserAuditEvent[]
  loading: boolean
  error: string
  search: string
  actionFilter: UserAuditAction | ''
  page: number
  total: number
  totalPages: number
}>()

const emit = defineEmits<{
  'update:search': [value: string]
  'update:actionFilter': [value: UserAuditAction | '']
  'update:page': [page: number]
  retry: []
}>()

const actionOptions: Array<{ label: string; value: UserAuditAction | '' }> = [
  { label: 'Todas as ações', value: '' },
  ...userAuditActions.map((action) => ({ label: auditActionMeta[action].label, value: action })),
]
</script>

<template>
  <section class="audit-panel" aria-label="Trilha de auditoria de usuários e acesso">
    <div class="audit-controls campaign-surface">
      <label class="audit-search">
        <q-icon name="search" size="1.25rem" aria-hidden="true" />
        <input
          :value="search"
          type="search"
          aria-label="Buscar auditoria por usuário, administrador ou motivo"
          placeholder="Buscar por usuário, administrador ou motivo..."
          @input="emit('update:search', ($event.target as HTMLInputElement).value)"
        />
      </label>

      <label class="audit-select-wrap">
        <span class="sr-only">Filtrar por tipo de ação</span>
        <select
          :value="actionFilter"
          aria-label="Filtrar por tipo de ação"
          @change="emit('update:actionFilter', ($event.target as HTMLSelectElement).value as UserAuditAction | '')"
        >
          <option v-for="option in actionOptions" :key="option.value" :value="option.value">
            {{ option.label }}
          </option>
        </select>
      </label>
    </div>

    <q-banner v-if="error" rounded class="bg-red-1 text-negative q-mb-md" role="alert">
      {{ error }}
      <q-btn flat dense no-caps label="Tentar novamente" class="q-ml-sm" @click="emit('retry')" />
    </q-banner>

    <div class="audit-table-shell campaign-surface">
      <div v-if="loading" class="audit-state" role="status">
        <q-spinner color="primary" size="2.25rem" aria-label="Carregando auditoria de acesso" />
      </div>
      <div v-else-if="events.length === 0" class="audit-state" role="status">
        Nenhum evento de auditoria encontrado para os filtros aplicados.
      </div>
      <div v-else class="audit-table-scroll">
        <table class="audit-table">
          <caption class="sr-only">Eventos de auditoria de usuários e controle de acesso</caption>
          <thead>
            <tr>
              <th scope="col">Data / Hora</th>
              <th scope="col">Ação</th>
              <th scope="col">Usuário Alvo</th>
              <th scope="col">Administrador</th>
              <th scope="col">Detalhes & Motivo</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="event in events" :key="event.id">
              <td class="nowrap">{{ formatDateTime(event.createdAt) }}</td>
              <td>
                <span class="audit-badge" :class="`tone-${auditActionMeta[event.action].tone}`">
                  <q-icon :name="auditActionMeta[event.action].icon" size="0.95rem" aria-hidden="true" />
                  {{ auditActionMeta[event.action].label }}
                </span>
              </td>
              <td>
                <strong>{{ event.targetUser.name }}</strong>
                <small>{{ event.targetUser.email }}</small>
              </td>
              <td>
                <strong>{{ event.administrator.name }}</strong>
                <small>{{ event.administrator.email }}</small>
              </td>
              <td>
                <span>{{ formatAuditDetails(event) }}</span>
                <small v-if="event.reason" class="reason-line">Motivo: {{ event.reason }}</small>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div v-if="!loading && total > 0" class="audit-footer">
        <span>{{ total }} {{ total === 1 ? 'registro de auditoria' : 'registros de auditoria' }}</span>
        <AppPagination
          :page="page"
          :total-pages="totalPages"
          aria-label="Paginação da auditoria de acesso"
          @update:page="emit('update:page', $event)"
        />
      </div>
    </div>
  </section>
</template>

<style scoped>
.audit-controls {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
  padding: 10px;
  border: 0;
  border-radius: 16px;
  box-shadow: 0 2px 8px rgb(0 0 0 / 5%);
}

.audit-search {
  display: flex;
  flex: 1 1 280px;
  min-height: 44px;
  align-items: center;
  gap: 10px;
  padding: 0 12px;
  border-radius: 8px;
  background: var(--campaign-surface);
  color: var(--campaign-muted);
}

.audit-search input {
  width: 100%;
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--campaign-text);
  font: inherit;
  font-size: 14px;
}

.audit-search:focus-within {
  outline: 2px solid var(--q-primary);
}

.audit-select-wrap select {
  min-height: 44px;
  padding: 0 12px;
  border: 0;
  border-radius: 8px;
  background: var(--campaign-surface);
  color: var(--campaign-text);
  font: inherit;
  font-size: 14px;
}

.audit-table-shell {
  overflow: hidden;
  border: 0;
  border-radius: 16px;
  box-shadow: 0 2px 8px rgb(0 0 0 / 5%);
}

.audit-state {
  display: grid;
  min-height: 180px;
  place-items: center;
  padding: 24px;
  color: var(--campaign-muted);
}

.audit-table-scroll {
  overflow-x: auto;
}

.audit-table {
  width: 100%;
  min-width: 860px;
  border-collapse: collapse;
  text-align: left;
}

.audit-table th {
  padding: 16px;
  background: var(--campaign-surface-low);
  color: var(--campaign-muted);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  white-space: nowrap;
}

.audit-table td {
  padding: 18px 16px;
  border-bottom: 1px solid #eff4ff;
  vertical-align: middle;
  font-size: 14px;
}

.audit-table td strong {
  display: block;
  font-weight: 600;
}

.audit-table td small {
  display: block;
  margin-top: 2px;
  color: var(--campaign-muted);
  font-size: 12px;
}

.nowrap {
  white-space: nowrap;
}

.audit-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
}

.tone-primary { background: #dee9fc; color: var(--q-primary); }
.tone-warning { background: #fff0dc; color: #783200; }
.tone-danger { background: #ffdad6; color: #93000a; }
.tone-positive { background: #d1fae5; color: #047857; }

.reason-line {
  font-style: italic;
}

.audit-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 12px 16px;
  background: var(--campaign-surface-low);
  color: var(--campaign-muted);
  font-size: 14px;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
}

@media (max-width: 760px) {
  .audit-controls {
    flex-wrap: wrap;
  }

  .audit-select-wrap,
  .audit-select-wrap select {
    width: 100%;
  }

  .audit-footer {
    flex-direction: column;
    align-items: stretch;
  }
}
</style>
