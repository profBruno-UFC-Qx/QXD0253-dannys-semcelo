<script setup lang="ts">
import type { AdminUserSummary } from '../../types/admin-user'

defineProps<{
  summary: AdminUserSummary | null
  loading: boolean
}>()
</script>

<template>
  <section class="admin-kpis" aria-label="Resumo dos usuários do sistema" aria-live="polite">
    <div class="admin-kpi campaign-surface">
      <div>
        <span>Total de Usuários</span>
        <strong>{{ loading && !summary ? '—' : (summary?.total ?? 0) }}</strong>
      </div>
      <div class="kpi-icon">
        <q-icon name="groups" size="1.5rem" aria-hidden="true" />
      </div>
      <small>{{ summary ? `${summary.active} contas ativas` : 'Todas as contas' }}</small>
    </div>

    <div class="admin-kpi campaign-surface">
      <div>
        <span>Administradores</span>
        <strong>{{ loading && !summary ? '—' : (summary?.byRole.ADMINISTRADOR ?? 0) }}</strong>
      </div>
      <div class="kpi-icon">
        <q-icon name="admin_panel_settings" size="1.5rem" aria-hidden="true" />
      </div>
      <small>Contas privilegiadas ativas</small>
    </div>

    <div class="admin-kpi campaign-surface">
      <div>
        <span>Voluntários</span>
        <strong>{{ loading && !summary ? '—' : (summary?.byRole.VOLUNTARIO ?? 0) }}</strong>
      </div>
      <div class="kpi-icon kpi-icon-warm">
        <q-icon name="volunteer_activism" size="1.5rem" aria-hidden="true" />
      </div>
      <small>Equipe operacional ativa</small>
    </div>

    <div class="admin-kpi campaign-surface">
      <div>
        <span>Contas Desativadas</span>
        <strong>{{ loading && !summary ? '—' : (summary?.deactivated ?? 0) }}</strong>
      </div>
      <div class="kpi-icon" :class="{ 'kpi-icon-alert': (summary?.deactivated ?? 0) > 0 }">
        <q-icon name="person_off" size="1.5rem" aria-hidden="true" />
      </div>
      <small>Acesso suspenso no sistema</small>
    </div>
  </section>
</template>

<style scoped>
.admin-kpis {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 32px;
}

.admin-kpi {
  position: relative;
  display: flex;
  min-height: 168px;
  flex-direction: column;
  justify-content: space-between;
  padding: 24px;
  border: 0;
  border-radius: 16px;
  box-shadow: 0 2px 8px rgb(0 0 0 / 5%);
}

.admin-kpi > div:first-child {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-width: calc(100% - 52px);
}

.admin-kpi span {
  color: var(--campaign-muted);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.05em;
  line-height: 16px;
  text-transform: uppercase;
}

.admin-kpi strong {
  color: var(--campaign-text);
  font-size: 32px;
  font-weight: 700;
  line-height: 40px;
}

.admin-kpi small {
  color: var(--campaign-muted);
  font-size: 12px;
}

.kpi-icon {
  position: absolute;
  top: 24px;
  right: 24px;
  display: grid;
  width: 44px;
  height: 44px;
  place-items: center;
  border-radius: 12px;
  background: #dee9fc;
  color: var(--q-primary);
}

.kpi-icon-warm {
  background: #fff0dc;
  color: #9d4300;
}

.kpi-icon-alert {
  background: #ffdad6;
  color: #ba1a1a;
}

@media (max-width: 1150px) {
  .admin-kpis {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 599px) {
  .admin-kpi {
    min-height: 145px;
    padding: 16px;
  }

  .kpi-icon {
    top: 16px;
    right: 16px;
    width: 36px;
    height: 36px;
  }
}
</style>
