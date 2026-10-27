<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { formatCampaignDate } from '../utils/campaign-format'
import {
  clampProgress,
  formatCampaignPercentage,
  formatCampaignQuantity,
  getMuralReturnLocation,
  useCampaignDetail,
} from './campaign-detail'

const route = useRoute()
const campaignId = computed(() => String(route.params.id ?? ''))
const detail = useCampaignDetail(campaignId)
const returnLocation = computed(() => getMuralReturnLocation(route.query))
const imageFailed = ref(false)

watch(campaignId, () => { imageFailed.value = false })
</script>

<template>
  <q-page padding>
    <q-btn
      flat
      icon="arrow_back"
      label="Voltar ao mural"
      :to="returnLocation"
      class="q-mb-md"
    />

    <div v-if="detail.loading.value" class="row justify-center q-pa-xl" role="status" aria-live="polite">
      <q-spinner color="primary" size="2.5rem" aria-label="Carregando detalhes da campanha" />
    </div>

    <q-card v-else-if="detail.notFound.value" bordered flat class="q-pa-md" role="status">
      <q-card-section>
        <div class="text-h6">Campanha não encontrada ou indisponível.</div>
        <p class="q-mb-none q-mt-sm">Ela pode ter sido encerrada ou não estar mais pública.</p>
      </q-card-section>
      <q-card-actions align="right">
        <q-btn color="primary" label="Voltar ao mural" :to="returnLocation" />
      </q-card-actions>
    </q-card>

    <q-banner v-else-if="detail.errorMessage.value" rounded class="bg-red-1 text-negative" role="alert" aria-live="assertive">
      <div class="column q-gutter-sm">
        <span>{{ detail.errorMessage.value }}</span>
        <div class="row q-gutter-sm">
          <q-btn flat color="negative" label="Tentar novamente" @click="detail.retry()" />
          <q-btn flat color="primary" label="Voltar ao mural" :to="returnLocation" />
        </div>
      </div>
    </q-banner>

    <article v-else-if="detail.campaign.value" class="campaign-detail">
      <header class="row q-col-gutter-xl items-start">
        <div class="col-12 col-md-5">
          <q-img
            v-if="detail.campaign.value.photoUrl && !imageFailed"
            :src="detail.campaign.value.photoUrl"
            :alt="detail.campaign.value.title"
            ratio="16/10"
            class="campaign-photo"
            @error="imageFailed = true"
          />
          <div
            v-else
            class="campaign-photo campaign-photo-fallback"
            role="img"
            :aria-label="`Imagem não disponível para ${detail.campaign.value.title}`"
          >
            <q-icon name="volunteer_activism" size="4rem" aria-hidden="true" />
          </div>
        </div>
        <div class="col-12 col-md-7">
          <div class="text-overline text-primary">Campanha de arrecadação</div>
          <h1 class="text-h4 q-my-sm">{{ detail.campaign.value.title }}</h1>
          <div class="text-body2 text-grey-8 q-mb-md">
            Início: {{ formatCampaignDate(detail.campaign.value.startsAt) }}
            <span v-if="detail.campaign.value.endsAt">
              · Encerramento: {{ formatCampaignDate(detail.campaign.value.endsAt) }}
            </span>
          </div>
          <p class="text-body1 campaign-description">{{ detail.campaign.value.description }}</p>
        </div>
      </header>

      <section class="q-mt-xl" aria-labelledby="campaign-items-title">
        <h2 id="campaign-items-title" class="text-h5 q-mb-md">Itens necessários</h2>

        <q-banner v-if="detail.campaign.value.items.length === 0" rounded class="bg-blue-1 text-primary" role="status">
          Itens necessários ainda não cadastrados.
        </q-banner>

        <ul v-else class="campaign-items">
          <li v-for="item in detail.campaign.value.items" :key="item.itemId">
            <q-card bordered flat class="campaign-item-card">
              <q-card-section>
                <h3 class="text-h6 q-my-none">{{ item.name }}</h3>
                <p class="text-body2 q-mb-sm q-mt-md">
                  Arrecadado: {{ formatCampaignQuantity(item.receivedQuantity) }} {{ item.unit }}
                  · Meta: {{ formatCampaignQuantity(item.targetQuantity) }} {{ item.unit }}
                  · {{ formatCampaignPercentage(item.percentage) }}% da meta
                </p>
                <div
                  class="progress-track"
                  role="progressbar"
                  :aria-label="`${item.name}: ${formatCampaignQuantity(item.receivedQuantity)} ${item.unit} de ${formatCampaignQuantity(item.targetQuantity)} ${item.unit}, ${formatCampaignPercentage(item.percentage)}% da meta`"
                  aria-valuemin="0"
                  aria-valuemax="100"
                  :aria-valuenow="clampProgress(item.percentage)"
                >
                  <div class="progress-value" :style="{ width: `${clampProgress(item.percentage)}%` }" />
                </div>
              </q-card-section>
            </q-card>
          </li>
        </ul>
      </section>
    </article>
  </q-page>
</template>

<style scoped>
.campaign-photo {
  overflow: hidden;
  border-radius: 0.5rem;
}

.campaign-photo-fallback {
  display: grid;
  aspect-ratio: 16 / 10;
  place-items: center;
  color: var(--q-primary);
  background: #eaf2f8;
}

.campaign-description {
  white-space: pre-line;
  overflow-wrap: anywhere;
}

.campaign-items {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 19rem), 1fr));
  gap: 1rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.campaign-item-card,
.campaign-detail {
  min-width: 0;
}

.progress-track {
  height: 0.75rem;
  overflow: hidden;
  border-radius: 999px;
  background: #e0e5e8;
}

.progress-value {
  height: 100%;
  border-radius: inherit;
  background: var(--q-primary);
  transition: width 180ms ease-out;
}

:deep(:focus-visible) {
  outline: 3px solid #146c94;
  outline-offset: 2px;
}

@media (prefers-reduced-motion: reduce) {
  .progress-value {
    transition: none;
  }
}
</style>
