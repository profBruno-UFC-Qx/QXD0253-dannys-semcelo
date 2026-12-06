<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import AppPagination from '../components/AppPagination.vue'
import DonationReceiptDialog from '../components/schedule/DonationReceiptDialog.vue'
import { useAuthStore } from '../stores/auth'
import { formatScheduleShift } from './schedule-collection'
import {
  canCancelSchedule,
  formatHistoryCardDate,
  formatHistoryItemsSummary,
  useDonorHistory,
} from './donor-history'
import type { CreatedSchedule, ScheduleStatus } from '../types/schedule'

const auth = useAuthStore()
const history = useDonorHistory(computed(() => auth.token))
const receipt = ref<CreatedSchedule | null>(null)
const cancelTarget = ref<CreatedSchedule | null>(null)

watch(
  () => auth.token,
  () => {
    receipt.value = null
    cancelTarget.value = null
  },
  { flush: 'sync' },
)

const filters: Array<{ label: string; value: '' | ScheduleStatus }> = [
  { label: 'Todos', value: '' },
  { label: 'Pendente', value: 'PENDENTE' },
  { label: 'Confirmado', value: 'CONFIRMADO' },
  { label: 'Em Rota', value: 'EM_ROTA' },
  { label: 'Coletado', value: 'COLETADO' },
  { label: 'Concluído', value: 'CONCLUIDO' },
  { label: 'Cancelado', value: 'CANCELADO' },
  { label: 'Recusado', value: 'RECUSADO' },
]

const statusMeta: Record<ScheduleStatus, { label: string; icon: string; tone: string; footerNote: string }> = {
  PENDENTE: { label: 'Pendente', icon: 'schedule', tone: 'pending', footerNote: 'Aguardando confirmação' },
  CONFIRMADO: { label: 'Confirmado', icon: 'event_available', tone: 'progress', footerNote: 'Coleta confirmada pela ONG' },
  EM_ROTA: { label: 'Em rota', icon: 'local_shipping', tone: 'progress', footerNote: 'Equipe logística em rota' },
  COLETADO: { label: 'Coletado', icon: 'inventory_2', tone: 'progress', footerNote: 'Aguardando conferência no galpão' },
  CONCLUIDO: { label: 'Concluído', icon: 'check_circle', tone: 'completed', footerNote: 'Ver Comprovante' },
  CANCELADO: { label: 'Cancelado', icon: 'cancel', tone: 'cancelled', footerNote: 'Sem comprovante' },
  RECUSADO: { label: 'Recusado', icon: 'block', tone: 'cancelled', footerNote: 'Sem comprovante' },
}

function isMutedCard(status: ScheduleStatus): boolean {
  return status === 'CANCELADO' || status === 'RECUSADO'
}

function openCardReceipt(schedule: CreatedSchedule) {
  if (schedule.status === 'CONCLUIDO') {
    receipt.value = schedule
  }
}

function requestCancel(schedule: CreatedSchedule) {
  cancelTarget.value = schedule
}

async function confirmCancel() {
  if (!cancelTarget.value) return
  const targetId = cancelTarget.value.id
  const cancelled = await history.cancelPendingSchedule(targetId)
  if (cancelled) cancelTarget.value = null
}
</script>

