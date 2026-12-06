<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import { formatCampaignDate } from '../utils/campaign-format'
import { campaignDaysUntil, isCampaignUrgent } from '../utils/campaign-deadline'
import { renderCampaignDescription } from '../utils/campaign-description'
import {
  averageCampaignProgress,
  clampProgress,
  formatCampaignPercentage,
  formatCampaignQuantity,
  getMuralReturnLocation,
  useCampaignDetail,
} from './campaign-detail'

const route = useRoute()
const auth = useAuthStore()
const canSchedule = computed(() => !['ADMINISTRADOR', 'VOLUNTARIO'].includes(auth.user?.role ?? ''))
const campaignId = computed(() => String(route.params.id ?? ''))
const detail = useCampaignDetail(campaignId)
const returnLocation = computed(() => getMuralReturnLocation(route.query))
const imageFailed = ref(false)
const shareMessage = ref('')
const overallProgress = computed(() => averageCampaignProgress(detail.campaign.value?.items ?? []))

const deadline = computed(() => {
  const endDate = detail.campaign.value?.endsAt
  if (!endDate) return null
  const days = campaignDaysUntil(endDate)
  if (days === 0) return 'Encerra hoje'
  if (days === 1) return 'Falta 1 dia'
  if (days !== null && days > 1) return `Faltam ${days} dias`
  return `Até ${formatCampaignDate(endDate)}`
})
const urgent = computed(() => isCampaignUrgent(detail.campaign.value?.endsAt ?? null))

async function shareCampaign() {
  if (!detail.campaign.value) return
  const url = window.location.href
  if (navigator.share) {
    try {
      await navigator.share({ title: detail.campaign.value.title, url })
      shareMessage.value = ''
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
      shareMessage.value = 'Não foi possível compartilhar a campanha.'
    }
    return
  }
  try {
    await navigator.clipboard.writeText(url)
    shareMessage.value = 'Link da campanha copiado.'
  } catch {
    shareMessage.value = 'Não foi possível copiar o link da campanha.'
  }
}

watch(campaignId, () => {
  imageFailed.value = false
  shareMessage.value = ''
  window.scrollTo({ top: 0 })
})
onMounted(() => window.scrollTo({ top: 0 }))
</script>

