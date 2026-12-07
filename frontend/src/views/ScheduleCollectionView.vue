<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import { formatCampaignDate } from '../utils/campaign-format'
import { downloadReceiptPdf } from '../utils/receipt-pdf'
import { formatCampaignQuantity } from './campaign-detail'
import {
  formatScheduleShift,
  formatScheduleStatus,
  formatZipCode,
  useScheduleCollection,
} from './schedule-collection'

const route = useRoute()
const auth = useAuthStore()
const campaignId = computed(() => String(route.params.id ?? ''))
const flow = useScheduleCollection(campaignId, computed(() => auth.token))
const campaignPath = computed(() => `/campanhas/${campaignId.value}`)
const downloadState = ref<'idle' | 'done'>('idle')
const copiedId = ref(false)

function formatShortProtocol(id: string): string {
  return `#${id.slice(0, 8).toUpperCase()}`
}

function handleDownloadConfirmationPdf() {
  const created = flow.createdSchedule.value
  if (!created) return
  downloadReceiptPdf(created, {
    kind: 'schedule',
    donorName: created.donor?.name,
    donorEmail: created.donor?.email,
    donorPhone: flow.profile.value?.phone ?? created.donor?.phone,
  })
  downloadState.value = 'done'
  setTimeout(() => {
    downloadState.value = 'idle'
  }, 2500)
}

async function copyProtocolId() {
  const id = flow.createdSchedule.value?.id
  if (!id || !navigator.clipboard) return
  try {
    await navigator.clipboard.writeText(id)
    copiedId.value = true
    setTimeout(() => {
      copiedId.value = false
    }, 2000)
  } catch {
    copiedId.value = false
  }
}

function onStateInput(value: string | number | null) {
  flow.draft.value.address.state = String(value ?? '')
    .replace(/[^a-zA-Z]/g, '')
    .toUpperCase()
    .slice(0, 2)
}
</script>

