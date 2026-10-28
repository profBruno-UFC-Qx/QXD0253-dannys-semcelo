<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useCampaignMural } from './campaign-mural'
import { useAuthStore } from '../stores/auth'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const resultsHeading = ref<HTMLElement | null>(null)
const query = computed(() => ({ ...route.query }))
const mural = useCampaignMural({
  query,
  navigate: (nextQuery, replace) => router[replace ? 'replace' : 'push']({ path: '/', query: nextQuery }),
})
const pageNumbers = computed(() => {
  const start = Math.max(1, mural.page.value - 2)
  const end = Math.min(mural.totalPages.value, start + 4)
  const adjustedStart = Math.max(1, end - 4)
  return Array.from({ length: end - adjustedStart + 1 }, (_, index) => adjustedStart + index)
})

function daysUntil(date: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(date)
  if (!match) return null
  const now = new Date()
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  const end = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  return Math.round((end - today) / 86_400_000)
}

function deadlineLabel(date: string | null): string {
  if (!date) return 'Sem prazo definido'
  const days = daysUntil(date)
  if (days === 0) return 'Encerra hoje'
  if (days === 1) return 'Encerra amanhã'
  if (days !== null && days > 1) return `Encerra em ${days} dias`
  return `Até ${mural.formatCampaignDate(date)}`
}

function isUrgent(date: string | null): boolean {
  const days = date ? daysUntil(date) : null
  return days !== null && days >= 0 && days <= 5
}

watch(mural.focusResults, async (shouldFocus) => {
  if (!shouldFocus) return
  await nextTick()
  resultsHeading.value?.focus()
  mural.focusResults.value = false
})

onMounted(() => {
  void mural.initialize()
})
</script>