<template>
  <q-page class="campaign-page detail-page">
    <header class="detail-topbar">
      <div class="detail-topbar-inner">
        <q-btn data-cy="detail-back-btn" flat round icon="arrow_back" aria-label="Voltar ao mural" :to="returnLocation" />
        <q-btn v-if="detail.campaign.value" data-cy="detail-share-btn" flat round icon="share" aria-label="Compartilhar campanha" @click="shareCampaign" />
      </div>
    </header>

    <div v-if="detail.loading.value" class="detail-state" role="status" aria-live="polite">
      <q-spinner color="primary" size="2.5rem" aria-label="Carregando detalhes da campanha" />
    </div>

    <q-card v-else-if="detail.notFound.value" flat class="detail-state detail-state-card campaign-surface" role="status">
      <h1>Campanha não encontrada ou indisponível.</h1>
      <p>Ela pode ter sido encerrada ou não estar mais pública.</p>
      <q-btn color="primary" label="Voltar ao mural" :to="returnLocation" />
    </q-card>

    <div v-else-if="detail.errorMessage.value" class="detail-state" role="alert" aria-live="assertive">
      <q-banner rounded class="bg-red-1 text-negative">
        {{ detail.errorMessage.value }}
        <div class="row q-gutter-sm q-mt-md">
          <q-btn flat color="negative" label="Tentar novamente" @click="detail.retry()" />
          <q-btn flat color="primary" label="Voltar ao mural" :to="returnLocation" />
        </div>
      </q-banner>
    </div>

    <article v-else-if="detail.campaign.value" class="detail-article">
      <div class="detail-cover">
        <q-img
          v-if="detail.campaign.value.photoUrl && !imageFailed"
          :src="detail.campaign.value.photoUrl"
          :alt="detail.campaign.value.title"
          fit="cover"
          class="detail-cover-image"
          @error="imageFailed = true"
        />
        <div v-else class="detail-cover-fallback" role="img" :aria-label="`Imagem não disponível para ${detail.campaign.value.title}`">
          <q-icon name="volunteer_activism" size="5rem" aria-hidden="true" />
        </div>
        <div class="detail-cover-shade" aria-hidden="true" />
      </div>

      <div class="detail-layout">
        <div class="detail-main">
          <section class="detail-panel detail-intro campaign-surface" aria-labelledby="campaign-title">
            <div class="detail-badges">
              <span v-if="urgent" class="priority-badge"><q-icon name="local_fire_department" aria-hidden="true" /> Prioridade alta</span>
              <span v-if="deadline" class="deadline-badge">{{ deadline }}</span>
            </div>
            <h1 id="campaign-title">{{ detail.campaign.value.title }}</h1>
            <p class="detail-meta"><q-icon name="event" aria-hidden="true" /><span>Início: {{ formatCampaignDate(detail.campaign.value.startsAt) }}<span v-if="detail.campaign.value.endsAt" class="detail-end-date"><span class="date-separator"> · </span>Encerramento: {{ formatCampaignDate(detail.campaign.value.endsAt) }}</span></span></p>
            <div v-if="overallProgress !== null" class="overall-progress">
              <div class="overall-progress-head">
                <div><span>Progresso geral</span><strong>{{ overallProgress }}% <small>de progresso médio das metas</small></strong></div>
                <span>{{ detail.campaign.value.items.length }} {{ detail.campaign.value.items.length === 1 ? 'meta' : 'metas' }}</span>
              </div>
              <div class="progress-track overall-progress-track" role="progressbar" aria-label="Progresso médio das metas da campanha" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="overallProgress">
                <div class="progress-value" :style="{ width: `${overallProgress}%` }" />
              </div>
            </div>
          </section>

          <section class="detail-panel campaign-surface" aria-labelledby="campaign-about-title">
            <h2 id="campaign-about-title">Sobre a Campanha</h2>
            <p class="campaign-description" v-html="renderCampaignDescription(detail.campaign.value.description)" />
          </section>

          <section id="campaign-items-title" class="detail-panel campaign-surface" aria-labelledby="items-heading">
            <h2 id="items-heading" class="items-heading"><q-icon name="inventory_2" aria-hidden="true" /> Itens Necessários</h2>
            <q-banner v-if="detail.campaign.value.items.length === 0" rounded class="bg-blue-1 text-primary" role="status">
              Itens necessários ainda não cadastrados.
            </q-banner>
            <ul v-else class="campaign-items">
              <li v-for="item in detail.campaign.value.items" :key="item.itemId" class="campaign-item-card">
                <div class="item-heading">
                  <div class="item-icon"><q-icon name="inventory_2" size="1.25rem" aria-hidden="true" /></div>
                  <h3>{{ item.name }}</h3>
                  <span class="item-percentage">{{ formatCampaignPercentage(item.percentage) }}%</span>
                </div>
                <div class="item-amounts">
                  <span>Arrecadado: {{ formatCampaignQuantity(item.receivedQuantity) }} {{ item.unit }}</span>
                  <span>Meta: {{ formatCampaignQuantity(item.targetQuantity) }} {{ item.unit }}</span>
                </div>
                <div class="progress-track item-progress-track" role="progressbar" :aria-label="`${item.name}: ${formatCampaignQuantity(item.receivedQuantity)} ${item.unit} de ${formatCampaignQuantity(item.targetQuantity)} ${item.unit}, ${formatCampaignPercentage(item.percentage)}% da meta`" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="clampProgress(item.percentage)">
                  <div class="progress-value" :style="{ width: `${clampProgress(item.percentage)}%` }" />
                </div>
              </li>
            </ul>
          </section>

          <section class="detail-panel campaign-surface" aria-labelledby="impact-heading">
            <h2 id="impact-heading">Mural de Impacto</h2>
            <div class="impact-empty" role="status">
              <q-icon name="forum" size="1.25rem" aria-hidden="true" />
              <span>Não há relatos de impacto disponíveis para esta campanha.</span>
            </div>
          </section>
        </div>

        <aside class="detail-sidebar" aria-label="Informações para contribuir">
          <section class="detail-panel campaign-surface sidebar-action">
            <h2>Faça a Diferença Hoje</h2>
            <p>Conheça os itens necessários e acompanhe o que ainda falta arrecadar.</p>
            <q-btn v-if="canSchedule && detail.campaign.value" data-cy="campaign-donate-cta" unelevated color="primary" class="full-width q-mb-md" label="Quero Doar / Agendar Coleta" :to="{ name: 'campaign-schedule', params: { id: detail.campaign.value.id } }" />
            <a href="#campaign-items-title" class="donate-link"><q-icon name="volunteer_activism" aria-hidden="true" /> Ver itens necessários</a>
          </section>
          <section class="detail-panel campaign-surface organization-panel">
            <h2><q-icon name="verified_user" aria-hidden="true" /> Organização Responsável</h2>
            <div class="organization-identity"><span>CS</span><div><strong>Instituto Conecta Sertão</strong><small>Campanha publicada no Conecta Sertão</small></div></div>
            <router-link to="/sobre" class="organization-link">Conhecer o projeto</router-link>
          </section>
        </aside>
      </div>
      <div v-if="shareMessage" class="share-feedback" role="status" aria-live="polite">{{ shareMessage }}</div>
      <div class="mobile-action"><q-btn v-if="canSchedule && detail.campaign.value" unelevated color="primary" class="full-width q-mb-sm" label="Quero Doar / Agendar Coleta" :to="{ name: 'campaign-schedule', params: { id: detail.campaign.value.id } }" /><a href="#campaign-items-title" class="donate-link"><q-icon name="volunteer_activism" aria-hidden="true" /> Ver itens necessários</a></div>
    </article>
  </q-page>