<template>
  <q-page
    class="schedule-page"
    :class="{ 'schedule-page--confirmation': Boolean(flow.createdSchedule.value) }"
  >
    <!-- Transactional Header (Suppressed on Confirmation Splash per prototype) -->
    <header v-if="!flow.createdSchedule.value" class="schedule-header">
      <div class="schedule-header-inner">
        <q-btn
          flat
          round
          icon="arrow_back"
          class="back-btn"
          aria-label="Voltar à campanha"
          :to="campaignPath"
        />
        <h1>Agendar Coleta</h1>
      </div>
    </header>

    <!-- Loading / Error / Not Found States -->
    <div v-if="flow.loading.value" class="schedule-state" role="status" aria-live="polite">
      <q-spinner color="primary" size="2.5rem" aria-label="Carregando formulário" />
      <p>Carregando formulário de agendamento...</p>
    </div>

    <div v-else-if="flow.notFound.value" class="schedule-state schedule-state-card campaign-surface">
      <q-icon name="search_off" size="3rem" color="primary" aria-hidden="true" />
      <h2>Campanha não encontrada</h2>
      <p>Ela pode ter sido encerrada ou não estar mais disponível para agendamento.</p>
      <q-btn unelevated no-caps color="primary" label="Voltar ao mural" to="/" />
    </div>

    <div
      v-else-if="flow.errorMessage.value && !flow.campaign.value"
      class="schedule-state schedule-state-card campaign-surface"
      role="alert"
    >
      <q-icon name="error_outline" size="3rem" color="negative" aria-hidden="true" />
      <h2>Não foi possível carregar o agendamento</h2>
      <p>{{ flow.errorMessage.value }}</p>
      <q-btn unelevated no-caps color="primary" label="Tentar novamente" @click="flow.reload" />
    </div>

    <!-- Confirmation Splash (Aligned with confirma-o-de-agendamento prototype) -->
    <main v-else-if="flow.createdSchedule.value" class="confirmation-wrapper">
      <div class="confirmation-pattern" aria-hidden="true" />
      <div class="confirmation-glow confirmation-glow-top" aria-hidden="true" />
      <div class="confirmation-glow confirmation-glow-bottom" aria-hidden="true" />

      <section class="confirmation-card" aria-labelledby="confirmation-title">
        <div class="confirmation-icon-wrap" aria-hidden="true">
          <div class="confirmation-icon-ping" />
          <q-icon name="check_circle" size="52px" />
        </div>

        <h1 id="confirmation-title" class="confirmation-title">
          Agendamento registrado com sucesso!
        </h1>

        <div class="confirmation-status-row">
          <span class="status-pill status-pill-pending">
            <q-icon name="schedule" size="16px" aria-hidden="true" />
            {{ formatScheduleStatus(flow.createdSchedule.value.status) }}
          </span>
        </div>

        <div class="protocol-bar" data-cy="confirmation-protocol">
          <div>
            <span class="summary-eyebrow">Protocolo do Agendamento</span>
            <code class="protocol-code">{{ flow.createdSchedule.value.id }}</code>
            <small class="protocol-short">Referência curta: {{ formatShortProtocol(flow.createdSchedule.value.id) }}</small>
          </div>
          <q-btn
            flat
            dense
            no-caps
            color="primary"
            :icon="copiedId ? 'check' : 'content_copy'"
            :label="copiedId ? 'Copiado' : 'Copiar ID'"
            @click="copyProtocolId"
          />
        </div>

        <!-- Bento Summary -->
        <div class="summary-bento">
          <div class="summary-bento-header">
            <h2>
              <q-icon name="receipt_long" size="22px" aria-hidden="true" />
              Resumo da Solicitação
            </h2>
            <span v-if="flow.campaign.value" class="summary-campaign-tag">
              {{ flow.campaign.value.title }}
            </span>
          </div>

          <div class="summary-bento-grid">
            <div class="summary-block">
              <span class="summary-eyebrow">Itens Declarados</span>
              <div class="summary-detail">
                <q-icon name="inventory_2" size="20px" aria-hidden="true" />
                <ul class="summary-items-list">
                  <li v-for="item in flow.createdSchedule.value.items" :key="item.itemId">
                    <strong>{{ formatCampaignQuantity(item.expectedQuantity) }} {{ item.unit }}</strong>
                    de {{ item.name }}
                  </li>
                </ul>
              </div>
            </div>

            <div class="summary-block">
              <span class="summary-eyebrow">Data e Turno</span>
              <div class="summary-detail">
                <q-icon name="event_available" size="20px" aria-hidden="true" />
                <div>
                  <div>{{ formatCampaignDate(flow.createdSchedule.value.collectionDate ?? '') }}</div>
                  <strong v-if="flow.createdSchedule.value.shift">
                    {{ formatScheduleShift(flow.createdSchedule.value.shift) }}
                  </strong>
                </div>
              </div>
            </div>

            <div v-if="flow.createdSchedule.value.address" class="summary-block summary-address-box">
              <span class="summary-eyebrow">Endereço de Coleta</span>
              <div class="summary-detail">
                <q-icon name="location_on" size="20px" aria-hidden="true" />
                <div>
                  <div>
                    {{ flow.createdSchedule.value.address.street }}<span v-if="flow.createdSchedule.value.address.number">, {{ flow.createdSchedule.value.address.number }}</span><span v-if="flow.createdSchedule.value.address.complement"> - {{ flow.createdSchedule.value.address.complement }}</span>
                  </div>
                  <div class="summary-muted">
                    {{ flow.createdSchedule.value.address.district }}, {{ flow.createdSchedule.value.address.city }} - {{ flow.createdSchedule.value.address.state }} · CEP: {{ formatZipCode(flow.createdSchedule.value.address.zipCode) }}
                  </div>
                  <div v-if="flow.createdSchedule.value.address.reference" class="summary-muted">
                    Referência: {{ flow.createdSchedule.value.address.reference }}
                  </div>
                </div>
              </div>
            </div>

            <div v-if="flow.createdSchedule.value.notes" class="summary-block summary-notes-box">
              <span class="summary-eyebrow">Observações</span>
              <div class="summary-detail">
                <q-icon name="notes" size="20px" aria-hidden="true" />
                <p class="summary-notes-text">{{ flow.createdSchedule.value.notes }}</p>
              </div>
            </div>
          </div>
        </div>

        <div class="confirmation-notice" role="status">
          <q-icon name="info" size="22px" aria-hidden="true" />
          <p>
            Você receberá a atualização de status no seu histórico assim que a ONG confirmar a viabilidade da coleta no horário selecionado.
          </p>
        </div>

        <q-btn
          unelevated
          no-caps
          class="download-receipt-btn"
          :icon="downloadState === 'done' ? 'check' : 'download'"
          :label="downloadState === 'done' ? 'Comprovante baixado!' : 'Baixar Comprovante de Agendamento (PDF)'"
          data-cy="download-schedule-receipt"
          @click="handleDownloadConfirmationPdf"
        />

        <div class="confirmation-actions">
          <q-btn
            outline
            no-caps
            color="primary"
            class="action-btn-secondary"
            label="Ver meus agendamentos"
            to="/historico"
            data-cy="go-to-history"
          />
          <q-btn
            unelevated
            no-caps
            class="action-btn-primary"
            label="Voltar ao Mural"
            to="/"
          />
        </div>

        <router-link :to="campaignPath" class="campaign-back-link">
          Voltar para os detalhes da campanha
        </router-link>
      </section>
    </main>

    <!-- Scheduling Form (Aligned with agendamento-de-coleta prototype) -->
    <main v-else-if="flow.campaign.value" class="schedule-form-container">
      <!-- Context Banner -->
      <div class="context-banner" role="region" aria-label="Campanha vinculada">
        <q-icon name="campaign" size="26px" color="primary" aria-hidden="true" />
        <div>
          <p class="context-eyebrow">Vinculado à Campanha</p>
          <p class="context-title">{{ flow.campaign.value.title }}</p>
        </div>
      </div>

      <q-banner
        v-if="flow.campaignUnavailableReason.value"
        rounded
        class="warning-banner"
        role="alert"
      >
        <template #avatar><q-icon name="warning" /></template>
        {{ flow.campaignUnavailableReason.value }}
        <template #action>
          <q-btn flat no-caps label="Voltar à campanha" :to="campaignPath" />
        </template>
      </q-banner>

      <q-form novalidate class="schedule-form" @submit.prevent="flow.submit">
        <!-- Section 1: O que você vai doar? -->
        <section class="form-card" aria-labelledby="section-items-title">
          <h2 id="section-items-title" class="section-heading">
            <q-icon name="inventory_2" size="24px" aria-hidden="true" />
            O que você vai doar?
          </h2>

          <div v-if="flow.draft.value.items.length === 0" class="warning-inline" role="status">
            <q-icon name="warning" size="20px" aria-hidden="true" />
            <span>
              {{ flow.fieldErrors.value.items || 'Nenhum item adicionado. Adicione ao menos um item aceito pela campanha.' }}
            </span>
          </div>

          <div class="items-stack">
            <div
              v-for="(item, index) in flow.draft.value.items"
              :key="index"
              class="item-entry"
              :class="{ 'item-entry--invalid': Boolean(flow.fieldErrors.value.itemRows[index]) }"
              :data-cy="`item-row-${index}`"
            >
              <div class="item-row">
                <div class="item-field-select">
                  <label class="sr-only" :for="`schedule-item-${index}`">Item {{ index + 1 }}</label>
                  <q-select
                    :for="`schedule-item-${index}`"
                    v-model="item.itemId"
                    outlined
                    emit-value
                    map-options
                    bg-color="white"
                    placeholder="Selecione um item"
                    :aria-label="`Item da doação ${index + 1}`"
                    :options="flow.getItemOptionsForRow(index)"
                    :error="Boolean(flow.fieldErrors.value.itemRows[index]?.itemId)"
                    :error-message="flow.fieldErrors.value.itemRows[index]?.itemId"
                    :hide-bottom-space="!flow.fieldErrors.value.itemRows[index]?.itemId"
                    :disable="flow.submitting.value || Boolean(flow.campaignUnavailableReason.value)"
                    :data-cy="`item-select-${index}`"
                  />
                </div>

                <div class="item-field-qty">
                  <label class="sr-only" :for="`schedule-qty-${index}`">Quantidade {{ index + 1 }}</label>
                  <q-input
                    :for="`schedule-qty-${index}`"
                    v-model="item.quantity"
                    outlined
                    bg-color="white"
                    inputmode="decimal"
                    placeholder="Qtd"
                    :aria-label="`Quantidade do item ${index + 1}`"
                    input-class="text-center"
                    :error="Boolean(flow.fieldErrors.value.itemRows[index]?.quantity)"
                    :error-message="flow.fieldErrors.value.itemRows[index]?.quantity"
                    :hide-bottom-space="!flow.fieldErrors.value.itemRows[index]?.quantity"
                    :disable="flow.submitting.value || Boolean(flow.campaignUnavailableReason.value)"
                    :data-cy="`item-qty-${index}`"
                  />
                </div>

                <button
                  type="button"
                  class="remove-item-btn"
                  :aria-label="`Remover item ${index + 1}`"
                  :disabled="flow.submitting.value"
                  :data-cy="`remove-item-${index}`"
                  @click="flow.removeItem(index)"
                >
                  <q-icon name="delete" size="22px" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>

          <button
            type="button"
            class="add-item-btn"
            :disabled="flow.submitting.value || Boolean(flow.campaignUnavailableReason.value)"
            data-cy="add-item-btn"
            @click="flow.addItem"
          >
            <q-icon name="add" size="22px" aria-hidden="true" />
            Adicionar outro item
          </button>
        </section>

        <!-- Section 2: Endereço de coleta -->
        <section class="form-card" aria-labelledby="section-address-title">
          <h2 id="section-address-title" class="section-heading">
            <q-icon name="location_on" size="24px" aria-hidden="true" />
            Endereço de coleta
          </h2>

          <div class="segmented-toggle" role="group" aria-label="Modo de endereço de coleta">
            <button
              type="button"
              class="segmented-option"
              :class="{ 'segmented-option--active': flow.draft.value.addressMode === 'profile' }"
              :aria-pressed="flow.draft.value.addressMode === 'profile'"
              data-cy="address-mode-profile"
              @click="flow.draft.value.addressMode = 'profile'"
            >
              Usar meu endereço
            </button>
            <button
              type="button"
              class="segmented-option"
              :class="{ 'segmented-option--active': flow.draft.value.addressMode === 'new' }"
              :aria-pressed="flow.draft.value.addressMode === 'new'"
              data-cy="address-mode-new"
              @click="flow.draft.value.addressMode = 'new'"
            >
              Novo endereço
            </button>
          </div>

          <!-- Profile Address Preview -->
          <div
            v-if="flow.draft.value.addressMode === 'profile' && flow.profileAddress.value"
            class="address-preview-card"
            data-cy="profile-address-preview"
          >
            <div class="address-home-badge" aria-hidden="true">
              <q-icon name="home" size="22px" />
            </div>
            <div class="address-preview-copy">
              <p class="address-line-main">
                {{ flow.profileAddress.value.street }}<span v-if="flow.profileAddress.value.number">, {{ flow.profileAddress.value.number }}</span>
              </p>
              <p class="address-line-sub">
                <span v-if="flow.profileAddress.value.complement">{{ flow.profileAddress.value.complement }} - </span>{{ flow.profileAddress.value.district }}, {{ flow.profileAddress.value.city }} - {{ flow.profileAddress.value.state }}
              </p>
              <p class="address-line-sub">
                CEP: {{ formatZipCode(flow.profileAddress.value.zipCode) }}
                <span v-if="flow.profileAddress.value.reference"> · Ref.: {{ flow.profileAddress.value.reference }}</span>
              </p>
            </div>
          </div>

          <div
            v-else-if="flow.draft.value.addressMode === 'profile'"
            class="warning-inline warning-inline--spaced"
            role="alert"
            data-cy="missing-profile-address"
          >
            <q-icon name="warning" size="20px" aria-hidden="true" />
            <div class="warning-inline-body">
              <p>Você não possui endereço cadastrado no perfil. Informe um novo endereço para concluir o agendamento.</p>
              <div class="warning-inline-actions">
                <button
                  type="button"
                  class="inline-link-btn"
                  @click="flow.draft.value.addressMode = 'new'"
                >
                  Informar novo endereço
                </button>
                <router-link to="/perfil" class="inline-link-btn">
                  Ir para Meu Perfil
                </router-link>
              </div>
            </div>
          </div>

          <!-- New Address Fields -->
          <div v-else class="address-grid">
            <div class="field-group field-span-2">
              <label for="addr-street" class="field-label">Rua / Logradouro *</label>
              <q-input
                for="addr-street"
                v-model="flow.draft.value.address.street"
                outlined
                bg-color="white"
                placeholder="Ex.: Rua Epitácio Pessoa"
                maxlength="255"
                :error="Boolean(flow.fieldErrors.value.address.street)"
                :error-message="flow.fieldErrors.value.address.street"
                :hide-bottom-space="!flow.fieldErrors.value.address.street"
                data-cy="addr-street"
              />
            </div>

            <div class="field-group">
              <label for="addr-number" class="field-label">Número</label>
              <q-input
                for="addr-number"
                v-model="flow.draft.value.address.number"
                outlined
                bg-color="white"
                placeholder="Ex.: 123"
                maxlength="20"
                hide-bottom-space
                data-cy="addr-number"
              />
            </div>

            <div class="field-group">
              <label for="addr-complement" class="field-label">Complemento</label>
              <q-input
                for="addr-complement"
                v-model="flow.draft.value.address.complement"
                outlined
                bg-color="white"
                placeholder="Ex.: Apto 4B"
                maxlength="255"
                hide-bottom-space
                data-cy="addr-complement"
              />
            </div>

            <div class="field-group">
              <label for="addr-district" class="field-label">Bairro *</label>
              <q-input
                for="addr-district"
                v-model="flow.draft.value.address.district"
                outlined
                bg-color="white"
                placeholder="Ex.: Centro"
                maxlength="100"
                :error="Boolean(flow.fieldErrors.value.address.district)"
                :error-message="flow.fieldErrors.value.address.district"
                :hide-bottom-space="!flow.fieldErrors.value.address.district"
                data-cy="addr-district"
              />
            </div>

            <div class="field-group">
              <label for="addr-city" class="field-label">Cidade *</label>
              <q-input
                for="addr-city"
                v-model="flow.draft.value.address.city"
                outlined
                bg-color="white"
                placeholder="Ex.: Quixadá"
                maxlength="100"
                :error="Boolean(flow.fieldErrors.value.address.city)"
                :error-message="flow.fieldErrors.value.address.city"
                :hide-bottom-space="!flow.fieldErrors.value.address.city"
                data-cy="addr-city"
              />
            </div>

            <div class="field-group">
              <label for="addr-state" class="field-label">UF *</label>
              <q-input
                for="addr-state"
                :model-value="flow.draft.value.address.state"
                outlined
                bg-color="white"
                placeholder="CE"
                maxlength="2"
                :error="Boolean(flow.fieldErrors.value.address.state)"
                :error-message="flow.fieldErrors.value.address.state"
                :hide-bottom-space="!flow.fieldErrors.value.address.state"
                data-cy="addr-state"
                @update:model-value="onStateInput"
              />
            </div>

            <div class="field-group">
              <label for="addr-zip" class="field-label">CEP *</label>
              <q-input
                for="addr-zip"
                v-model="flow.draft.value.address.zipCode"
                outlined
                bg-color="white"
                placeholder="63900-000"
                mask="#####-###"
                :error="Boolean(flow.fieldErrors.value.address.zipCode)"
                :error-message="flow.fieldErrors.value.address.zipCode"
                :hide-bottom-space="!flow.fieldErrors.value.address.zipCode"
                data-cy="addr-zip"
              />
            </div>

            <div class="field-group field-span-2">
              <label for="addr-reference" class="field-label">Ponto de referência</label>
              <q-input
                for="addr-reference"
                v-model="flow.draft.value.address.reference"
                outlined
                bg-color="white"
                placeholder="Ex.: Próximo à praça central"
                maxlength="255"
                hide-bottom-space
                data-cy="addr-reference"
              />
            </div>
          </div>
        </section>

        <!-- Section 3: Data e horário -->
        <section class="form-card" aria-labelledby="section-datetime-title">
          <h2 id="section-datetime-title" class="section-heading">
            <q-icon name="calendar_month" size="24px" aria-hidden="true" />
            Data e horário
          </h2>

          <div class="datetime-stack">
            <div class="field-group">
              <label for="schedule-date" class="field-label">Data da Coleta *</label>
              <q-input
                for="schedule-date"
                v-model="flow.draft.value.collectionDate"
                outlined
                bg-color="white"
                type="date"
                :min="flow.earliestDate.value"
                :max="flow.campaign.value.endsAt ?? undefined"
                :error="Boolean(flow.fieldErrors.value.collectionDate)"
                :error-message="flow.fieldErrors.value.collectionDate"
                :hide-bottom-space="!flow.fieldErrors.value.collectionDate"
                data-cy="collection-date"
              />
            </div>

            <div class="field-group">
              <span id="shift-label" class="field-label">Turno de Preferência *</span>
              <div
                class="shift-grid"
                role="radiogroup"
                aria-labelledby="shift-label"
                :aria-invalid="Boolean(flow.fieldErrors.value.shift)"
              >
                <button
                  type="button"
                  role="radio"
                  class="shift-card"
                  :class="{
                    'shift-card--active': flow.draft.value.shift === 'MANHA',
                    'shift-card--error': Boolean(flow.fieldErrors.value.shift),
                  }"
                  :aria-checked="flow.draft.value.shift === 'MANHA'"
                  :disabled="flow.isShiftUnavailable('MANHA')"
                  data-cy="shift-manha"
                  @click="flow.draft.value.shift = 'MANHA'"
                >
                  <q-icon name="light_mode" size="20px" aria-hidden="true" />
                  <span>Manhã<small v-if="flow.isShiftUnavailable('MANHA')" class="shift-closed"> (encerrado)</small></span>
                </button>
                <button
                  type="button"
                  role="radio"
                  class="shift-card"
                  :class="{
                    'shift-card--active': flow.draft.value.shift === 'TARDE',
                    'shift-card--error': Boolean(flow.fieldErrors.value.shift),
                  }"
                  :aria-checked="flow.draft.value.shift === 'TARDE'"
                  :disabled="flow.isShiftUnavailable('TARDE')"
                  data-cy="shift-tarde"
                  @click="flow.draft.value.shift = 'TARDE'"
                >
                  <q-icon name="wb_twilight" size="20px" aria-hidden="true" />
                  <span>Tarde<small v-if="flow.isShiftUnavailable('TARDE')" class="shift-closed"> (encerrado)</small></span>
                </button>
              </div>
              <p v-if="flow.fieldErrors.value.shift" class="field-error-text" role="alert">
                {{ flow.fieldErrors.value.shift }}
              </p>
              <p class="shift-hint">* Manhã: 08:00 às 12:00 | Tarde: 13:00 às 17:00</p>
            </div>

            <div class="field-group">
              <div class="field-label-row">
                <label for="schedule-notes" class="field-label">Observações (opcional)</label>
                <small class="char-counter">{{ flow.draft.value.notes.length }} / 1000</small>
              </div>
              <q-input
                for="schedule-notes"
                v-model="flow.draft.value.notes"
                outlined
                bg-color="white"
                type="textarea"
                rows="3"
                placeholder="Instruções adicionais para a equipe de coleta (portão, interfone, melhor horário)..."
                maxlength="1000"
                :error="Boolean(flow.fieldErrors.value.notes)"
                :error-message="flow.fieldErrors.value.notes"
                :hide-bottom-space="!flow.fieldErrors.value.notes"
                data-cy="schedule-notes"
              />
            </div>
          </div>
        </section>

        <!-- Form Error Summary -->
        <q-banner
          v-if="flow.errorMessage.value"
          rounded
          class="form-error-banner"
          role="alert"
          aria-live="assertive"
          data-cy="schedule-error-banner"
        >
          <template #avatar><q-icon name="error" color="negative" /></template>
          {{ flow.errorMessage.value }}
        </q-banner>

        <!-- Action Area -->
        <div class="action-area">
          <q-btn
            type="submit"
            unelevated
            no-caps
            icon="check_circle"
            class="submit-cta"
            label="Confirmar Agendamento"
            :loading="flow.submitting.value"
            :disable="flow.submitting.value || Boolean(flow.campaignUnavailableReason.value)"
            data-cy="submit-schedule"
          />
          <p class="action-helper">
            Ao confirmar, nossa equipe logística será notificada.
          </p>
        </div>
      </q-form>
    </main>
  </q-page>
