<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import AppPagination from '../components/AppPagination.vue'
import { useAuthStore } from '../stores/auth'
import { listScheduleCampaignOptions } from '../services/schedule-api'
import type { CreatedSchedule, ScheduleStatus, OperationalScheduleStatus } from '../types/schedule'
import { formatCampaignDate } from '../utils/campaign-format'
import { formatScheduleShift, formatZipCode } from './schedule-collection'
import { formatScheduleItemsSummary } from './donor-history'
import { getAllowedNextStatuses, useScheduleManagement } from './schedule-management'
const auth = useAuthStore()
const management = useScheduleManagement(computed(() => auth.token))
const conference = ref<CreatedSchedule | null>(null)
const received = ref<Record<string, string>>({})
function changeStatus(schedule: CreatedSchedule, status: OperationalScheduleStatus) {
  if (status === 'CONCLUIDO') {
    received.value = Object.fromEntries(schedule.items.map((item) => [item.itemId, '']))
    conference.value = schedule
  } else void management.changeScheduleStatus(schedule.id, status)
}
async function completeConference() {
  if (!conference.value) return
  const items = conference.value.items.map((item) => ({ itemId: item.itemId, quantidadeRecebida: received.value[item.itemId] ?? '' }))
  if (await management.changeScheduleStatus(conference.value.id, 'CONCLUIDO', undefined, items)) conference.value = null
}
const details = ref<CreatedSchedule | null>(null)
watch(() => auth.token, () => { details.value = null; conference.value = null }, { flush: 'sync' })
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
const statuses: Array<{ label: string; value: ScheduleStatus | '' }> = [{ label: 'Todos os Status', value: '' }, { label: 'Pendente', value: 'PENDENTE' }, { label: 'Confirmado', value: 'CONFIRMADO' }, { label: 'Em Rota', value: 'EM_ROTA' }, { label: 'Coletado', value: 'COLETADO' }, { label: 'Cancelado', value: 'CANCELADO' }, { label: 'Recusado', value: 'RECUSADO' }]
</script>
<template>
  <q-page class="management"><p>Logística Humanitária · Coletas Agendadas</p><h1>Agendamentos de Coleta</h1><p>Organize e acompanhe as coletas agendadas.</p>
    <q-banner v-if="campaignError" role="alert">{{ campaignError }} <q-btn flat label="Tentar novamente" @click="loadCampaigns" /></q-banner>
    <div class="filters"><q-input :model-value="management.searchFilter.value" outlined debounce="400" label="Buscar doador, endereço, telefone ou campanha" @update:model-value="management.setSearchFilter(String($event ?? ''))" /><q-select :model-value="management.campaignFilter.value" outlined emit-value map-options :options="options" label="Campanha" @update:model-value="management.setCampaignFilter($event)" /><q-btn flat color="primary" label="Limpar Filtros" @click="management.resetFilters" /></div>
    <div class="statuses"><q-btn v-for="option in statuses" :key="option.value" :outline="management.statusFilter.value !== option.value" color="primary" no-caps :label="option.label" @click="management.setStatusFilter(option.value)" /></div>
    <q-banner v-if="management.updateErrorMessage.value" class="bg-red-1 text-negative" role="alert">{{ management.updateErrorMessage.value }}</q-banner>
    <div v-if="management.loading.value" class="state"><q-spinner size="36px" color="primary" /> Carregando...</div><div v-else-if="management.errorMessage.value" role="alert">{{ management.errorMessage.value }} <q-btn flat label="Tentar novamente" @click="management.load" /></div><div v-else-if="!management.schedules.value.length" class="state">Nenhum agendamento encontrado.</div>
    <div v-else class="cards"><q-card v-for="schedule in management.schedules.value" :key="schedule.id" flat bordered><q-card-section><div class="heading"><strong>#{{ schedule.id.slice(0, 8).toUpperCase() }}</strong><q-badge color="primary">{{ schedule.status }}</q-badge></div><p>{{ schedule.collectionDate ? formatCampaignDate(schedule.collectionDate) : 'Data a definir' }} <span v-if="schedule.shift">· {{ formatScheduleShift(schedule.shift) }}</span><br><small>Solicitado em {{ formatCampaignDate(schedule.createdAt.slice(0, 10)) }}</small></p><h2>{{ schedule.donor?.name ?? 'Doador' }}</h2><p>{{ schedule.donor?.phone ?? schedule.donor?.email }}<br><span v-if="schedule.address">{{ schedule.address.street }}, {{ schedule.address.district }} · {{ schedule.address.city }}/{{ schedule.address.state }}</span></p><p><strong>Campanha:</strong> {{ schedule.campaign?.title ?? 'Doação Geral' }}</p><p><strong>Itens:</strong> {{ formatScheduleItemsSummary(schedule.items) }}</p><div class="actions"><q-btn v-for="status in getAllowedNextStatuses(schedule.status)" :key="status" flat color="primary" :label="status" :loading="management.updatingId.value === schedule.id" :disable="management.updatingId.value !== null" @click="changeStatus(schedule, status)" /><q-btn outline color="primary" label="Detalhes" @click="details = schedule" /></div></q-card-section></q-card></div>
    <AppPagination
      :page="management.page.value"
      :total-pages="management.totalPages.value"
      aria-label="Paginação dos agendamentos"
      @update:page="management.setPage"
    />
    <q-dialog :model-value="details !== null" @update:model-value="details = null"><q-card v-if="details" class="dialog"><q-card-section><h2>Detalhes da coleta</h2><p>{{ details.donor?.name }} · {{ details.donor?.phone ?? details.donor?.email }}</p><p v-if="details.address">{{ details.address.street }}<span v-if="details.address.number">, {{ details.address.number }}</span><span v-if="details.address.complement"> · {{ details.address.complement }}</span> · {{ details.address.district }}, {{ details.address.city }}/{{ details.address.state }} · {{ formatZipCode(details.address.zipCode) }}<br>{{ details.address.reference }}</p><p>Observações: {{ details.notes || 'Nenhuma' }}</p><div v-for="item in details.items" :key="item.itemId">{{ item.name }}: previsto {{ item.expectedQuantity }} {{ item.unit }} · recebido {{ item.receivedQuantity }} {{ item.unit }}</div></q-card-section><q-card-actions align="right"><q-btn flat label="Fechar" v-close-popup /></q-card-actions></q-card></q-dialog>
  </q-page>
