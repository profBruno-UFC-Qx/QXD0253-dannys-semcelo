<script setup lang="ts">
import type { AdminUserDetail } from '../../types/admin-user'
import {
  auditActionMeta,
  formatAuditDetails,
  formatDateTime,
  formatPhone,
  formatShortDate,
  formatUserInitials,
  userRoleLabels,
} from '../../views/admin-users'

defineProps<{
  modelValue: boolean
  detail: AdminUserDetail | null
  loading: boolean
  error: string
  isSelf: boolean
  actionBusy: boolean
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  retry: []
  edit: []
  changeRole: []
  toggleStatus: []
  revokeSessions: []
  resetPassword: []
}>()
</script>

<template>
  <q-dialog :model-value="modelValue" @update:model-value="emit('update:modelValue', $event)">
    <q-card class="detail-modal">
      <q-card-section class="detail-top">
        <h2>Detalhes da conta e histórico</h2>
        <q-btn flat round icon="close" aria-label="Fechar detalhes" @click="emit('update:modelValue', false)" />
      </q-card-section>

      <q-separator />

      <q-card-section v-if="loading" class="detail-state" role="status">
        <q-spinner color="primary" size="2.25rem" aria-label="Carregando detalhes do usuário" />
      </q-card-section>

      <q-card-section v-else-if="error" class="detail-state" role="alert">
        <p class="text-negative">{{ error }}</p>
        <q-btn flat color="primary" no-caps label="Tentar novamente" @click="emit('retry')" />
      </q-card-section>

      <q-card-section v-else-if="detail" class="detail-body">
        <div class="profile-hero">
          <div class="avatar-badge" :class="`avatar-${detail.role.toLowerCase()}`">
            {{ formatUserInitials(detail.name) }}
          </div>
          <div class="profile-meta">
            <div class="profile-name-row">
              <strong>{{ detail.name }}</strong>
              <span v-if="isSelf" class="self-tag">Você</span>
            </div>
            <span>{{ detail.email }}</span>
            <div class="pill-row">
              <span class="role-pill" :class="`role-${detail.role.toLowerCase()}`">
                <span />
                {{ userRoleLabels[detail.role] }}
              </span>
              <span class="status-pill" :class="detail.active ? 'status-active' : 'status-inactive'">
                <span />
                {{ detail.active ? 'Conta ativa' : 'Desativada' }}
              </span>
              <span v-if="detail.pendingEmail" class="pending-pill">
                E-mail pendente: {{ detail.pendingEmail }}
              </span>
              <span v-if="detail.hasPendingPasswordReset" class="pending-pill">
                Link de senha pendente
              </span>
            </div>
          </div>
        </div>

        <div class="stats-grid">
          <div class="stat-box">
            <span>Doações</span>
            <strong>{{ detail.counts.donations }}</strong>
          </div>
          <div class="stat-box">
            <span>Mov. de Estoque</span>
            <strong>{{ detail.counts.inventoryMovements }}</strong>
          </div>
          <div class="stat-box">
            <span>Campanhas</span>
            <strong>{{ detail.counts.campaigns }}</strong>
          </div>
        </div>

        <div class="info-grid">
          <div>
            <small>Telefone</small>
            <p>{{ formatPhone(detail.phone) }}</p>
          </div>
          <div>
            <small>Cadastrado em</small>
            <p>{{ formatShortDate(detail.createdAt) }}</p>
          </div>
          <div v-if="detail.deactivatedAt">
            <small>Desativado em</small>
            <p>{{ formatDateTime(detail.deactivatedAt) }}</p>
          </div>
          <div>
            <small>Notificações</small>
            <p>{{ detail.notificationsEnabled ? 'Ativas' : 'Desativadas' }}</p>
          </div>
          <div class="info-wide">
            <small>Endereço cadastrado</small>
            <p v-if="detail.address">
              {{ detail.address.street }}<span v-if="detail.address.number">, {{ detail.address.number }}</span>
              <span v-if="detail.address.complement"> · {{ detail.address.complement }}</span>
              — {{ detail.address.district }}, {{ detail.address.city }}/{{ detail.address.state }}
            </p>
            <p v-else>Nenhum endereço cadastrado.</p>
          </div>
        </div>

        <div class="quick-actions">
          <q-btn outline no-caps color="primary" icon="edit" label="Editar dados" :disable="actionBusy" @click="emit('edit')" />
          <q-btn
            v-if="!isSelf && detail.active"
            outline
            no-caps
            color="primary"
            icon="admin_panel_settings"
            label="Alterar papel"
            :disable="actionBusy"
            @click="emit('changeRole')"
          />
          <q-btn
            v-if="!isSelf && detail.active"
            outline
            no-caps
            color="orange-10"
            icon="logout"
            label="Revogar sessões"
            :loading="actionBusy"
            :disable="actionBusy"
            @click="emit('revokeSessions')"
          />
          <q-btn
            v-if="detail.active"
            outline
            no-caps
            color="primary"
            icon="lock_reset"
            label="Enviar redefinição"
            :loading="actionBusy"
            :disable="actionBusy"
            @click="emit('resetPassword')"
          />
          <q-btn
            v-if="!isSelf"
            outline
            no-caps
            :color="detail.active ? 'negative' : 'positive'"
            :icon="detail.active ? 'person_off' : 'how_to_reg'"
            :label="detail.active ? 'Desativar conta' : 'Reativar conta'"
            :disable="actionBusy"
            @click="emit('toggleStatus')"
          />
        </div>

        <section class="audit-section" aria-label="Histórico administrativo desta conta">
          <h3>Histórico administrativo recente</h3>
          <p v-if="detail.recentAudit.length === 0" class="audit-empty">
            Nenhuma alteração administrativa registrada para esta conta.
          </p>
          <ul v-else class="audit-list">
            <li v-for="event in detail.recentAudit" :key="event.id">
              <div class="audit-icon" :class="`tone-${auditActionMeta[event.action].tone}`">
                <q-icon :name="auditActionMeta[event.action].icon" size="1rem" aria-hidden="true" />
              </div>
              <div class="audit-copy">
                <div class="audit-row">
                  <strong>{{ auditActionMeta[event.action].label }}</strong>
                  <small>{{ formatDateTime(event.createdAt) }}</small>
                </div>
                <p>{{ formatAuditDetails(event) }} · por {{ event.administrator.name }}</p>
                <small v-if="event.reason" class="audit-reason">Motivo: {{ event.reason }}</small>
              </div>
            </li>
          </ul>
        </section>
      </q-card-section>

      <q-card-actions align="right" class="detail-footer">
        <q-btn flat no-caps label="Fechar" @click="emit('update:modelValue', false)" />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<style scoped>