</template>

<style scoped>
.schedule-page {
  min-height: 100vh;
  background: var(--campaign-surface);
  color: var(--campaign-text);
  padding-bottom: 64px;
}

.schedule-page--confirmation {
  padding-bottom: 0;
  display: flex;
  align-items: center;
  justify-content: center;
}

/* Transactional Header */
.schedule-header {
  position: sticky;
  top: 0;
  z-index: 40;
  background: var(--campaign-surface);
  border-bottom: 1px solid var(--campaign-border);
  box-shadow: 0 1px 4px rgb(0 40 142 / 6%);
}

.schedule-header-inner {
  display: flex;
  align-items: center;
  gap: 16px;
  height: 64px;
  max-width: 768px;
  margin: 0 auto;
  padding: 0 16px;
}

.schedule-header h1 {
  margin: 0;
  font-size: 20px;
  font-weight: 600;
  line-height: 28px;
  color: var(--campaign-text);
}

.back-btn {
  width: 48px;
  height: 48px;
  color: var(--campaign-muted);
}

/* Main Container */
.schedule-form-container {
  max-width: 768px;
  margin: 0 auto;
  padding: 24px 16px 40px;
  display: flex;
  flex-direction: column;
  gap: 24px;
}

/* Context Banner */
.context-banner {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 16px;
  background: var(--campaign-surface-low);
  border: 1px solid #c4c5d5;
  border-radius: 12px;
}

