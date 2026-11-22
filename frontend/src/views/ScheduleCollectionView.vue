<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import { formatCampaignDate } from '../utils/campaign-format'
import { formatCampaignQuantity } from './campaign-detail'
import { formatScheduleShift, formatScheduleStatus, formatZipCode, useScheduleCollection } from './schedule-collection'

const route = useRoute()
const auth = useAuthStore()
const campaignId = computed(() => String(route.params.id ?? ''))
const flow = useScheduleCollection(campaignId, computed(() => auth.token))
const campaignPath = computed(() => `/campanhas/${campaignId.value}`)
function profileAddressLabel() {
  const address = flow.profileAddress.value
  if (!address) return ''
  return `${address.street}${address.number ? `, ${address.number}` : ''}${address.complement ? ` · ${address.complement}` : ''}, ${address.district}, ${address.city}/${address.state} · ${formatZipCode(address.zipCode)}`
}
</script>

<template>
  <q-page class="schedule-page">
    <header class="schedule-header"><q-btn flat round icon="arrow_back" aria-label="Voltar à campanha" :to="campaignPath" /><div><small>Conecta Sertão</small><strong>Agendar Coleta</strong></div></header>
    <div v-if="flow.loading.value" class="state">Carregando formulário...</div>
    <div v-else-if="flow.notFound.value" class="state"><h1>Campanha não encontrada</h1><q-btn color="primary" label="Voltar ao mural" to="/" /></div>
    <div v-else-if="flow.errorMessage.value && !flow.campaign.value" class="state" role="alert">{{ flow.errorMessage.value }} <q-btn flat color="primary" label="Tentar novamente" @click="flow.reload" /></div>
    <main v-else-if="flow.createdSchedule.value" class="confirmation">
      <q-card flat class="confirmation-card"><q-icon name="check_circle" color="positive" size="64px" /><h1>Agendamento registrado com sucesso!</h1><q-badge color="orange-1" text-color="orange-10">{{ formatScheduleStatus(flow.createdSchedule.value.status) }}</q-badge>
        <h2>Resumo da Solicitação</h2><p class="campaign-banner">{{ flow.campaign.value?.title }}</p>
        <section><h3>Itens Declarados</h3><div v-for="item in flow.createdSchedule.value.items" :key="item.itemId" class="summary-row"><span>{{ item.name }} · {{ formatCampaignQuantity(item.expectedQuantity) }} {{ item.unit }}</span></div></section>
        <section><h3>Data e Turno</h3><p>{{ formatCampaignDate(flow.createdSchedule.value.collectionDate ?? '') }} · {{ flow.createdSchedule.value.shift ? formatScheduleShift(flow.createdSchedule.value.shift) : '' }}</p></section>
        <section><h3>Endereço de Coleta</h3><p>{{ flow.createdSchedule.value.address!.street }}<span v-if="flow.createdSchedule.value.address!.number">, {{ flow.createdSchedule.value.address!.number }}</span><span v-if="flow.createdSchedule.value.address!.complement"> · {{ flow.createdSchedule.value.address!.complement }}</span><br>{{ flow.createdSchedule.value.address!.district }}, {{ flow.createdSchedule.value.address!.city }}/{{ flow.createdSchedule.value.address!.state }}<br>{{ formatZipCode(flow.createdSchedule.value.address!.zipCode) }}</p></section>
        <q-banner rounded class="bg-blue-1 text-primary">A ONG entrará em contato para confirmar os detalhes da coleta.</q-banner>
        <div class="confirmation-actions"><q-btn unelevated color="primary" label="Ver meus agendamentos" to="/historico" /><q-btn flat color="primary" label="Voltar à Campanha" :to="campaignPath" /><q-btn flat color="primary" label="Voltar ao Mural" to="/" /></div>
      </q-card>
    </main>
    <main v-else-if="flow.campaign.value" class="schedule-form">
      <q-banner rounded class="campaign-banner"><strong>Vinculado à Campanha</strong><br>{{ flow.campaign.value.title }}</q-banner>
      <q-form @submit.prevent="flow.submit">
        <section class="form-section"><h1>1. O que você vai doar?</h1>
          <div v-for="(item, index) in flow.draft.value.items" :key="index" class="item-row">
            <q-select v-model="item.itemId" outlined emit-value map-options label="Item" :options="flow.campaign.value.items.map((entry) => ({ label: `${entry.name} (${entry.unit})`, value: entry.itemId }))" />
            <q-input v-model="item.quantity" outlined label="Quantidade" inputmode="decimal" />
            <q-btn flat round icon="delete" aria-label="Remover item" @click="flow.removeItem(index)" />
          </div>
          <q-btn flat color="primary" label="+ Adicionar outro item" @click="flow.addItem" />
        </section>
        <section class="form-section"><h2>2. Endereço de coleta</h2>
          <q-btn-toggle v-model="flow.draft.value.addressMode" spread no-caps unelevated toggle-color="primary" :options="[{ label: 'Usar meu endereço', value: 'profile' }, { label: 'Novo endereço', value: 'new' }]" />
          <q-banner v-if="flow.draft.value.addressMode === 'profile' && flow.profileAddress.value" class="address-preview">{{ profileAddressLabel() }}</q-banner>
          <q-banner v-else-if="flow.draft.value.addressMode === 'profile'" class="bg-orange-1">Você não possui endereço cadastrado no perfil. Informe um novo endereço.</q-banner>
          <div v-else class="address-grid">
            <q-input v-model="flow.draft.value.address.street" outlined label="Rua / Logradouro *" maxlength="255" />
            <q-input v-model="flow.draft.value.address.number" outlined label="Número" maxlength="20" />
            <q-input v-model="flow.draft.value.address.complement" outlined label="Complemento" maxlength="255" />
            <q-input v-model="flow.draft.value.address.district" outlined label="Bairro *" maxlength="100" />
            <q-input v-model="flow.draft.value.address.city" outlined label="Cidade *" maxlength="100" />
            <q-input v-model="flow.draft.value.address.state" outlined label="UF *" maxlength="2" />
            <q-input v-model="flow.draft.value.address.zipCode" outlined label="CEP *" mask="#####-###" />
            <q-input v-model="flow.draft.value.address.reference" outlined label="Ponto de referência" maxlength="255" />
          </div>
        </section>
        <section class="form-section"><h2>3. Data e horário</h2><q-input v-model="flow.draft.value.collectionDate" outlined type="date" label="Data da Coleta *" :min="new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Fortaleza' }).format(new Date())" :max="flow.campaign.value.endsAt ?? undefined" />
          <q-btn-toggle v-model="flow.draft.value.shift" spread no-caps toggle-color="primary" :options="[{ label: 'Manhã · 08:00 às 12:00', value: 'MANHA' }, { label: 'Tarde · 13:00 às 17:00', value: 'TARDE' }]" />
          <q-input v-model="flow.draft.value.notes" outlined type="textarea" label="Observações (opcional)" maxlength="1000" />
        </section>
        <q-banner v-if="flow.errorMessage.value" rounded class="bg-red-1 text-negative" role="alert">{{ flow.errorMessage.value }}</q-banner>
        <q-btn type="submit" unelevated color="primary" class="submit-button" label="Confirmar Agendamento" :loading="flow.submitting.value" />
      </q-form>
    </main>
  </q-page>
