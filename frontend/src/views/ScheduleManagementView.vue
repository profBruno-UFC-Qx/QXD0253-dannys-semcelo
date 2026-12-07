<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import ScheduleDetailsDialog from '../components/schedule/ScheduleDetailsDialog.vue'
import ScheduleStatusActions from '../components/schedule/ScheduleStatusActions.vue'
import AppPagination from '../components/AppPagination.vue'
import { useAuthStore } from '../stores/auth'
import { listScheduleCampaignOptions, listSchedules, exportScheduleReport } from '../services/schedule-api'
import type { CreatedSchedule, ScheduleStatus, OperationalScheduleStatus } from '../types/schedule'
import { formatCampaignDate } from '../utils/campaign-format'
import { formatScheduleShift } from './schedule-collection'
import { formatHistoryItemsSummary } from './donor-history'
import { useScheduleManagement } from './schedule-management'
import { statusLabels, actionLabels } from './schedule-presentation'
const auth = useAuthStore()
const management = useScheduleManagement(computed(() => auth.token))
const conference = ref<CreatedSchedule | null>(null)
const received = ref<Record<string, string>>({})
function changeStatus(schedule: CreatedSchedule, status: OperationalScheduleStatus) {
  if (status === 'CANCELADO' || status === 'RECUSADO') {
    actionReason.value = ''
    management.updateErrorMessage.value = ''
    pendingAction.value = { schedule, status }
  } else if (status === 'CONCLUIDO') {
    management.updateErrorMessage.value = ''
    received.value = Object.fromEntries(schedule.items.map((item) => [item.itemId, '']))
    conference.value = schedule
  } else void management.changeScheduleStatus(schedule.id, status).then((success) => { if (success) void loadCounts() })
}
async function completeConference() {
  if (!conference.value) return
  const items = conference.value.items.map((item) => ({
    itemId: item.itemId,
    quantidadeRecebida: (received.value[item.itemId] ?? '').trim().replace(',', '.'),
  }))
  if (await management.changeScheduleStatus(conference.value.id, 'CONCLUIDO', undefined, items)) { conference.value = null; void loadCounts() }
}
const details = ref<CreatedSchedule | null>(null)
watch(() => auth.token, () => { details.value = null; conference.value = null; pendingAction.value = null }, { flush: 'sync' })
const campaigns = ref<Array<{ label: string; value: string }>>([])
const campaignError = ref('')
let campaignRequest = 0
async function loadCampaigns() {
  const current = ++campaignRequest
  const sessionToken = auth.token
  campaigns.value = []
  campaignError.value = ''
  if (!sessionToken) return
  try {
    const result = await listScheduleCampaignOptions(sessionToken)
    if (current === campaignRequest && auth.token === sessionToken) campaigns.value = result.map((campaign) => ({ label: campaign.title, value: campaign.id }))
  } catch {
    if (current === campaignRequest) campaignError.value = 'Não foi possível carregar as campanhas.'
  }
}
watch(() => auth.token, () => { void loadCampaigns() }, { immediate: true, flush: 'sync' })
const options = computed(() => [{ label: 'Todas as Campanhas', value: '' }, ...Array.from(new Map([...campaigns.value, ...management.schedules.value.filter((item) => item.campaign).map((item) => ({ label: item.campaign!.title, value: item.campaign!.id }))].map((item) => [item.value, item])).values())])
const statuses: Array<{ label: string; value: ScheduleStatus | '' }> = [
  { label: 'Todos os Status', value: '' },
  ...Object.entries(statusLabels).map(([value, label]) => ({ label, value: value as ScheduleStatus })),
]