.context-eyebrow {
  margin: 0;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--campaign-muted);
}

.context-title {
  margin: 2px 0 0;
  font-size: 15px;
  font-weight: 700;
  color: var(--campaign-text);
}

.schedule-form {
  display: flex;
  flex-direction: column;
  gap: 24px;
}

/* Section Cards */
.form-card {
  background: #fff;
  border-radius: 16px;
  box-shadow: var(--campaign-shadow);
  padding: 24px;
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.section-heading {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0;
  font-size: 20px;
  font-weight: 600;
  line-height: 28px;
  color: var(--campaign-text);
}

.section-heading .q-icon {
  color: var(--q-primary);
}

/* Section 1: Items */
.items-stack {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.item-entry {
  border-radius: 10px;
  transition: background-color 150ms ease;
}

.item-entry--invalid {
  padding: 10px;
  background: #fff5f5;
  border: 1px dashed #ba1a1a;
}

.item-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 112px 48px;
  gap: 12px;
  align-items: start;
}

.item-field-select :deep(.q-field__control),
.item-field-qty :deep(.q-field__control) {
  min-height: 48px;
  border-radius: 8px;
}

.remove-item-btn {
  width: 48px;
  height: 48px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: #757684;
  cursor: pointer;
  transition: background-color 150ms ease, color 150ms ease;
}

.remove-item-btn:hover:not(:disabled) {
  background: #ffdad6;
  color: #ba1a1a;
}

.remove-item-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.add-item-btn {
  width: 100%;
  min-height: 48px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  border: 2px dashed var(--q-primary);
  border-radius: 8px;
  background: transparent;
  color: var(--q-primary);
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 150ms ease;
}

.add-item-btn:hover:not(:disabled) {
  background: var(--campaign-surface-low);
}

.add-item-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

/* Section 2: Address */
.segmented-toggle {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  padding: 4px;
  background: var(--campaign-surface-low);
  border: 1px solid #c4c5d5;
  border-radius: 10px;
}

.segmented-option {
  min-height: 42px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--campaign-muted);
  font: inherit;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 150ms ease, color 150ms ease, box-shadow 150ms ease;
}