</template>

<style scoped>
.schedule-page { min-height: 100vh; background: #f7f8fa; color: #172033; padding-bottom: 40px; }
.schedule-header { display:flex; align-items:center; gap:16px; padding:16px max(20px,calc((100vw - 900px)/2)); background:white; box-shadow:0 2px 8px #0001; }
.schedule-header small,.schedule-header strong { display:block }.schedule-header small { color:#667085 }.schedule-header strong { font-size:20px }
.schedule-form,.confirmation { max-width:850px; margin:32px auto; padding:0 20px }.form-section,.confirmation-card { margin:20px 0; padding:24px; border-radius:16px; background:white; box-shadow:0 2px 12px #1720330d }.form-section h1,.form-section h2,.confirmation h1 { margin:0 0 20px }.item-row { display:grid; grid-template-columns:2fr 1fr auto; gap:12px; margin:12px 0 }.address-grid { display:grid; grid-template-columns:1fr 1fr; gap:12px; margin-top:16px }.campaign-banner,.address-preview { margin:18px 0; padding:16px; border-radius:12px; background:#eff6ff; color:#173b79 }.submit-button { width:100%; min-height:52px; margin-top:16px }.confirmation-card { max-width:650px; margin:40px auto; text-align:center }.confirmation-card h2 { margin-top:32px }.confirmation-card section { padding:12px 0; border-top:1px solid #eaecf0; text-align:left }.confirmation-card section p { line-height:1.7 }.summary-row { padding:8px 0 }.confirmation-actions { display:flex; justify-content:center; gap:12px; margin-top:24px }.state { max-width:700px; margin:80px auto; text-align:center }
@media(max-width:600px) { .item-row { grid-template-columns:1fr auto }.item-row .q-select { grid-column:1 / -1 }.address-grid { grid-template-columns:1fr }.confirmation-actions { flex-direction:column } }
</style>