</template>

<style scoped>
.detail-topbar { position: sticky; top: 0; z-index: 20; height: 64px; background: var(--campaign-surface); box-shadow: 0 1px 4px rgb(0 0 0 / 8%); }
.detail-topbar-inner { display: flex; width: min(100%, 1280px); height: 100%; align-items: center; justify-content: space-between; margin: 0 auto; padding: 0 32px; }
.detail-topbar .q-btn { width: 40px; height: 40px; color: var(--campaign-text); }
.detail-cover { position: relative; height: clamp(288px, 32vw, 480px); overflow: hidden; background: var(--campaign-surface-low); }
.detail-cover-image, .detail-cover-fallback { width: 100%; height: 100%; }
.detail-cover-fallback { display: grid; place-items: center; color: var(--q-primary); }
.detail-cover-shade { position: absolute; inset: 0; background: linear-gradient(to top, rgb(0 0 0 / 55%), transparent 60%); pointer-events: none; }
.detail-layout { position: relative; z-index: 1; display: grid; width: min(100%, 1280px); grid-template-columns: minmax(0, 8fr) minmax(280px, 4fr); align-items: start; gap: 24px; margin: -96px auto 0; padding: 0 32px 80px; }
.detail-main, .detail-sidebar { display: flex; min-width: 0; flex-direction: column; gap: 24px; }
.detail-sidebar { position: sticky; top: 88px; }
.detail-panel { min-width: 0; padding: 32px; }
.detail-panel h2 { margin: 0 0 20px; font-size: 20px; font-weight: 600; line-height: 28px; }
.detail-intro h1 { margin: 16px 0 8px; font-size: clamp(24px, 3vw, 32px); font-weight: 700; line-height: 1.25; overflow-wrap: anywhere; }
.detail-badges { display: flex; flex-wrap: wrap; gap: 8px; }
.detail-badges span { display: inline-flex; align-items: center; gap: 4px; min-height: 24px; padding: 3px 12px; border-radius: 999px; font-size: 12px; font-weight: 600; }
.priority-badge { background: #ffdad6; color: #93000a; }
.deadline-badge { background: #dee9fc; color: var(--campaign-muted); }
.detail-meta { display: flex; align-items: flex-start; gap: 6px; margin: 0; color: var(--campaign-muted); font-size: 14px; }
.detail-meta .q-icon { flex: none; margin-top: 2px; }
.overall-progress { margin-top: 32px; padding: 20px; border: 1px solid #d9e3f6; border-radius: 8px; background: var(--campaign-surface-low); }
.overall-progress-head { display: flex; align-items: end; justify-content: space-between; gap: 12px; margin-bottom: 12px; }
.overall-progress-head > div > span { display: block; color: var(--campaign-muted); font-size: 14px; }
.overall-progress-head strong { display: block; color: var(--q-primary); font-size: 24px; line-height: 32px; }
.overall-progress-head small { color: var(--campaign-muted); font-size: 14px; font-weight: 400; }
.overall-progress-head > span { flex: none; font-size: 14px; }
.progress-track { overflow: hidden; border-radius: 999px; background: #d9e3f6; }
.overall-progress-track { height: 12px; }
.progress-value { height: 100%; border-radius: inherit; background: var(--q-primary); transition: width 180ms ease-out; }
.campaign-description { margin: 0; color: var(--campaign-muted); font-size: 16px; line-height: 1.65; white-space: pre-line; overflow-wrap: anywhere; }
.items-heading { display: flex; align-items: center; gap: 8px; }
.items-heading .q-icon, .organization-panel h2 .q-icon { color: var(--q-primary); }
.campaign-items { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; margin: 0; padding: 0; list-style: none; }
.campaign-item-card { min-width: 0; padding: 16px; border: 1px solid #c4c5d5; border-radius: 8px; background: #fff; }
.item-heading { display: flex; align-items: center; gap: 12px; }
.item-icon { display: grid; width: 40px; height: 40px; flex: none; place-items: center; border-radius: 50%; background: #e6eeff; color: var(--q-primary); }
.item-heading h3 { flex: 1; min-width: 0; margin: 0; font-size: 14px; font-weight: 500; overflow-wrap: anywhere; }
.item-percentage { flex: none; padding: 4px 8px; border-radius: 4px; background: #e6eeff; color: var(--campaign-text); font-size: 12px; }
.item-amounts { display: flex; justify-content: space-between; gap: 8px; margin: 16px 0 6px; color: var(--campaign-muted); font-size: 12px; }
.item-amounts span:last-child { text-align: right; }
.item-progress-track { height: 6px; }
.impact-empty { display: flex; align-items: center; gap: 12px; padding: 20px; border-left: 4px solid var(--q-primary); border-radius: 8px; background: var(--campaign-surface-low); color: var(--campaign-muted); font-size: 14px; }
.impact-empty .q-icon { flex: none; color: var(--q-primary); }
.sidebar-action p { margin: 0 0 24px; color: var(--campaign-muted); font-size: 16px; line-height: 24px; }
.donate-link { display: flex; min-height: 48px; align-items: center; justify-content: center; gap: 8px; padding: 0 16px; border-radius: 999px; background: var(--q-secondary); box-shadow: 0 4px 12px rgb(157 67 0 / 20%); color: #fff; font-size: 14px; font-weight: 700; text-decoration: none; }
.donate-link:hover { background: #783200; }
.organization-panel h2 { display: flex; align-items: center; gap: 8px; }
.organization-identity { display: flex; align-items: center; gap: 16px; margin-bottom: 16px; }
.organization-identity > span { display: grid; width: 48px; height: 48px; flex: none; place-items: center; border-radius: 50%; background: #e6eeff; color: var(--q-primary); font-size: 20px; font-weight: 700; }
.organization-identity strong, .organization-identity small { display: block; }
.organization-identity strong { font-size: 14px; }
.organization-identity small { color: var(--campaign-muted); font-size: 12px; }
.organization-link { display: flex; min-height: 40px; align-items: center; justify-content: center; border: 1px solid #c4c5d5; border-radius: 999px; color: var(--q-primary); font-size: 14px; text-decoration: none; }
.organization-link:hover { background: var(--campaign-surface-low); }
.share-feedback { position: fixed; right: 16px; bottom: 16px; z-index: 30; padding: 12px 16px; border-radius: 8px; background: #e6eeff; color: var(--q-primary); box-shadow: var(--campaign-shadow); }
.mobile-action { display: none; }
.detail-state { display: flex; min-height: 45vh; align-items: center; justify-content: center; width: min(100%, 1280px); margin: 0 auto; padding: 64px 32px; }
.detail-state-card { display: block; min-height: 0; margin-top: 40px; }
.detail-state-card h1 { margin: 0 0 12px; font-size: 24px; }
.detail-state-card p { margin-bottom: 20px; }
@media (max-width: 767px) {
  .detail-topbar-inner { padding: 0 16px; }
  .detail-cover { height: 288px; }
  .detail-layout { grid-template-columns: 1fr; gap: 24px; margin-top: -64px; padding: 0 16px 110px; }
  .detail-panel { padding: 24px; }
  .detail-sidebar { position: static; }
  .sidebar-action { display: none; }
  .mobile-action { position: fixed; right: 0; bottom: 0; left: 0; z-index: 25; display: block; padding: 16px; background: var(--campaign-surface); box-shadow: 0 -4px 12px rgb(0 0 0 / 5%); }
  .share-feedback { bottom: 80px; }
}
@media (max-width: 599px) {
  .detail-end-date { display: block; }
  .date-separator { display: none; }
  .campaign-items { grid-template-columns: 1fr; }
  .overall-progress-head { align-items: start; }
  .overall-progress-head > span { display: none; }
}
@media (prefers-reduced-motion: reduce) { .progress-value { transition: none; } }
</style>