.segmented-option:hover:not(.segmented-option--active) {
  background: #dee9fc;
}

.segmented-option--active {
  background: #fff;
  color: var(--q-primary);
  font-weight: 700;
  box-shadow: 0 2px 6px rgb(0 40 142 / 12%);
}

.address-preview-card {
  display: flex;
  align-items: flex-start;
  gap: 14px;
  padding: 16px;
  background: #fff;
  border: 1px solid #c4c5d5;
  border-radius: 10px;
}

.address-home-badge {
  width: 40px;
  height: 40px;
  flex: none;
  display: grid;
  place-items: center;
  border-radius: 999px;
  background: #1e40af;
  color: #dbe4ff;
}

.address-preview-copy p {
  margin: 0;
}

.address-line-main {
  font-size: 15px;
  font-weight: 600;
  color: var(--campaign-text);
}

.address-line-sub {
  margin-top: 2px !important;
  font-size: 14px;
  color: var(--campaign-muted);
}

.address-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
}

.field-span-2 {
  grid-column: 1 / -1;
}

/* Labels & Fields */
.field-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.field-label-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.field-label {
  font-size: 14px;
  font-weight: 500;
  color: var(--campaign-muted);
}

.char-counter {
  font-size: 12px;
  color: #757684;
}

.field-group :deep(.q-field__control) {
  border-radius: 8px;
}

