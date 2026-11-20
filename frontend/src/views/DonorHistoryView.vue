<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useAuthStore } from '../stores/auth'
import { formatCampaignDate } from '../utils/campaign-format'
import { formatScheduleShift, formatZipCode } from './schedule-collection'
import { useDonorHistory, canCancelSchedule, formatScheduleItemsSummary } from './donor-history'
import type { CreatedSchedule, ScheduleStatus } from '../types/schedule'
const auth = useAuthStore()
const history = useDonorHistory(computed(() => auth.token))
const receipt = ref<CreatedSchedule | null>(null)
watch(() => auth.token, () => { receipt.value = null }, { flush: 'sync' })
const filters: Array<{ label: string; value: '' | ScheduleStatus }> = [
  { label: 'Todos', value: '' }, { label: 'Pendente', value: 'PENDENTE' },
  { label: 'Confirmado', value: 'CONFIRMADO' }, { label: 'Em Rota', value: 'EM_ROTA' },
  { label: 'Entregue', value: 'COLETADO' }, { label: 'Cancelado', value: 'CANCELADO' },
]
const labels: Record<ScheduleStatus, string> = { PENDENTE: 'Pendente', CONFIRMADO: 'Confirmado', EM_ROTA: 'Em rota', COLETADO: 'Entregue', CONCLUIDO: 'Concluído', CANCELADO: 'Cancelado', RECUSADO: 'Recusado' }
</script>
<template>
  <q-page class="history-page">
    <header><h1>Meu Histórico</h1><p>Acompanhe suas doações e agendamentos.</p></header>
    <div class="filters"><q-btn v-for="filter in filters" :key="filter.value" no-caps :outline="history.statusFilter.value !== filter.value" color="primary" :label="filter.label" @click="history.setStatusFilter(filter.value)" /></div>
    <div v-if="history.loading.value" class="state"><q-spinner color="primary" size="40px" /> Carregando...</div>
    <div v-else-if="history.errorMessage.value" class="state" role="alert">{{ history.errorMessage.value }} <q-btn flat color="primary" label="Tentar novamente" @click="history.load" /></div>
    <template v-else>
      <q-banner v-if="history.cancelErrorMessage.value" class="bg-red-1 text-negative" role="alert">{{ history.cancelErrorMessage.value }}</q-banner>
      <div v-if="!history.schedules.value.length" class="state"><h2>Nenhuma doação encontrada</h2><q-btn color="primary" label="Ver Campanhas" to="/" /></div>
      <div v-else class="grid"><q-card v-for="schedule in history.schedules.value" :key="schedule.id" flat bordered class="card">
        <q-card-section><div class="card-top"><span>{{ formatCampaignDate(schedule.collectionDate ?? schedule.createdAt.slice(0, 10)) }}</span><q-badge color="primary">{{ labels[schedule.status] }}</q-badge></div><h2>{{ schedule.campaign?.title ?? 'Doação vinculada à campanha' }}</h2><p>{{ formatScheduleItemsSummary(schedule.items) || 'Nenhum item informado' }}</p><p v-if="schedule.shift">{{ formatScheduleShift(schedule.shift) }}</p><p v-if="schedule.address">{{ schedule.address.street }}, {{ schedule.address.district }} · {{ schedule.address.city }}/{{ schedule.address.state }} · {{ formatZipCode(schedule.address.zipCode) }}</p></q-card-section>
        <q-card-actions><q-btn v-if="canCancelSchedule(schedule)" flat color="negative" label="Cancelar agendamento" :loading="history.cancellingId.value === schedule.id" @click="history.cancelPendingSchedule(schedule.id)" /><q-btn v-else-if="schedule.status === 'COLETADO' || schedule.status === 'CONCLUIDO'" flat color="primary" label="Ver Comprovante" @click="receipt = schedule" /><span v-else-if="schedule.status === 'CANCELADO' || schedule.status === 'RECUSADO'" class="muted">Sem comprovante</span></q-card-actions>
      </q-card></div>
      <q-pagination v-if="history.totalPages.value > 1" :model-value="history.page.value" :max="history.totalPages.value" @update:model-value="history.setPage" />
    </template>
    <q-dialog :model-value="receipt !== null" @update:model-value="receipt = null"><q-card v-if="receipt" class="receipt"><q-card-section><h2>Comprovante</h2><p>Agendamento: {{ receipt.id }}</p><p>{{ receipt.campaign?.title ?? 'Doação vinculada à campanha' }}</p><p>{{ formatCampaignDate(receipt.collectionDate ?? receipt.createdAt.slice(0, 10)) }} · {{ labels[receipt.status] }}</p><p>{{ formatScheduleItemsSummary(receipt.items) }}</p></q-card-section><q-card-actions align="right"><q-btn flat label="Fechar" v-close-popup /></q-card-actions></q-card></q-dialog>
  </q-page>
</template>
<style scoped>
.history-page { max-width: 1200px; margin: auto; padding: 32px 24px; }.history-page h1 { margin: 0; font-size: 32px; }.history-page h2 { font-size: 20px; }.filters { display: flex; flex-wrap: wrap; gap: 8px; margin: 24px 0; }.grid { display: grid; grid-template-columns: repeat(auto-fit,minmax(280px,1fr)); gap: 20px; }.card { border-radius: 14px; }.card-top { display:flex; justify-content:space-between; }.state { text-align:center; padding:60px 0; }.muted { color: #667085; }.receipt { min-width: min(90vw, 480px); }
</style>
