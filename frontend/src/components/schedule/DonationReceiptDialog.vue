<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { CreatedSchedule } from '../../types/schedule'
import { formatCampaignDate } from '../../utils/campaign-format'
import { downloadReceiptPdf } from '../../utils/receipt-pdf'
import { formatCampaignQuantity } from '../../views/campaign-detail'
import { formatScheduleShift, formatZipCode } from '../../views/schedule-collection'

const props = defineProps<{
  schedule: CreatedSchedule | null
  donorName?: string | null
  donorEmail?: string | null
}>()

const emit = defineEmits<{
  close: []
}>()

const downloadState = ref<'idle' | 'done'>('idle')
const copiedHash = ref(false)

watch(() => props.schedule?.id, () => {
  downloadState.value = 'idle'
  copiedHash.value = false
})

const displayDonorName = computed(() =>
  props.schedule?.donor?.name || props.donorName || 'Doador Conecta Sertão',
)

const displayDonorContact = computed(() => {
  const email = props.schedule?.donor?.email || props.donorEmail || ''
  const phone = props.schedule?.donor?.phone || ''
  return [email, phone].filter(Boolean).join(' · ')
})

const formattedDate = computed(() => {
  if (!props.schedule) return ''
  return formatCampaignDate(props.schedule.collectionDate ?? props.schedule.createdAt.slice(0, 10))
})

function handleDownload() {
  if (!props.schedule) return
  downloadReceiptPdf(props.schedule, {
    kind: 'donation',
    donorName: displayDonorName.value,
    donorEmail: props.schedule.donor?.email || props.donorEmail,
    donorPhone: props.schedule.donor?.phone,
  })
  downloadState.value = 'done'
  setTimeout(() => {
    downloadState.value = 'idle'
  }, 2500)
}

async function copyAuthenticityCode() {
  if (!props.schedule || !navigator.clipboard) return
  try {
    await navigator.clipboard.writeText(props.schedule.id)
    copiedHash.value = true
    setTimeout(() => {
      copiedHash.value = false
    }, 2000)
  } catch {
    copiedHash.value = false
  }
}
</script>

<template>
  <q-dialog
    :model-value="schedule !== null"
    @update:model-value="!$event && emit('close')"
  >
    <q-card
      v-if="schedule"
      class="receipt-card"
      role="dialog"
      aria-labelledby="receipt-dialog-title"
      data-cy="receipt-modal"
    >
      <!-- Header Band (Matches hist-rico-de-doa-es prototype) -->
      <div class="receipt-header">
        <q-btn
          flat
          round
          dense
          icon="close"
          class="receipt-close-btn"
          aria-label="Fechar comprovante"
          data-cy="receipt-close-x"
          @click="emit('close')"
        />
        <div class="receipt-header-title">
          <q-icon name="verified" size="32px" aria-hidden="true" />
          <h2 id="receipt-dialog-title">Comprovante de Doação</h2>
        </div>
        <p class="receipt-header-subtitle">Emitido pelo sistema Doação Central - Conecta Sertão</p>
      </div>

      <!-- Ticket Body -->
      <div class="receipt-body">
        <section class="receipt-section">
          <p class="receipt-eyebrow">Doador</p>
          <p class="receipt-donor-name" data-cy="receipt-donor-name">{{ displayDonorName }}</p>
          <p v-if="displayDonorContact" class="receipt-donor-contact">{{ displayDonorContact }}</p>
        </section>

        <hr class="receipt-divider" />

        <div class="receipt-meta-grid">
          <div>
            <p class="receipt-eyebrow">Data</p>
            <p class="receipt-value" data-cy="receipt-date">{{ formattedDate }}</p>
            <p v-if="schedule.shift" class="receipt-subvalue">
              {{ formatScheduleShift(schedule.shift) }}
            </p>
          </div>
          <div>
            <p class="receipt-eyebrow">Status</p>
            <p class="receipt-status-received" data-cy="receipt-status">
              <q-icon name="check_circle" size="18px" aria-hidden="true" />
              Recebido
            </p>
          </div>
        </div>

        <section class="receipt-section">
          <p class="receipt-eyebrow">Campanha Destino</p>
          <p class="receipt-value" data-cy="receipt-campaign">
            {{ schedule.campaign?.title ?? 'Doação vinculada à campanha' }}
          </p>
        </section>

        <section class="receipt-items-box" data-cy="receipt-items">
          <p class="receipt-eyebrow">Itens Doados (Conferidos)</p>
          <ul v-if="schedule.items.length" class="receipt-items-list">
            <li v-for="item in schedule.items" :key="item.itemId" class="receipt-item-line">
              <span class="receipt-item-main">
                <strong>{{ formatCampaignQuantity(item.receivedQuantity) }} {{ item.unit }}</strong>
                de {{ item.name }}
              </span>
              <span
                v-if="item.receivedQuantity !== item.expectedQuantity"
                class="receipt-item-expected"
              >
                previsto: {{ formatCampaignQuantity(item.expectedQuantity) }} {{ item.unit }}
              </span>
            </li>
          </ul>
          <p v-else class="receipt-subvalue">Nenhum item informado.</p>
        </section>

        <section v-if="schedule.address" class="receipt-section">
          <p class="receipt-eyebrow">Local da Coleta</p>
          <p class="receipt-subvalue">
            {{ schedule.address.street }}<span v-if="schedule.address.number">, {{ schedule.address.number }}</span><span v-if="schedule.address.complement"> - {{ schedule.address.complement }}</span> · {{ schedule.address.district }}, {{ schedule.address.city }}/{{ schedule.address.state }} · {{ formatZipCode(schedule.address.zipCode) }}
          </p>
        </section>

        <section class="receipt-section receipt-auth-section">
          <div class="receipt-auth-header">
            <p class="receipt-eyebrow">Código de Autenticidade</p>
            <button type="button" class="receipt-copy-btn" @click="copyAuthenticityCode">
              <q-icon :name="copiedHash ? 'check' : 'content_copy'" size="14px" aria-hidden="true" />
              {{ copiedHash ? 'Copiado' : 'Copiar' }}
            </button>
          </div>
          <div class="receipt-hash-box" data-cy="receipt-hash">
            <span>Agendamento: {{ schedule.id }}</span>
            <span>Doação: {{ schedule.donationId }}</span>
          </div>
        </section>

        <div class="receipt-actions">
          <q-btn
            unelevated
            no-caps
            class="receipt-download-btn"
            :class="{ 'receipt-download-btn--done': downloadState === 'done' }"
            :icon="downloadState === 'done' ? 'check' : 'download'"
            :label="downloadState === 'done' ? 'Baixado com sucesso!' : 'Baixar PDF do Comprovante'"
            data-cy="download-donation-receipt"
            @click="handleDownload"
          />
          <q-btn
            flat
            no-caps
            color="grey-8"
            class="receipt-close-action"
            label="Fechar"
            data-cy="receipt-close-btn"
            @click="emit('close')"
          />
        </div>
      </div>
    </q-card>
  </q-dialog>