const pendingAction = ref<{ schedule: CreatedSchedule; status: 'CANCELADO' | 'RECUSADO' } | null>(null)
const actionReason = ref('')
const pendingNotes = computed(() => {
  const reason = actionReason.value.trim()
  if (!pendingAction.value || !reason) return undefined
  return [pendingAction.value.schedule.notes, `${actionLabels[pendingAction.value.status]}: ${reason}`].filter(Boolean).join('\n')
})
const reasonTooLong = computed(() => (pendingNotes.value?.length ?? 0) > 1000)
async function confirmAction() {
  if (!pendingAction.value || reasonTooLong.value) return
  const { schedule, status } = pendingAction.value
  if (await management.changeScheduleStatus(schedule.id, status, pendingNotes.value)) {
    pendingAction.value = null
    void loadCounts()
  }
}
const counts = ref<Record<string, number> | null>(null)
let countRequest = 0
async function loadCounts() {
  const current = ++countRequest
  const token = auth.token
  counts.value = null
  if (!token) return
  try {
    const keys: Array<ScheduleStatus | ''> = ['', 'PENDENTE', 'CONFIRMADO', 'EM_ROTA', 'CONCLUIDO']
    const results = await Promise.all(keys.map((status) => listSchedules(token, { limit: 1, ...(status ? { status } : {}) })))
    if (current === countRequest && token === auth.token) counts.value = Object.fromEntries(keys.map((key, index) => [key || 'TOTAL', results[index]!.total]))
  } catch { if (current === countRequest) counts.value = null }
}
watch(() => auth.token, () => { void loadCounts() }, { immediate: true, flush: 'sync' })
const exporting = ref(false)
const exportError = ref('')
async function exportReport() {
  const token = auth.token
  if (!token || exporting.value) return
  exporting.value = true; exportError.value = ''
  const filters = { ...(management.statusFilter.value ? { status: management.statusFilter.value } : {}), ...(management.campaignFilter.value ? { campaignId: management.campaignFilter.value } : {}), ...(management.searchFilter.value.trim() ? { search: management.searchFilter.value.trim() } : {}) }
  try {
    const report = await exportScheduleReport(token, filters)
    if (auth.token !== token) return
    const url = URL.createObjectURL(report)
    const link = document.createElement('a'); link.href = url; link.download = 'agendamentos.csv'; link.click(); URL.revokeObjectURL(url)
  } catch { if (auth.token === token) exportError.value = 'Não foi possível exportar o relatório. Tente novamente.' }
  finally { exporting.value = false }
}
const summary = computed(() => [
  { label: 'Total de agendamentos', value: counts.value?.TOTAL, icon: 'calendar_today', detail: 'Todas as solicitações', tone: 'blue' },
  { label: 'Pendentes de confirmação', value: counts.value?.PENDENTE, icon: 'hourglass_top', detail: 'Aguardando triagem', tone: 'orange' },
  { label: 'Confirmadas / em rota', value: counts.value ? (counts.value.CONFIRMADO ?? 0) + (counts.value.EM_ROTA ?? 0) : undefined, icon: 'local_shipping', detail: 'Coletas em andamento', tone: 'blue' },
  { label: 'Concluídas', value: counts.value?.CONCLUIDO, icon: 'task_alt', detail: 'Recebimento conferido', tone: 'dark' },
])
</script>
<template>
  <q-page class="management">
    <div class="page-heading">
      <div>
        <div class="breadcrumb">
          Logística Humanitária <q-icon name="chevron_right" /> <span>
            Coletas Agendadas
          </span>
        </div><h1>
          Agendamentos de Coleta
        </h1><p>
          Monitore, filtre e atualize o status de todas as solicitações de coleta de doações.
        </p>
      </div>
      <div class="heading-actions">
        <q-btn data-cy="schedule-export-btn"
               no-caps
               unelevated
               icon="file_download"
               label="Exportar Relatório"
               :loading="exporting"
               @click="exportReport"
        />
        <span title="Esta funcionalidade ainda está em desenvolvimento">
          <q-btn disable
                 no-caps
                 unelevated
                 color="secondary"
                 icon="add"
                 label="Agendar Coleta Direta"
          />
        </span>
      </div>
    </div>
    <section class="summary"
             aria-label="Resumo dos agendamentos"
    >
      <article v-for="card in summary"
               :key="card.label"
               class="summary-card"
               :class="card.tone"
      >
        <div class="summary-top">
          <div>
            <div class="eyebrow">
              {{ card.label }}
            </div><strong>
              {{ card.value ?? '—' }}
            </strong>
          </div><span class="summary-icon">
            <q-icon :name="card.icon"
                    size="26px"
            />
          </span>
        </div><small>
          {{ card.detail }}
        </small>
      </article>
    </section>
    <q-banner v-if="campaignError"
              role="alert"
    >
      {{ campaignError }} <q-btn flat
                                 label="Tentar novamente"
                                 @click="loadCampaigns"
      />
    </q-banner>
    <section class="filter-panel"
             aria-label="Filtros de agendamentos"
    >
      <div class="filters">
        <q-input data-cy="schedule-search"
                 :model-value="management.searchFilter.value"
                 dense
                 filled
                 debounce="400"
                 placeholder="Buscar doador, endereço, telefone ou campanha"
                 aria-label="Buscar agendamentos"
                 @update:model-value="management.setSearchFilter(String($event ?? ''))"
        >
          <template #prepend>
            <q-icon name="search" />
          </template>
        </q-input><q-select :model-value="management.campaignFilter.value"
                            dense
                            filled
                            emit-value
                            map-options
                            :options="options"
                            aria-label="Filtrar por campanha"
                            @update:model-value="management.setCampaignFilter($event)"
        >
          <template #prepend>
            <q-icon name="volunteer_activism" />
          </template>
        </q-select><span class="disabled-filter"
                         title="Filtro por período ainda está em desenvolvimento"
        >
          <q-input disable
                   dense
                   filled
                   model-value="Filtrar por período"
                   aria-label="Filtro por período em desenvolvimento"
          >
            <template #prepend>
              <q-icon name="date_range" />
            </template>
          </q-input>
        </span><q-btn data-cy="schedule-clear-filters"
                      flat
                      color="primary"
                      icon="filter_alt_off"
                      no-caps
                      label="Limpar Filtros"
                      @click="management.resetFilters"
        />
      </div>
      <div class="statuses">
        <span>
          Status:
        </span><q-btn v-for="option in statuses"
                      :key="option.value"
                      :data-cy="`schedule-status-filter-${option.value || 'ALL'}`"
                      :class="{ active: management.statusFilter.value === option.value }"
                      unelevated
                      rounded
                      no-caps
                      :label="option.label"
                      @click="management.setStatusFilter(option.value)"
        />
      </div>
    </section>
    <q-banner v-if="exportError"
              class="bg-red-1 text-negative"
              role="alert"
    >
      {{ exportError }}
    </q-banner>
    <q-banner v-if="management.updateErrorMessage.value && !conference && !pendingAction"
              class="bg-red-1 text-negative"
              role="alert"
    >
      {{ management.updateErrorMessage.value }}
    </q-banner>
    <section class="table-panel"
             aria-label="Lista de agendamentos"
    >
      <div class="table-title">
        <div>
          <h2>
            Solicitações de Coleta
          </h2><p>
            Acompanhe e gerencie os agendamentos recebidos.
          </p>
        </div>
      </div>
      <div v-if="management.loading.value"
           class="state"
      >
        <q-spinner size="36px"
                   color="primary"
        /> Carregando...
      </div><div v-else-if="management.errorMessage.value"
                 class="state"
                 role="alert"
      >
        {{ management.errorMessage.value }} <q-btn flat
                                                   label="Tentar novamente"
                                                   @click="management.load"
        />
      </div><div v-else-if="!management.schedules.value.length"
                 class="state"
      >
        Nenhum agendamento encontrado.
      </div>
      <div v-else
           class="table-scroll"
      >
        <table>
          <thead>
            <tr>
              <th>
                Agendamento
              </th><th>
                Doador / Contato
              </th><th>
                Campanha
              </th><th>
                Itens para coleta
              </th><th>
                Status
              </th><th>
                Ações
              </th>
            </tr>
          </thead><tbody>
            <tr v-for="schedule in management.schedules.value"
                :key="schedule.id"
                :data-cy="`schedule-row-${schedule.id}`"
            >
              <td>
                <strong class="id">
                  #{{ schedule.id.slice(0, 8).toUpperCase() }}
                </strong><div>
                  {{ schedule.collectionDate ? formatCampaignDate(schedule.collectionDate) : 'Data a definir' }}
                </div><small>
                  {{ schedule.shift ? formatScheduleShift(schedule.shift) : '' }}
                </small><small>
                  Solicitado em {{ formatCampaignDate(schedule.createdAt.slice(0, 10)) }}
                </small>
              </td><td>
                <strong>
                  {{ schedule.donor?.name ?? 'Doador' }}
                </strong><small>
                  <q-icon name="phone" /> {{ schedule.donor?.phone ?? schedule.donor?.email }}
                </small><small v-if="schedule.address">
                  <q-icon name="pin_drop" /> {{ schedule.address.street }}, {{ schedule.address.district }} · {{ schedule.address.city }}/{{ schedule.address.state }}
                </small>
              </td><td>
                <span class="campaign-tag">
                  {{ schedule.campaign?.title ?? 'Doação Geral' }}
                </span>
              </td><td>
                {{ formatHistoryItemsSummary(schedule) }}
              </td><td>
                <span class="status-tag"
                      :class="schedule.status.toLowerCase()"
                >
                  {{ statusLabels[schedule.status] }}
                </span>
              </td><td>
                <div class="row-actions">
                  <q-btn flat
                         round
                         dense
                         color="primary"
                         icon="visibility"
                         aria-label="Ver detalhes"
                         @click="details = schedule"
                  >
                    <q-tooltip>
                      Ver detalhes
                    </q-tooltip>
                  </q-btn><ScheduleStatusActions :status="schedule.status"
                                                 :busy="management.updatingId.value !== null"
                                                 @change="changeStatus(schedule, $event)"
                  />
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div class="table-footer">
        <div class="bulk-actions">
          <span title="Ações em massa ainda estão em desenvolvimento">
            <q-btn disable
                   no-caps
                   flat
                   icon="check_box"
                   label="Ação em massa"
            />
          </span><span title="Ações em massa ainda estão em desenvolvimento">
            <q-btn disable
                   no-caps
                   color="primary"
                   unelevated
                   label="Aplicar"
            />
          </span>
        </div><span>
          {{ management.total.value }} {{ management.total.value === 1 ? 'agendamento encontrado' : 'agendamentos encontrados' }}
        </span><AppPagination :page="management.page.value"
                              :total-pages="management.totalPages.value"
                              aria-label="Paginação dos agendamentos"
                              @update:page="management.setPage"
        />
      </div>
    </section>
    <div class="support-grid">
      <article class="regional">
        <span class="regional-icon">
          <q-icon name="alt_route"
                  size="36px"
          />
        </span><div>
          <div class="eyebrow orange-text">
            Central de Apoio Logístico
          </div><h2>
            Gestão das coletas
          </h2><p>
            Acompanhe as solicitações e mantenha o status atualizado para apoiar a operação.
          </p>
        </div>
      </article><article class="support">
        <div class="eyebrow">
          Suporte aos doadores
        </div><h2>
          Dúvida na coleta?
        </h2><p>
          O envio de avisos aos doadores estará disponível em breve.
        </p><span title="Esta funcionalidade ainda está em desenvolvimento">
          <q-btn disable
                 no-caps
                 class="full-width"
                 icon="chat"
                 label="Notificar Doadores do Dia"
          />
        </span>
      </article>
    </div>
    <ScheduleDetailsDialog :details="details"
                           @close="details = null"
    />
    <q-dialog :model-value="pendingAction !== null"
              :persistent="management.updatingId.value !== null"
              @update:model-value="pendingAction = null"
    >
      <q-card v-if="pendingAction"
              data-cy="schedule-action-dialog"
              class="dialog"
      >
        <q-card-section>
          <h2>
            {{ actionLabels[pendingAction.status] }} coleta?
          </h2>
          <p>
            Esta ação encerra o agendamento e não pode ser desfeita.
          </p>
          <q-input v-model="actionReason"
                   outlined
                   type="textarea"
                   label="Motivo (opcional)"
                   maxlength="500"
                   class="q-mt-md"
                   :disable="management.updatingId.value !== null"
          />
          <p v-if="reasonTooLong"
             role="alert"
          >
            Reduza o motivo para manter as observações em até 1000 caracteres.
          </p>
          <p v-if="management.updateErrorMessage.value"
             role="alert"
          >
            {{ management.updateErrorMessage.value }}
          </p>
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat
                 no-caps
                 label="Voltar"
                 :disable="management.updatingId.value !== null"
                 @click="pendingAction = null"
          />
          <q-btn unelevated
                 no-caps
                 color="negative"
                 :label="actionLabels[pendingAction.status]"
                 :loading="management.updatingId.value !== null"
                 :disable="reasonTooLong"
                 @click="confirmAction"
          />
        </q-card-actions>
      </q-card>
    </q-dialog>
    <q-dialog :model-value="conference !== null"
              :persistent="management.updatingId.value !== null"
              @update:model-value="!$event && (conference = null)"
    >
      <q-card data-cy="conference-dialog" class="dialog">
        <q-card-section>
          <h2>
            Conferir recebimento
          </h2><p>
            Informe a quantidade realmente recebida de cada item.
          </p><q-input v-for="item in conference?.items"
                       :key="item.itemId"
                       v-model="received[item.itemId]"
                       :label="`${item.name} (${item.unit}) — previsto: ${item.expectedQuantity}`"
                       inputmode="decimal"
          /><p v-if="management.updateErrorMessage.value" role="alert">
            {{ management.updateErrorMessage.value }}
          </p>
        </q-card-section><q-card-actions align="right">
          <q-btn flat
                 label="Cancelar"
                 v-close-popup
          /><q-btn label="Concluir recebimento"
                   color="primary"
                   :loading="management.updatingId.value !== null"
                   @click="completeConference"
          />
        </q-card-actions>
      </q-card>
    </q-dialog>
  </q-page>
