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
  <q-page class="campaign-page">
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
      <header>
        <div class="detail-cover">
          <q-img
            v-if="detail.campaign.value.photoUrl && !imageFailed"
            :src="detail.campaign.value.photoUrl"
            :alt="detail.campaign.value.title"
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
        <div class="detail-intro campaign-surface">
          <div class="campaign-eyebrow">Campanha de arrecadação</div>
          <h1>{{ detail.campaign.value.title }}</h1>
          <div class="detail-dates">
            Início: {{ formatCampaignDate(detail.campaign.value.startsAt) }}
            <span v-if="detail.campaign.value.endsAt">
              · Encerramento: {{ formatCampaignDate(detail.campaign.value.endsAt) }}
            </span>
          </div>
        </div>
      </header>

      <section class="about-section campaign-surface" aria-labelledby="campaign-about-title">
        <h2 id="campaign-about-title" class="campaign-section-title">Sobre esta campanha</h2>
        <p class="campaign-description">{{ detail.campaign.value.description }}</p>
      </section>

      <section class="q-mt-xl" aria-labelledby="campaign-items-title">
        <div class="campaign-eyebrow q-mb-sm">Metas da campanha</div>
        <h2 id="campaign-items-title" class="campaign-section-title q-mb-lg">Itens necessários</h2>

        <q-banner v-if="detail.campaign.value.items.length === 0" rounded class="bg-blue-1 text-primary" role="status">
          Itens necessários ainda não cadastrados.
        </q-banner>

        <ul v-else class="campaign-items">
          <li v-for="item in detail.campaign.value.items" :key="item.itemId">
            <q-card flat class="campaign-item-card campaign-surface">
              <q-card-section>
                <div class="item-icon"><q-icon name="inventory_2" size="1.5rem" aria-hidden="true" /></div>
                <h3 class="text-h6 q-mt-md q-mb-sm">{{ item.name }}</h3>
                <div class="item-amounts">
                  <span>{{ formatCampaignQuantity(item.receivedQuantity) }} de {{ formatCampaignQuantity(item.targetQuantity) }} {{ item.unit }}</span>
                  <strong>{{ formatCampaignPercentage(item.percentage) }}%</strong>
                </div>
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
                <div class="text-caption text-grey-7 q-mt-sm">{{ formatCampaignPercentage(item.percentage) }}% da meta arrecadada</div>
              </q-card-section>
            </q-card>
          </li>
        </ul>
      </section>
    </article>
  </q-page>
</template>

<style scoped>
.detail-cover { height: clamp(240px, 36vw, 420px); overflow: hidden; border-radius: 20px; }
.campaign-photo {
  width: 100%;
  height: 100%;
  overflow: hidden;
}

.campaign-photo-fallback {
  display: grid;
  place-items: center;
  color: var(--q-primary);
  background: var(--campaign-surface-low);
}

.detail-intro { position: relative; width: min(90%, 980px); margin: -50px auto 0; padding: 32px 40px; }
.detail-intro h1 { margin: 8px 0 16px; font-size: clamp(2rem, 4vw, 3rem); font-weight: 700; line-height: 1.15; }
.detail-dates { color: var(--campaign-muted); }
.about-section { margin-top: 32px; padding: 32px 40px; }
.about-section p { margin: 16px 0 0; line-height: 1.7; }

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

.campaign-item-card .q-card__section { padding: 24px; }
.item-icon { display: grid; width: 48px; height: 48px; place-items: center; border-radius: 12px; background: var(--campaign-surface-low); color: var(--q-primary); }
.item-amounts { display: flex; justify-content: space-between; gap: 12px; margin: 20px 0 8px; color: var(--campaign-muted); }
.item-amounts strong { color: var(--q-primary); }

.progress-track {
  height: 0.75rem;
  overflow: hidden;
  border-radius: 999px;
  background: var(--campaign-surface-low);
}

.progress-value {
  height: 100%;
  border-radius: inherit;
  background: var(--q-primary);
  transition: width 180ms ease-out;
}

:deep(:focus-visible) {
  outline: 3px solid #9d4300;
  outline-offset: 2px;
}

@media (prefers-reduced-motion: reduce) {
  .progress-value {
    transition: none;
  }
}

@media (max-width: 599px) {
  .detail-intro { width: calc(100% - 24px); margin-top: -24px; padding: 24px; }
  .about-section { padding: 24px; }
}
</style>