<template>
  <q-page class="campaign-page">
    <header class="mural-hero">
      <div class="mural-hero-content">
        <h1>Transformando solidariedade em <span>esperança</span> no Sertão.</h1>
        <p>Conectamos quem quer ajudar a quem mais precisa. Explore campanhas ativas e faça a diferença hoje mesmo.</p>
        <div class="hero-actions">
          <a href="#campaign-results-title" class="hero-anchor">Quero Doar</a>
          <router-link v-if="!auth.user" to="/login" class="hero-login">Entrar / Cadastrar</router-link>
          <router-link v-else to="/perfil" class="hero-login">Meu perfil</router-link>
        </div>
      </div>
      <div class="mural-impact" aria-label="Panorama das campanhas">
        <div class="impact-card campaign-surface">
          <div class="impact-icon"><q-icon name="volunteer_activism" size="1.5rem" aria-hidden="true" /></div>
          <strong>{{ mural.loading.value || mural.errorMessage.value ? '—' : mural.total.value }}</strong>
          <span>{{ mural.total.value === 1 ? 'Campanha encontrada' : 'Campanhas encontradas' }}</span>
          <small>Disponíveis no mural</small>
        </div>
        <div class="impact-card impact-card-primary">
          <div class="impact-icon"><q-icon name="category" size="1.5rem" aria-hidden="true" /></div>
          <strong>{{ mural.categoriesLoading.value || mural.categoriesFailed.value ? '—' : mural.categories.value.length }}</strong>
          <span>{{ mural.categories.value.length === 1 ? 'Categoria' : 'Categorias' }}</span>
          <small>Para explorar</small>
        </div>
      </div>
    </header>

    <section class="category-section" aria-labelledby="category-filter-title">
      <h2 id="category-filter-title">Explorar Campanhas</h2>
      <div class="category-chips" role="group" aria-label="Categorias de campanhas">
        <q-btn
          no-caps unelevated class="category-chip"
          :class="{ 'category-chip-active': !mural.selectedCategory.value }"
          label="Todas"
          :aria-pressed="!mural.selectedCategory.value"
          :disable="mural.categoriesLoading.value"
          @click="mural.selectCategory()"
        />
        <q-btn
          v-for="category in mural.categories.value"
          :key="category.id"
          no-caps unelevated class="category-chip"
          :class="{ 'category-chip-active': mural.selectedCategory.value?.id === category.id }"
          :label="category.name"
          :aria-pressed="mural.selectedCategory.value?.id === category.id"
          :disable="mural.categoriesLoading.value"
          @click="mural.selectCategory(category.id)"
        />
        <q-spinner v-if="mural.categoriesLoading.value" color="primary" size="1.5rem" aria-label="Carregando categorias" />
      </div>
    </section>

    <q-banner v-if="mural.categoryError.value" rounded class="bg-orange-1 text-orange-10 q-mb-md" role="status" aria-live="polite">
      {{ mural.categoryError.value }}
    </q-banner>

    <q-banner v-if="mural.errorMessage.value" rounded class="bg-red-1 text-negative q-mb-md" role="alert" aria-live="assertive">
      <div class="row items-center justify-between q-gutter-sm">
        <span>{{ mural.errorMessage.value }}</span>
        <div class="row q-gutter-sm">
          <q-btn v-if="mural.requestFailedForCategory.value" flat color="negative" label="Ver todas" @click="mural.clearCategory()" />
          <q-btn flat color="negative" label="Tentar novamente" @click="mural.retry()" />
        </div>
      </div>
    </q-banner>

    <div class="row items-center justify-between q-mb-md">
      <h2 id="campaign-results-title" ref="resultsHeading" class="sr-only" tabindex="-1">
        {{ mural.selectedCategory.value ? `Campanhas: ${mural.selectedCategory.value.name}` : 'Campanhas disponíveis' }}
      </h2>
      <div v-if="!mural.loading.value && !mural.errorMessage.value && mural.total.value > 0" class="text-body2 text-grey-8" aria-live="polite">
        {{ mural.total.value }} {{ mural.total.value === 1 ? 'campanha' : 'campanhas' }}
        <span v-if="mural.totalPages.value > 1"> · Página {{ mural.page.value }} de {{ mural.totalPages.value }}</span>
      </div>
    </div>

    <div v-if="mural.loading.value" class="row justify-center q-pa-xl" role="status" aria-live="polite">
      <q-spinner color="primary" size="2.5rem" aria-label="Carregando campanhas" />
    </div>

    <div v-else-if="mural.campaigns.value.length" class="campaign-grid" aria-labelledby="campaign-results-title">
      <div v-for="campaign in mural.campaigns.value" :key="campaign.id" class="col-12 col-sm-6 col-lg-4">
        <router-link
          :to="{ name: 'campaign-detail', params: { id: campaign.id }, query: route.query }"
          class="campaign-card-link"
          :aria-label="`Ver detalhes da campanha ${campaign.title}`"
        >
          <q-card flat class="full-height campaign-card campaign-surface">
            <div v-if="campaign.photoUrl" class="campaign-image">
              <q-img :src="campaign.photoUrl" :alt="campaign.title" fit="cover" />
              <span v-if="isUrgent(campaign.endsAt)" class="urgent-badge"><span />Urgente</span>
            </div>
            <div v-else class="campaign-image campaign-image-fallback" role="img" :aria-label="`Imagem não disponível para ${campaign.title}`">
              <q-icon name="volunteer_activism" size="3rem" aria-hidden="true" />
            </div>
            <q-card-section class="campaign-card-body">
              <h3>{{ campaign.title }}</h3>
              <p class="campaign-description">{{ campaign.description }}</p>
              <div class="campaign-card-meta">
                <div v-if="mural.progressById.value[campaign.id] !== undefined && mural.progressById.value[campaign.id] !== null" class="campaign-progress-track" role="progressbar" :aria-label="`Progresso médio das metas de ${campaign.title}`" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="mural.progressById.value[campaign.id] ?? 0">
                  <div :style="{ width: `${mural.progressById.value[campaign.id]}%` }" />
                </div>
                <div v-else class="campaign-progress-track campaign-progress-empty" aria-hidden="true" />
                <div class="campaign-card-foot">
                  <strong v-if="mural.progressById.value[campaign.id] !== undefined && mural.progressById.value[campaign.id] !== null" class="campaign-progress-label">{{ mural.progressById.value[campaign.id] }}% das metas</strong>
                  <span v-else class="campaign-progress-placeholder">Ver metas</span>
                  <span class="campaign-deadline"><q-icon name="event" aria-hidden="true" />{{ deadlineLabel(campaign.endsAt) }}</span>
                </div>
              </div>
            </q-card-section>
          </q-card>
        </router-link>
      </div>
    </div>

    <q-banner v-else-if="!mural.errorMessage.value" rounded class="bg-blue-1 text-primary" role="status">
      {{ mural.selectedCategory.value
        ? `Nenhuma campanha nesta categoria (${mural.selectedCategory.value.name}).`
        : 'Não há campanhas ativas neste momento. Volte em breve para acompanhar novas iniciativas.' }}
    </q-banner>

    <nav
      v-if="!mural.errorMessage.value && mural.totalPages.value > 1"
      class="row justify-center items-center q-gutter-xs q-mt-lg"
      aria-label="Paginação das campanhas"
    >
      <q-btn
        flat round icon="chevron_left" aria-label="Página anterior"
        :disable="mural.page.value <= 1" @click="mural.goToPage(mural.page.value - 1)"
      />
      <q-btn
        v-for="number in pageNumbers"
        :key="number"
        :outline="number !== mural.page.value"
        :color="number === mural.page.value ? 'primary' : 'grey-8'"
        :label="String(number)"
        :aria-label="`Página ${number}`"
        :aria-current="number === mural.page.value ? 'page' : undefined"
        @click="mural.goToPage(number)"
      />
      <q-btn
        flat round icon="chevron_right" aria-label="Próxima página"
        :disable="mural.page.value >= mural.totalPages.value" @click="mural.goToPage(mural.page.value + 1)"
      />
    </nav>
  </q-page>