.field-error-text {
  margin: 2px 0 0;
  font-size: 12px;
  font-weight: 500;
  color: #ba1a1a;
}

/* Section 3: Date & Shift */
.datetime-stack {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.shift-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

.shift-card {
  min-height: 48px;
  padding: 0 12px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  border: 1px solid #c4c5d5;
  border-radius: 8px;
  background: var(--campaign-surface);
  color: var(--campaign-muted);
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  transition: all 150ms ease;
}

.shift-card .q-icon {
  flex: none;
}

.shift-card:hover:not(.shift-card--active):not(:disabled) {
  background: #e6eeff;
  border-color: var(--q-primary);
}

.shift-card:disabled {
  background: #eff4ff;
  border-color: #d9e3f6;
  color: #8b8d9c;
  opacity: 0.72;
  cursor: not-allowed;
}

.shift-closed {
  font-weight: 400;
  font-size: 12px;
}

.shift-card--active {
  background: #1e40af;
  border-color: var(--q-primary);
  color: #fff;
  box-shadow: 0 4px 10px rgb(0 40 142 / 22%);
}

.shift-card--error {
  border-color: #ba1a1a;
}

.shift-hint {
  margin: 2px 0 0;
  font-size: 12px;
  color: var(--campaign-muted);
}

/* Warning & Error Banners */
.warning-banner {
  background: #fff8e1;
  color: #795548;
  border: 1px solid #ffe082;
}

.warning-inline {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 12px 14px;
  background: #fff8e1;
  color: #795548;
  border: 1px solid #ffe082;
  border-radius: 10px;
  font-size: 14px;
}

.warning-inline--spaced p {
  margin: 0 0 8px;
}

.warning-inline-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
}