</template>
<style scoped>
.management {
  padding: 40px 32px;
  background: #f8f9ff;
  color: #121c2a;
}

.page-heading {
  display:flex;
  justify-content:space-between;
  align-items:flex-end;
  gap:16px;
  margin-bottom:24px;
}

.breadcrumb {
  color:#444653;
  font-size:12px;
  font-weight:600;
  letter-spacing:.03em;
}

.breadcrumb span,.id {
  color:#00288e;
}

.management h1 {
  margin:4px 0;
  color:#00288e;
  font-size:32px;
  line-height:40px;
  font-weight:700;
}

.management h2 {
  margin:0;
  font-size:20px;
  line-height:28px;
  font-weight:600;
}

.management p {
  margin:4px 0 0;
  color:#444653;
}

.heading-actions {
  display:flex;
  gap:12px;
  flex-wrap:wrap;
}

.heading-actions .q-btn {
  min-height:48px;
  border-radius:12px;
  background:#e6eeff;
}

.summary {
  display:grid;
  grid-template-columns:repeat(4,minmax(0,1fr));
  gap:16px;
  margin-bottom:24px;
}

.summary-card {
  position:relative;
  overflow:hidden;
  padding:24px;
  border-radius:12px;
  background:white;
  box-shadow:0 1px 5px #121c2a0c;
  border-bottom:4px solid #1e40af;
}