<template>
  <q-page class="campaign-page history-page">
    <header class="history-header">
      <div>
        <h1>Meu Histórico</h1>
        <p class="history-subtitle">
          Acompanhe suas contribuições e acesse os comprovantes digitais.
        </p>
      </div>
      <q-btn
        v-if="history.statusFilter.value"
        outline
        no-caps
        color="primary"
        icon="filter_alt_off"
        label="Limpar filtro"
        class="clear-filter-btn"
        data-cy="clear-history-filter"
        @click="history.setStatusFilter('')"
      />
    </header>

    <!-- Status Filter Chips (Consistent with Mural pill chips) -->
    <section class="filter-section" aria-label="Filtrar histórico por status">
      <div class="filter-chips" role="group" aria-label="Status dos agendamentos">
        <q-btn
          v-for="filter in filters"
          :key="filter.value || 'ALL'"
          no-caps
          unelevated
          class="filter-chip"
          :class="{ 'filter-chip--active': history.statusFilter.value === filter.value }"
          :label="filter.label"
          :aria-pressed="history.statusFilter.value === filter.value"
          :data-cy="`history-filter-${filter.value || 'ALL'}`"
          @click="history.setStatusFilter(filter.value)"
        />
      </div>
    </section>

    <q-banner
      v-if="history.cancelErrorMessage.value"
      rounded
      class="bg-red-1 text-negative q-mb-md"
      role="alert"
    >
      {{ history.cancelErrorMessage.value }}
    </q-banner>

    <div
      v-if="!history.loading.value && !history.errorMessage.value && history.total.value > 0"
      class="results-summary text-body2 text-grey-8 q-mb-md"
      aria-live="polite"
      data-cy="history-results-summary"
    >
      {{ history.total.value }} {{ history.total.value === 1 ? 'registro' : 'registros' }}
      <span v-if="history.totalPages.value > 1">
        · Página {{ history.page.value }} de {{ history.totalPages.value }}
      </span>
    </div>

    <div v-if="history.loading.value" class="history-state" role="status" aria-live="polite">
      <q-spinner color="primary" size="2.5rem" aria-label="Carregando histórico" />
      <p>Carregando seu histórico...</p>
    </div>

    <q-banner
      v-else-if="history.errorMessage.value"
      rounded
      class="bg-red-1 text-negative q-mb-md"
      role="alert"
      aria-live="assertive"
    >
      <div class="row items-center justify-between q-gutter-sm">
        <span>{{ history.errorMessage.value }}</span>
        <q-btn flat color="negative" label="Tentar novamente" @click="history.load" />
      </div>
    </q-banner>

    <template v-else>
      <!-- Empty State (Aligned with hist-rico-de-doa-es prototype) -->
      <div v-if="!history.schedules.value.length" class="empty-state" data-cy="history-empty-state">
        <q-icon name="inventory_2" size="64px" class="empty-icon" aria-hidden="true" />
        <h2>Nenhuma doação encontrada</h2>
        <p v-if="history.statusFilter.value">
          Não há registros com este status no momento. Experimente outro filtro ou visualize todos os registros.
        </p>
        <p v-else>
          Seu histórico está vazio. Que tal participar de uma campanha ativa e fazer a diferença hoje?
        </p>
        <q-btn
          v-if="history.statusFilter.value"
          unelevated
          no-caps
          rounded
          color="primary"
          class="empty-cta"
          label="Ver todos os registros"
          @click="history.setStatusFilter('')"
        />
        <q-btn
          v-else
          unelevated
          no-caps
          rounded
          color="primary"
          class="empty-cta"
          label="Ver Campanhas"
          to="/"
        />
      </div>

      <!-- Bento Grid of Donations (3 cols desktop / 2 tablet / 1 mobile per prototype) -->
      <div v-else class="history-grid" data-cy="history-grid">
        <article
          v-for="schedule in history.schedules.value"
          :key="schedule.id"
          class="history-card"
          :class="{
            'history-card--clickable': schedule.status === 'CONCLUIDO',
            'history-card--muted': isMutedCard(schedule.status),
          }"
          :data-cy="`history-card-${schedule.status}`"
          @click="openCardReceipt(schedule)"
        >
          <div class="card-top">
            <span class="card-date">
              {{ formatHistoryCardDate(schedule.collectionDate ?? schedule.createdAt.slice(0, 10)) }}
            </span>
            <span class="status-badge" :class="`status-badge--${statusMeta[schedule.status].tone}`">
              <q-icon :name="statusMeta[schedule.status].icon" size="14px" aria-hidden="true" />
              {{ statusMeta[schedule.status].label }}
            </span>
          </div>

          <h2 class="card-title">
            {{ schedule.campaign?.title ?? 'Doação vinculada à campanha' }}
          </h2>

          <p class="card-items">
            {{ formatHistoryItemsSummary(schedule) || 'Nenhum item informado' }}
          </p>

          <p v-if="schedule.shift || schedule.address" class="card-meta">
            <span v-if="schedule.shift">{{ formatScheduleShift(schedule.shift) }}</span>
            <span v-if="schedule.shift && schedule.address"> · </span>
            <span v-if="schedule.address">
              {{ schedule.address.district }}, {{ schedule.address.city }}/{{ schedule.address.state }}
            </span>
          </p>

          <footer class="card-footer">
            <button
              v-if="schedule.status === 'CONCLUIDO'"
              type="button"
              class="card-footer-action card-footer-action--receipt"
              data-cy="open-receipt-btn"
              @click.stop="receipt = schedule"
            >
              <span>Ver Comprovante</span>
              <q-icon name="arrow_forward" size="20px" aria-hidden="true" />
            </button>

            <button
              v-else-if="canCancelSchedule(schedule)"
              type="button"
              class="card-footer-action card-footer-action--cancel"
              :disabled="history.cancellingId.value === schedule.id"
              data-cy="cancel-schedule-btn"
              @click.stop="requestCancel(schedule)"
            >
              <span>{{ history.cancellingId.value === schedule.id ? 'Cancelando...' : 'Cancelar agendamento' }}</span>
              <q-icon name="cancel" size="20px" aria-hidden="true" />
            </button>

            <div
              v-else-if="isMutedCard(schedule.status)"
              class="card-footer-static card-footer-static--muted"
            >
              <span>Sem comprovante</span>
              <q-icon name="block" size="20px" aria-hidden="true" />
            </div>

            <div v-else class="card-footer-static">
              <span>{{ statusMeta[schedule.status].footerNote }}</span>
              <q-icon :name="statusMeta[schedule.status].icon" size="18px" aria-hidden="true" />
            </div>
          </footer>
        </article>
      </div>

      <!-- Standardized Pagination (Same pattern as HomeView mural) -->
      <AppPagination
        :page="history.page.value"
        :total-pages="history.totalPages.value"
        aria-label="Paginação do histórico de doações"
        @update:page="history.setPage"
      />
    </template>

    <!-- Donation Receipt Dialog -->
    <DonationReceiptDialog
      :schedule="receipt"
      @close="receipt = null"
    />

    <!-- Cancel Confirmation Dialog -->
    <q-dialog
      :model-value="cancelTarget !== null"
      @update:model-value="!$event && (cancelTarget = null)"
    >
      <q-card v-if="cancelTarget" class="cancel-dialog" data-cy="cancel-confirm-dialog">
        <q-card-section>
          <h2 class="cancel-dialog-title">Cancelar agendamento?</h2>
          <p class="cancel-dialog-copy">
            Tem certeza que deseja cancelar a coleta agendada para
            <strong>{{ cancelTarget.campaign?.title ?? 'esta campanha' }}</strong>?
            Esta ação não poderá ser desfeita.
          </p>
        </q-card-section>
        <q-card-actions align="right" class="q-pa-md">
          <q-btn
            flat
            no-caps
            color="grey-8"
            label="Voltar"
            :disable="history.cancellingId.value !== null"
            data-cy="cancel-dialog-back"
            @click="cancelTarget = null"
          />
          <q-btn
            unelevated
            no-caps
            color="negative"
            label="Confirmar cancelamento"
            :loading="history.cancellingId.value === cancelTarget.id"
            data-cy="cancel-dialog-confirm"
            @click="confirmCancel"
          />
        </q-card-actions>
      </q-card>
    </q-dialog>
  </q-page>