</template>

<style scoped>
.receipt-card {
  width: min(94vw, 512px);
  max-width: 512px !important;
  border-radius: 16px !important;
  overflow: hidden;
  background: #fff;
  box-shadow: 0 20px 44px rgb(0 40 142 / 24%);
}

.receipt-header {
  position: relative;
  padding: 24px 24px 36px;
  background: #dee9fc;
}

.receipt-close-btn {
  position: absolute;
  top: 14px;
  right: 14px;
  background: rgb(248 249 255 / 65%);
  color: var(--campaign-muted);
}

.receipt-header-title {
  display: flex;
  align-items: center;
  gap: 10px;
  color: var(--q-primary);
  margin-bottom: 6px;
  padding-right: 36px;
}

.receipt-header-title h2 {
  margin: 0;
  font-size: 20px;
  font-weight: 700;
  line-height: 28px;
}

.receipt-header-subtitle {
  margin: 0;
  font-size: 14px;
  color: var(--campaign-muted);
}

.receipt-body {
  position: relative;
  margin-top: -16px;
  padding: 24px;
  border-radius: 16px 16px 0 0;
  background: #fff;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.receipt-section {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.receipt-eyebrow {
  margin: 0;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: #757684;
}

.receipt-donor-name {
  margin: 0;
  font-size: 20px;
  font-weight: 600;
  line-height: 28px;
  color: var(--campaign-text);
}

.receipt-donor-contact {
  margin: 0;
  font-size: 14px;
  color: var(--campaign-muted);
}

.receipt-divider {
  margin: 0;
  border: 0;
  border-top: 1px dashed #c4c5d5;
}

.receipt-meta-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

.receipt-value {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  color: var(--campaign-text);
}

.receipt-subvalue {
  margin: 0;
  font-size: 13px;
  color: var(--campaign-muted);
  line-height: 1.45;
}

.receipt-status-received {
  margin: 0;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 15px;
  font-weight: 700;
  color: var(--q-primary);
}

.receipt-items-box {
  padding: 14px 16px;
  border-radius: 10px;
  background: var(--campaign-surface-low);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.receipt-items-list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.receipt-item-line {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 6px;
  font-size: 15px;
  color: var(--campaign-text);
}

.receipt-item-expected {
  font-size: 12px;
  color: var(--campaign-muted);
  background: #fff;
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid #d9e3f6;
}

.receipt-auth-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.receipt-copy-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border: 0;
  background: transparent;
  color: var(--q-primary);
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.receipt-hash-box {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 10px 12px;
  border-radius: 8px;
  background: #e6eeff;
  border: 1px solid #c4c5d5;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
  color: var(--campaign-muted);
  word-break: break-all;
}

.receipt-actions {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 4px;
}

.receipt-download-btn {
  width: 100%;
  min-height: 48px;
  border-radius: 8px;
  background: var(--q-primary) !important;
  color: #fff !important;
  font-size: 14px;
  font-weight: 600;
}

.receipt-download-btn:hover {
  background: #173bab !important;
}

.receipt-download-btn--done {
  background: #00489e !important;
}

.receipt-close-action {
  width: 100%;
  min-height: 40px;
}

@media (max-width: 480px) {
  .receipt-meta-grid {
    grid-template-columns: 1fr;
  }
}
</style>