.summary-card.orange {
  border-color:#fd761a;
}

.summary-card.dark {
  border-color:#003272;
}

.summary-top {
  display:flex;
  justify-content:space-between;
  gap:8px;
}

.eyebrow {
  color:#444653;
  font-size:12px;
  font-weight:600;
  letter-spacing:.05em;
  text-transform:uppercase;
}

.summary-card strong {
  display:block;
  margin-top:4px;
  font-size:32px;
  line-height:40px;
}

.summary-card.orange strong,.orange-text {
  color:#9d4300;
}

.summary-icon,.regional-icon {
  display:grid;
  place-items:center;
  flex-shrink:0;
  width:48px;
  height:48px;
  border-radius:12px;
  color:#00288e;
  background:#dee9fc;
}

.orange .summary-icon {
  color:#9d4300;
  background:#ffdbca;
}

.summary-card small {
  display:block;
  margin-top:12px;
  color:#444653;
}

.filter-panel,.table-panel,.regional {
  background:white;
  border-radius:12px;
  box-shadow:0 1px 5px #121c2a0c;
}

.filter-panel {
  padding:24px;
  margin-bottom:24px;
}

.filters {
  display:grid;
  grid-template-columns:2fr 1.4fr 1.2fr auto;
  gap:16px;
  align-items:center;
}