</template>

<style scoped>
.history-page {
  padding-top: 40px;
  padding-bottom: 64px;
}

.history-header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 28px;
}

.history-header h1 {
  margin: 0;
  font-size: clamp(28px, 3.4vw, 40px);
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: -0.02em;
  color: var(--campaign-text);
}

.history-subtitle {
  margin: 6px 0 0;
  font-size: 18px;
  line-height: 28px;
  color: var(--campaign-muted);
}

.clear-filter-btn {
  min-height: 44px;
}

/* Filter Chips (Same pill aesthetic as HomeView) */
.filter-section {
  margin-bottom: 24px;
}

.filter-chips {
  display: flex;
  gap: 8px;
  overflow-x: auto;
  padding-bottom: 6px;
  scrollbar-width: none;
}

.filter-chips::-webkit-scrollbar {
  display: none;
}

.filter-chip {
  min-width: max-content;
  min-height: 44px !important;
  flex: none;
  padding: 0 20px;
  border: 1px solid #c4c5d5;
  border-radius: 999px !important;
  background: var(--campaign-surface);
  color: var(--campaign-muted);
  font-size: 14px;
  font-weight: 500;
}

.filter-chip--active {
  border-color: #1e40af;
  background: #1e40af;
  color: #fff;
  font-weight: 600;
}