.inline-link-btn {
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--q-primary);
  font: inherit;
  font-size: 14px;
  font-weight: 700;
  text-decoration: underline;
  cursor: pointer;
}

.form-error-banner {
  background: #ffdad6;
  color: #93000a;
  border: 1px solid #f4b4ad;
}

/* Submit CTA */
.action-area {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding-top: 4px;
}

.submit-cta {
  width: 100%;
  min-height: 52px;
  border-radius: 10px;
  background: #fd761a !important;
  color: #341100 !important;
  font-size: 17px;
  font-weight: 700;
  box-shadow: 0 4px 12px rgb(157 67 0 / 25%);
  transition: background-color 150ms ease, color 150ms ease;
}

.submit-cta:hover:not(:disabled) {
  background: #9d4300 !important;
  color: #fff !important;
}

.action-helper {
  margin: 0;
  font-size: 13px;
  color: var(--campaign-muted);
  text-align: center;
}

/* Confirmation Splash */
.confirmation-wrapper {
  position: relative;
  width: 100%;
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 32px 16px;
  overflow: hidden;
}

.confirmation-pattern {
  position: absolute;
  inset: 0;
  background-image: radial-gradient(#c4c5d5 1px, transparent 1px);
  background-size: 24px 24px;
  opacity: 0.35;
  pointer-events: none;
}

.confirmation-glow {
  position: absolute;
  border-radius: 999px;
  filter: blur(90px);
  opacity: 0.3;
  pointer-events: none;
}

.confirmation-glow-top {
  top: -10%;
  left: -10%;
  width: 38vw;
  height: 38vw;
  background: #dde1ff;
}

.confirmation-glow-bottom {
  right: -10%;
  bottom: -10%;
  width: 30vw;
  height: 30vw;
  background: #ffdbca;
}

.confirmation-card {
  position: relative;
  z-index: 2;
  width: 100%;
  max-width: 680px;
  background: #fff;
  border: 1px solid rgb(196 197 213 / 40%);
  border-radius: 16px;
  box-shadow: 0 12px 28px rgb(0 40 142 / 15%);
  padding: 36px 32px;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
}

.confirmation-icon-wrap {
  position: relative;
  width: 92px;
  height: 92px;
  display: grid;
  place-items: center;
  border-radius: 999px;
  background: #1e40af;
  color: #dbe4ff;
  box-shadow: 0 6px 16px rgb(0 40 142 / 22%);
  outline: 6px solid rgb(184 196 255 / 35%);
  margin-bottom: 24px;
}

.confirmation-title {
  margin: 0 0 14px;
  font-size: clamp(24px, 3vw, 32px);
  font-weight: 700;
  line-height: 1.25;
  letter-spacing: -0.02em;
  color: var(--campaign-text);
}

.confirmation-status-row {
  margin-bottom: 20px;
}

.status-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 16px;
  border-radius: 999px;
  font-size: 14px;
  font-weight: 600;
}