.filters :deep(.q-field__control) {
  background:#eff4ff;
  border-radius:8px;
}

.filters :deep(.q-field__control:before),.filters :deep(.q-field__control:after) {
  display:none;
}

.statuses {
  display:flex;
  align-items:center;
  gap:8px;
  overflow-x:auto;
  padding-top:20px;
}

.statuses > span {
  color:#444653;
  font-size:12px;
  font-weight:600;
  white-space:nowrap;
}

.statuses .q-btn {
  background:#e6eeff;
  color:#444653;
  font-size:12px;
  white-space:nowrap;
}

.statuses .active {
  background:#00288e;
  color:white;
}

.table-panel {
  overflow:hidden;
}

.table-title {
  padding:24px;
}

.table-title p {
  font-size:14px;
}

.table-scroll {
  overflow-x:auto;
}

table {
  width:100%;
  border-collapse:collapse;
  text-align:left;
  font-size:14px;
}

th {
  padding:14px 16px;
  background:#eff4ff;
  color:#444653;
  font-size:12px;
  letter-spacing:.04em;
  text-transform:uppercase;
  white-space:nowrap;
}

td {
  padding:20px 16px;
  border-bottom:1px solid #edf1f8;
  vertical-align:top;
  min-width:130px;
}

td small {
  display:block;
  margin-top:5px;
  color:#666b78;
}

