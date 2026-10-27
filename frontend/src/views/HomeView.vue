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
  <q-page padding>
    <div class="row items-end justify-between q-mb-lg">
      <div>
        <div class="text-overline text-primary">Conecta Sertão</div>
        <h1 class="text-h4 q-my-sm">Campanhas de arrecadação</h1>
        <p class="text-body1 text-grey-8 q-mb-none">Acompanhe as campanhas ativas e veja como contribuir.</p>
      </div>
    </div>

    <section class="q-mb-lg" aria-labelledby="category-filter-title">
      <h2 id="category-filter-title" class="text-subtitle1 q-mb-sm">Filtrar por categoria</h2>
      <div class="row q-gutter-sm" role="group" aria-label="Categorias de campanhas">
        <q-btn
          unelevated
          :outline="Boolean(mural.selectedCategory.value)"
          :color="mural.selectedCategory.value ? 'grey-7' : 'primary'"
          label="Todas"
          :aria-pressed="!mural.selectedCategory.value"
          :disable="mural.categoriesLoading.value"
          @click="mural.selectCategory()"
        />
        <q-btn
          v-for="category in mural.categories.value"
          :key="category.id"
          unelevated
          :outline="mural.selectedCategory.value?.id !== category.id"
          :color="mural.selectedCategory.value?.id === category.id ? 'primary' : 'grey-7'"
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
      <h2 id="campaign-results-title" ref="resultsHeading" class="text-h5 q-my-none" tabindex="-1">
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
          <q-card bordered flat class="full-height campaign-card">
            <div v-if="campaign.photoUrl" class="campaign-image">
              <q-img :src="campaign.photoUrl" :alt="campaign.title" fit="cover" />
            </div>
            <div v-else class="campaign-image campaign-image-fallback" role="img" :aria-label="`Imagem não disponível para ${campaign.title}`">
              <q-icon name="volunteer_activism" size="3rem" aria-hidden="true" />
            </div>
            <q-card-section>
              <h3 class="text-h6 q-my-none">{{ campaign.title }}</h3>
              <div class="text-caption text-grey-7 q-mt-xs">
                Início: {{ mural.formatCampaignDate(campaign.startsAt) }}
                <span v-if="campaign.endsAt"> · Encerramento: {{ mural.formatCampaignDate(campaign.endsAt) }}</span>
              </div>
              <p class="text-body2 q-mb-none q-mt-md campaign-description">{{ campaign.description }}</p>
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
  background: #eaf2f8;
}

.campaign-description {
  overflow-wrap: anywhere;
}

.campaign-card-link {
  display: block;
  height: 100%;
  color: inherit;
  text-decoration: none;
}

:deep(:focus-visible) {
  outline: 3px solid #146c94;
  outline-offset: 2px;
}
</style>
