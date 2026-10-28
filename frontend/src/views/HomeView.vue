<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useCampaignMural } from './campaign-mural'

const route = useRoute()
const router = useRouter()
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
    <header class="mural-hero q-mb-xl">
      <div class="mural-hero-content">
        <div class="campaign-eyebrow">Conecta Sertão · Faça parte</div>
        <h1>Pequenos gestos transformam o nosso sertão.</h1>
        <p>Explore campanhas de arrecadação ativas e conheça os itens de que cada iniciativa precisa.</p>
        <a href="#campaign-results-title" class="hero-anchor">Explorar campanhas <q-icon name="arrow_forward" aria-hidden="true" /></a>
      </div>
      <div class="mural-hero-aside" aria-hidden="true"><q-icon name="volunteer_activism" size="5rem" /></div>
    </header>

    <section class="category-section q-mb-xl" aria-labelledby="category-filter-title">
      <h2 id="category-filter-title" class="campaign-section-title q-mb-md">Explore por categoria</h2>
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
      <h2 id="campaign-results-title" ref="resultsHeading" class="campaign-section-title" tabindex="-1">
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

    <div v-else-if="mural.campaigns.value.length" class="row q-col-gutter-md" aria-labelledby="campaign-results-title">
      <div v-for="campaign in mural.campaigns.value" :key="campaign.id" class="col-12 col-sm-6 col-lg-4">
        <router-link
          :to="{ name: 'campaign-detail', params: { id: campaign.id }, query: route.query }"
          class="campaign-card-link"
          :aria-label="`Ver detalhes da campanha ${campaign.title}`"
        >
          <q-card flat class="full-height campaign-card campaign-surface">
            <div v-if="campaign.photoUrl" class="campaign-image">
              <q-img :src="campaign.photoUrl" :alt="campaign.title" fit="cover" />
            </div>
            <div v-else class="campaign-image campaign-image-fallback" role="img" :aria-label="`Imagem não disponível para ${campaign.title}`">
              <q-icon name="volunteer_activism" size="3rem" aria-hidden="true" />
            </div>
            <q-card-section class="campaign-card-body">
              <div class="campaign-eyebrow">Campanha ativa</div>
              <h3 class="text-h6 q-mt-sm q-mb-none">{{ campaign.title }}</h3>
              <div class="text-caption text-grey-7 q-mt-xs">
                Início: {{ mural.formatCampaignDate(campaign.startsAt) }}
                <span v-if="campaign.endsAt"> · Encerramento: {{ mural.formatCampaignDate(campaign.endsAt) }}</span>
              </div>
              <p class="text-body2 q-mb-none q-mt-md campaign-description">{{ campaign.description }}</p>
              <div class="card-action">Ver campanha <q-icon name="arrow_forward" aria-hidden="true" /></div>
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
.mural-hero {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(210px, 1fr);
  gap: 16px;
}
.mural-hero-content {
  padding: clamp(32px, 5vw, 64px);
  border-radius: 24px;
  background: var(--campaign-surface-low);
}
.mural-hero h1 {
  max-width: 15ch;
  margin: 16px 0;
  color: var(--campaign-text);
  font-size: clamp(2rem, 4vw, 3.5rem);
  font-weight: 700;
  line-height: 1.12;
  letter-spacing: -0.04em;
}
.mural-hero p { max-width: 52ch; color: var(--campaign-muted); font-size: 1rem; }
.hero-anchor {
  display: inline-flex;
  min-height: 48px;
  align-items: center;
  gap: 12px;
  margin-top: 16px;
  padding: 0 20px;
  border-radius: 8px;
  background: var(--q-secondary);
  color: #fff;
  font-weight: 600;
  text-decoration: none;
}
.mural-hero-aside {
  display: grid;
  place-items: center;
  border-radius: 24px;
  background: #dde1ff;
  color: var(--q-primary);
}
.category-chips { display: flex; flex-wrap: wrap; gap: 8px; }
.category-chip {
  min-height: 48px;
  padding: 0 16px;
  border: 1px solid var(--campaign-border);
  border-radius: 999px !important;
  background: #fff;
  color: var(--campaign-muted);
}
.category-chip-active { border-color: var(--q-primary); background: var(--q-primary); color: #fff; }
.campaign-card { overflow: hidden; transition: transform 150ms ease, box-shadow 150ms ease; }
.campaign-card-link:hover .campaign-card { transform: translateY(-3px); box-shadow: 0 8px 22px rgb(0 40 142 / 18%); }
.campaign-card-body { display: flex; min-height: 215px; flex-direction: column; }
.campaign-card h3 { font-weight: 600; }
.card-action { display: flex; align-items: center; gap: 8px; margin-top: auto; padding-top: 20px; color: var(--q-primary); font-weight: 600; }
.campaign-image {
  aspect-ratio: 16 / 9;
  overflow: hidden;
}

.campaign-image :deep(.q-img) {
  height: 100%;
}

.campaign-image-fallback {
  display: grid;
  place-items: center;
  color: var(--q-primary);
  background: var(--campaign-surface-low);
}

.campaign-description {
  overflow-wrap: anywhere;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  overflow: hidden;
}

.campaign-card-link {
  display: block;
  height: 100%;
  color: inherit;
  text-decoration: none;
}

:deep(:focus-visible) {
  outline: 3px solid #9d4300;
  outline-offset: 2px;
}

@media (max-width: 599px) {
  .mural-hero { grid-template-columns: 1fr; }
  .mural-hero-aside { display: none; }
  .mural-hero-content { padding: 32px 24px; }
}
@media (prefers-reduced-motion: reduce) { .campaign-card { transition: none; } }
</style>