td:nth-child(2) {
  min-width:220px;
}

td:nth-child(4) {
  min-width:180px;
}

.campaign-tag,.status-tag {
  display:inline-block;
  padding:5px 10px;
  border-radius:8px;
  background:#e6eeff;
  color:#173bab;
  font-size:12px;
  font-weight:600;
}

.status-tag {
  text-transform:uppercase;
  white-space:nowrap;
}

.status-tag.pendente {
  background:#ffdbca;
  color:#783200;
}

.status-tag.cancelado,.status-tag.recusado {
  background:#ffdad6;
  color:#93000a;
}

.status-tag.concluido {
  background:#d8e2ff;
  color:#003272;
}

.row-actions {
  display:flex;
  gap:2px;
  white-space:nowrap;
}

.state {
  padding:48px;
  text-align:center;
}

.table-footer {
  display:flex;
  justify-content:space-between;
  align-items:center;
  padding:16px;
  background:#f6f8fd;
  color:#444653;
  font-size:12px;
}

.bulk-actions {
  display:flex;
  align-items:center;
  gap:8px;
}

.table-footer :deep(.app-pagination) {
  margin:0;
}

.support-grid {
  display:grid;
  grid-template-columns:2fr 1fr;
  gap:16px;
  margin-top:24px;
}

.regional {
  display:flex;
  align-items:center;
  gap:24px;
  padding:24px;
}

.regional-icon {
  width:120px;
  height:100px;
}

.support {
  padding:24px;
  border-radius:12px;
  background:linear-gradient(135deg,#00288e,#1e40af);
  color:white;
}

.support .eyebrow,.support p {
  color:#c2ceff;
}

.support p {
  margin-bottom:16px;
}

.support .q-btn {
  background:white;
  color:#00288e;
}

.dialog {
  min-width:min(90vw,500px);
}

@media(max-width:1100px) {
  .summary {
    grid-template-columns:repeat(2,1fr);
  }
  .filters {
    grid-template-columns:1fr 1fr;
  }
  .page-heading {
    align-items:flex-start;
    flex-direction:column;
  }
}

@media(max-width:600px) {
  .management {
    padding:24px 16px;
  }
  .management h1 {
    font-size:26px;
    line-height:34px;
  }
  .summary {
    grid-template-columns:1fr 1fr;
    gap:8px;
  }
  .summary-card {
    padding:16px;
  }
  .summary-icon {
    width:38px;
    height:38px;
  }
  .filters,.support-grid {
    grid-template-columns:1fr;
  }
  .filter-panel {
    padding:16px;
  }
  .regional-icon {
    width:60px;
    height:60px;
  }
  .table-footer {
    flex-wrap:wrap;
    gap:12px;
  }
}
</style>