.detail-modal {
  width: min(44rem, 96vw);
  max-height: 92vh;
  border-radius: 16px;
}

.detail-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.detail-top h2 {
  margin: 0;
  font-size: 20px;
  font-weight: 600;
}

.detail-state {
  display: grid;
  min-height: 200px;
  place-items: center;
  gap: 8px;
}

.detail-body {
  display: flex;
  flex-direction: column;
  gap: 20px;
  max-height: 70vh;
  overflow-y: auto;
}

.profile-hero {
  display: flex;
  align-items: flex-start;
  gap: 16px;
}

.avatar-badge {
  display: grid;
  width: 56px;
  height: 56px;
  flex: none;
  place-items: center;
  border-radius: 14px;
  font-size: 18px;
  font-weight: 700;
}

.avatar-administrador { background: #dee9fc; color: var(--q-primary); }
.avatar-voluntario { background: #fff0dc; color: #9d4300; }
.avatar-doador { background: #eff4ff; color: #444653; }

.profile-meta {
  min-width: 0;
  flex: 1;
}

.profile-name-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.profile-name-row strong {
  font-size: 18px;
  font-weight: 700;
}

.self-tag {
  padding: 2px 8px;
  border-radius: 999px;
  background: #e6eeff;
  color: var(--q-primary);
  font-size: 11px;
  font-weight: 700;
}

.profile-meta > span {
  display: block;
  margin-top: 2px;
  color: var(--campaign-muted);
  font-size: 14px;
  overflow-wrap: anywhere;
}

.pill-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 10px;
}

.role-pill,
.status-pill,
.pending-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
}

.role-pill > span,
.status-pill > span {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: currentColor;
}

.role-administrador { background: #dee9fc; color: var(--q-primary); }
.role-voluntario { background: #fff0dc; color: #783200; }
.role-doador { background: #eff4ff; color: var(--campaign-muted); }
.status-active { background: #d1fae5; color: #047857; }
.status-inactive { background: #ffdad6; color: #93000a; }
.pending-pill { background: #fef3c7; color: #92400e; }

.stats-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}

.stat-box {
  padding: 14px;
  border-radius: 12px;
  background: #f8f9ff;
}

.stat-box span {
  display: block;
  color: var(--campaign-muted);
  font-size: 12px;
  font-weight: 600;
}

.stat-box strong {
  display: block;
  margin-top: 4px;
  color: var(--q-primary);
  font-size: 24px;
  font-weight: 700;
}

.info-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px 16px;
  padding: 16px;
  border-radius: 12px;
  background: #eff4ff;
}

.info-wide {
  grid-column: 1 / -1;
}

.info-grid small {
  display: block;
  color: var(--campaign-muted);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.info-grid p {
  margin: 4px 0 0;
  font-size: 14px;
  color: var(--campaign-text);
}

.quick-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.quick-actions .q-btn {
  min-height: 40px;
  border-radius: 8px;
}

.audit-section h3 {
  margin: 0 0 12px;
  font-size: 15px;
  font-weight: 600;
}

.audit-empty {
  margin: 0;
  color: var(--campaign-muted);
  font-size: 13px;
}

.audit-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.audit-list li {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 10px;
  background: #f8f9ff;
}

.audit-icon {
  display: grid;
  width: 30px;
  height: 30px;
  flex: none;
  place-items: center;
  border-radius: 8px;
}

.tone-primary { background: #dee9fc; color: var(--q-primary); }
.tone-warning { background: #fff0dc; color: #9d4300; }
.tone-danger { background: #ffdad6; color: #ba1a1a; }
.tone-positive { background: #d1fae5; color: #047857; }

.audit-copy {
  min-width: 0;
  flex: 1;
}

.audit-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.audit-row strong {
  font-size: 13px;
}

.audit-row small,
.audit-copy p,
.audit-reason {
  color: var(--campaign-muted);
  font-size: 12px;
}

.audit-copy p {
  margin: 2px 0 0;
}

.audit-reason {
  display: block;
  margin-top: 2px;
  font-style: italic;
}

.detail-footer {
  padding: 12px 16px;
}

@media (max-width: 599px) {
  .stats-grid,
  .info-grid {
    grid-template-columns: 1fr;
  }
}
</style>