</template>

<style scoped>
.campaign-page { padding-top: 40px; }
.mural-hero { display: grid; grid-template-columns: 7fr 5fr; gap: 24px; min-height: 260px; margin-bottom: 64px; }
.mural-hero-content { display: flex; flex-direction: column; justify-content: flex-start; padding-top: 8px; }
.mural-hero h1 { max-width: 850px; margin: 0; color: var(--q-primary); font-size: clamp(24px, 3.2vw, 40px); font-weight: 700; line-height: 1.2; letter-spacing: -0.02em; }
.mural-hero h1 span { color: var(--q-secondary); }
.mural-hero p { max-width: 690px; margin: 20px 0 0; color: var(--campaign-muted); font-size: 18px; line-height: 1.55; }
.hero-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 32px; }
.hero-anchor, .hero-login { display: inline-flex; min-width: 205px; min-height: 48px; align-items: center; justify-content: center; padding: 0 24px; border-radius: 8px; font-size: 14px; font-weight: 700; text-decoration: none; }
.hero-anchor { background: var(--q-secondary); box-shadow: 0 4px 12px rgb(157 67 0 / 25%); color: #fff; }
.hero-login { border: 2px solid var(--q-primary); color: var(--q-primary); }
.hero-anchor:hover { background: #783200; }
.hero-login:hover { background: #eff4ff; }
.mural-impact { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; align-items: stretch; }
.impact-card { display: flex; min-width: 0; flex-direction: column; align-items: flex-start; gap: 8px; padding: 16px; border-radius: 16px; }
.impact-icon { display: grid; width: 48px; height: 48px; place-items: center; margin-bottom: 8px; border-radius: 50%; background: #e6eeff; color: var(--q-primary); }
.impact-card strong { color: var(--q-primary); font-size: 24px; line-height: 32px; }
.impact-card span { color: var(--campaign-text); font-size: 12px; font-weight: 600; letter-spacing: .05em; text-transform: uppercase; }
.impact-card small { color: #757684; font-size: 12px; }
.impact-card-primary { border-radius: 16px; background: var(--q-primary); box-shadow: var(--campaign-shadow); }
.impact-card-primary .impact-icon { background: rgb(255 255 255 / 12%); color: #fff; }
.impact-card-primary strong, .impact-card-primary span { color: #fff; }
.impact-card-primary small { color: #c4d1ff; }
.category-section { margin-bottom: 24px; }
.category-section h2 { margin: 0 0 16px; font-size: 20px; font-weight: 600; line-height: 28px; }
.category-chips { display: flex; gap: 8px; overflow-x: auto; padding-bottom: 8px; scrollbar-width: none; }
.category-chips::-webkit-scrollbar { display: none; }
.category-chip { min-width: max-content; min-height: 48px; flex: none; padding: 0 24px; border: 1px solid #c4c5d5; border-radius: 999px !important; background: var(--campaign-surface); color: var(--campaign-muted); font-size: 14px; font-weight: 500; }
.category-chip-active { border-color: #1e40af; background: #1e40af; color: #fff; }
.campaign-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 24px; }
.campaign-card-link { display: block; height: 100%; color: inherit; text-decoration: none; }
.campaign-card { height: 100%; overflow: hidden; border-radius: 16px; transition: box-shadow 150ms ease; }
.campaign-card-link:hover .campaign-card { box-shadow: 0 12px 24px rgb(0 40 142 / 20%); }
.campaign-image { position: relative; height: 192px; overflow: hidden; background: #d9e3f6; }
.campaign-image :deep(.q-img) { width: 100%; height: 100%; transition: transform 500ms ease; }
.campaign-card-link:hover .campaign-image :deep(.q-img) { transform: scale(1.05); }
.campaign-image-fallback { display: grid; place-items: center; color: var(--q-primary); }
.urgent-badge { position: absolute; top: 12px; right: 12px; display: flex; align-items: center; gap: 6px; padding: 6px 12px; border-radius: 999px; background: rgb(248 249 255 / 94%); color: var(--campaign-text); font-size: 12px; font-weight: 600; box-shadow: 0 2px 6px rgb(0 0 0 / 10%); }
.urgent-badge span { width: 8px; height: 8px; border-radius: 50%; background: #fd761a; }
.campaign-card-body { display: flex; min-height: 230px; flex-direction: column; padding: 16px; }
.campaign-card h3 { display: -webkit-box; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2; margin: 0; font-size: 20px; font-weight: 600; line-height: 28px; }
.campaign-description { display: -webkit-box; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow-wrap: anywhere; margin: 12px 0 0; color: var(--campaign-muted); font-size: 16px; line-height: 24px; }
.campaign-card-meta { display: flex; flex-direction: column; gap: 6px; margin-top: auto; padding-top: 12px; }
.campaign-progress-track { height: 8px; overflow: hidden; border-radius: 999px; background: #d9e3f6; }
.campaign-progress-track > div { height: 100%; border-radius: inherit; background: var(--q-primary); }
.campaign-card-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.campaign-progress-label { color: var(--q-primary); font-size: 14px; white-space: nowrap; }
.campaign-progress-placeholder { color: var(--q-primary); font-size: 14px; font-weight: 600; }
.campaign-deadline { display: flex; align-items: center; gap: 4px; color: #757684; font-size: 12px; }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; }
:deep(:focus-visible) { outline: 3px solid #9d4300; outline-offset: 2px; }
@media (max-width: 1023px) {
  .mural-hero { grid-template-columns: 1fr; gap: 32px; margin-bottom: 40px; }
  .mural-impact { max-width: 520px; min-height: 180px; }
  .category-section { margin-bottom: 40px; }
  .campaign-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 599px) {
  .mural-hero { padding-top: 4px; }
  .mural-hero p { margin-top: 16px; font-size: 16px; line-height: 24px; }
  .hero-actions { margin-top: 24px; }
  .hero-anchor, .hero-login { flex: 1 1 100%; }
  .mural-impact { grid-template-columns: 1fr; }
  .impact-card { min-height: 160px; }
  .campaign-grid { grid-template-columns: 1fr; }
}
@media (prefers-reduced-motion: reduce) {
  .campaign-card, .campaign-image :deep(.q-img) { transition: none; }
}
</style>