/* Bento Grid (Matches hist-rico-de-doa-es prototype: 1 / 2 / 3 columns) */
.history-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 24px;
}

.history-card {
  display: flex;
  flex-direction: column;
  padding: 24px;
  border-radius: 16px;
  background: #fff;
  box-shadow: var(--campaign-shadow);
  transition: transform 200ms ease, box-shadow 200ms ease;
}

.history-card--clickable {
  cursor: pointer;
}

.history-card--clickable:hover {
  transform: translateY(-4px);
  box-shadow: 0 8px 24px rgb(0 40 142 / 20%);
}

.history-card--muted {
  opacity: 0.82;
  box-shadow: 0 4px 12px rgb(0 40 142 / 6%);
}

.card-top {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 8px;
  margin-bottom: 12px;
}

.card-date {
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.05em;
  color: #757684;
  text-transform: uppercase;
}

.status-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 10px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.03em;
  white-space: nowrap;
}

.status-badge--completed {
  background: #d9e3f6;
  color: #00288e;
}

.status-badge--progress {
  background: #e6eeff;
  color: #1e40af;
}

.status-badge--pending {
  background: #ffdbca;
  color: #783200;
}

.status-badge--cancelled {
  background: #ffdad6;
  color: #93000a;
}

.card-title {
  margin: 0 0 8px;
  font-size: 20px;
  font-weight: 600;
  line-height: 28px;
  color: var(--campaign-text);
  overflow-wrap: anywhere;
}

.history-card--muted .card-title {
  color: #757684;
}

.card-items {
  margin: 0;
  flex-grow: 1;
  font-size: 15px;
  line-height: 23px;
  color: var(--campaign-muted);
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.history-card--muted .card-items {
  color: #8b8d9c;
}

.card-meta {
  margin: 10px 0 0;
  font-size: 13px;
  color: #757684;
}

.card-footer {
  margin-top: 20px;
  padding-top: 12px;
  border-top: 1px solid #c4c5d5;
}

.card-footer-action {
  width: 100%;
  min-height: 36px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0;
  border: 0;
  background: transparent;
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  transition: color 150ms ease;
}

.card-footer-action--receipt {
  color: var(--q-primary);
}

.history-card--clickable:hover .card-footer-action--receipt {
  color: #00489e;
}

.card-footer-action--cancel {
  color: #ba1a1a;
}

.card-footer-action--cancel:hover:not(:disabled) {
  color: #93000a;
}

.card-footer-action:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.card-footer-static {
  min-height: 36px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 14px;
  font-weight: 500;
  color: var(--campaign-muted);
}

.card-footer-static--muted {
  color: #9c9eaf;
}

/* States */
.history-state,
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 64px 16px;
  gap: 12px;
}

.empty-icon {
  color: #c4c5d5;
}

.empty-state h2 {
  margin: 0;
  font-size: 24px;
  font-weight: 600;
  color: var(--campaign-text);
}

.empty-state p {
  margin: 0;
  max-width: 440px;
  font-size: 16px;
  line-height: 24px;
  color: var(--campaign-muted);
}

.empty-cta {
  margin-top: 12px;
  padding: 0 28px;
  min-height: 48px;
}

/* Cancel Dialog */
.cancel-dialog {
  width: min(92vw, 440px);
  border-radius: 16px !important;
}

.cancel-dialog-title {
  margin: 0 0 8px;
  font-size: 20px;
  font-weight: 700;
  color: var(--campaign-text);
}

.cancel-dialog-copy {
  margin: 0;
  font-size: 15px;
  line-height: 1.55;
  color: var(--campaign-muted);
}

@media (max-width: 1023px) {
  .history-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 639px) {
  .history-page {
    padding-top: 24px;
  }

  .history-subtitle {
    font-size: 16px;
    line-height: 24px;
  }

  .history-grid {
    grid-template-columns: 1fr;
  }
}

@media (prefers-reduced-motion: reduce) {
  .history-card {
    transition: none;
  }
}
</style>
