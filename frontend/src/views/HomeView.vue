<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { listPublicCampaigns } from '../services/campaign-api'
import type { Campaign } from '../types/campaign'

const campaigns = ref<Campaign[]>([])
const loading = ref(true)
const errorMessage = ref('')

onMounted(async () => {
  try {
    campaigns.value = await listPublicCampaigns()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Não foi possível carregar as campanhas.'
  } finally {
    loading.value = false
  }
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

    <q-banner v-if="errorMessage" rounded class="bg-red-1 text-negative q-mb-md" role="alert">
      {{ errorMessage }}
    </q-banner>

    <div v-if="loading" class="row justify-center q-pa-xl">
      <q-spinner color="primary" size="2.5rem" aria-label="Carregando campanhas" />
    </div>

    <div v-else-if="campaigns.length" class="row q-col-gutter-md">
      <div v-for="campaign in campaigns" :key="campaign.id" class="col-12 col-md-6 col-lg-4">
        <q-card bordered flat class="full-height">
          <q-img v-if="campaign.photoUrl" :src="campaign.photoUrl" :alt="campaign.title" ratio="16/9" />
          <q-card-section>
            <div class="text-h6">{{ campaign.title }}</div>
            <div class="text-caption text-grey-7 q-mt-xs">
              Início: {{ campaign.startsAt }}
              <span v-if="campaign.endsAt"> · Encerramento: {{ campaign.endsAt }}</span>
            </div>
            <p class="text-body2 q-mb-none q-mt-md">{{ campaign.description }}</p>
          </q-card-section>
        </q-card>
      </div>
    </div>

    <q-banner v-else rounded class="bg-blue-1 text-primary">
      Não há campanhas ativas neste momento. Volte em breve para acompanhar novas iniciativas.
    </q-banner>
  </q-page>
</template>