.status-pill-pending {
  background: #ffdbca;
  color: #783200;
  border: 1px solid rgb(255 182 144 / 65%);
}

.protocol-bar {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 16px;
  margin-bottom: 20px;
  background: #e6eeff;
  border: 1px solid #c4c5d5;
  border-radius: 10px;
  text-align: left;
}

.protocol-code {
  display: block;
  margin-top: 2px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 13px;
  color: var(--campaign-text);
  word-break: break-all;
}

.protocol-short {
  display: block;
  margin-top: 2px;
  font-size: 12px;
  color: var(--campaign-muted);
}

/* Bento Summary */
.summary-bento {
  width: 100%;
  background: var(--campaign-surface-low);
  border: 1px solid rgb(196 197 213 / 45%);
  border-radius: 12px;
  overflow: hidden;
  text-align: left;
  margin-bottom: 20px;
}

.summary-bento-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 14px 20px;
  background: rgb(217 227 246 / 45%);
  border-bottom: 1px solid rgb(196 197 213 / 40%);
}

.summary-bento-header h2 {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  color: var(--campaign-text);
}

.summary-bento-header .q-icon {
  color: var(--q-primary);
}

.summary-campaign-tag {
  font-size: 12px;
  font-weight: 600;
  padding: 4px 10px;
  border-radius: 999px;
  background: #fff;
  color: var(--q-primary);
  border: 1px solid #c4c5d5;
}

.summary-bento-grid {
  padding: 20px;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 20px;
}

.summary-block {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.summary-eyebrow {
  display: block;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--campaign-muted);
}

.summary-detail {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  font-size: 15px;
  line-height: 1.5;
  color: var(--campaign-text);
}

.summary-detail .q-icon {
  flex: none;
  margin-top: 2px;
  color: var(--q-primary);
}

.summary-items-list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.summary-address-box,
.summary-notes-box {
  grid-column: 1 / -1;
  padding: 14px 16px;
  background: var(--campaign-surface);
  border: 1px solid rgb(196 197 213 / 35%);
  border-radius: 10px;
}

.summary-muted {
  color: var(--campaign-muted);
  font-size: 14px;
}

.summary-notes-text {
  margin: 0;
  white-space: pre-line;
  overflow-wrap: anywhere;
}

.confirmation-notice {
  width: 100%;
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 14px 16px;
  margin-bottom: 20px;
  background: rgb(222 233 252 / 55%);
  border: 1px solid #dde1ff;
  border-radius: 10px;
  text-align: left;
  color: var(--campaign-muted);
  font-size: 14px;
}

.confirmation-notice .q-icon {
  color: var(--q-primary);
  flex: none;
  margin-top: 2px;
}

.confirmation-notice p {
  margin: 0;
  line-height: 1.5;
}

.download-receipt-btn {
  width: 100%;
  min-height: 48px;
  margin-bottom: 14px;
  border-radius: 8px;
  background: var(--q-primary) !important;
  color: #fff !important;
  font-weight: 600;
}

.confirmation-actions {
  width: 100%;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

.action-btn-secondary,
.action-btn-primary {
  min-height: 48px;
  border-radius: 8px;
  font-weight: 700;
}

.action-btn-primary {
  background: var(--q-secondary) !important;
  color: #fff !important;
  box-shadow: 0 4px 12px rgb(157 67 0 / 22%);
}

.campaign-back-link {
  margin-top: 16px;
  font-size: 14px;
  font-weight: 600;
  color: var(--q-primary);
  text-decoration: none;
}

.campaign-back-link:hover {
  text-decoration: underline;
}

/* States */
.schedule-state {
  max-width: 560px;
  margin: 72px auto;
  padding: 36px 24px;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
}

.schedule-state h2 {
  margin: 0;
  font-size: 22px;
  font-weight: 700;
}

.schedule-state p {
  margin: 0;
  color: var(--campaign-muted);
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
}

:deep(:focus-visible) {
  outline: 3px solid #9d4300;
  outline-offset: 2px;
}

@media (max-width: 640px) {
  .form-card {
    padding: 18px;
  }

  .item-row {
    grid-template-columns: 1fr auto;
  }

  .item-field-select {
    grid-column: 1 / -1;
  }

  .address-grid,
  .summary-bento-grid,
  .confirmation-actions {
    grid-template-columns: 1fr;
  }

  .confirmation-card {
    padding: 24px 18px;
  }

  .protocol-bar {
    flex-direction: column;
    align-items: flex-start;
  }
}
</style>