<q-dialog :model-value="conference !== null" @update:model-value="conference = null"><q-card><q-card-section><h2>Conferir recebimento</h2><p>Informe a quantidade realmente recebida de cada item.</p><q-input v-for="item in conference?.items" :key="item.itemId" v-model="received[item.itemId]" :label="`${item.name} (${item.unit}) — previsto: ${item.expectedQuantity}`" inputmode="decimal" /><p role="alert">{{ management.updateErrorMessage.value }}</p></q-card-section><q-card-actions><q-btn label="Cancelar" v-close-popup /><q-btn label="Concluir recebimento" color="primary" :loading="management.updatingId.value !== null" @click="completeConference" /></q-card-actions></q-card></q-dialog>
</template>
<style scoped>
.management { max-width: 1300px; margin: auto; padding: 32px; }.management h1 { font-size: 32px; margin: 0; }.management h2 { font-size: 18px; margin: 0; }.filters { display: grid; grid-template-columns: 2fr 1fr auto; gap: 12px; }.statuses,.actions { display: flex; flex-wrap: wrap; gap: 8px; margin: 20px 0; }.cards { display: grid; grid-template-columns: repeat(auto-fit,minmax(320px,1fr)); gap: 16px; }.heading { display: flex; justify-content: space-between; }.state { padding: 48px; text-align: center; }.dialog { min-width: min(90vw,500px); } @media(max-width:700px) { .filters { grid-template-columns: 1fr; }.management { padding: 20px; } }
</style>
