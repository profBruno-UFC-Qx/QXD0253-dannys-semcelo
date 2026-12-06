<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useAuthStore } from '../stores/auth'
import {
  aboutHub,
  aboutPillars,
  aboutTransparencyHighlights,
  aboutWorkflowSteps,
  campaignCountLabel,
  categoryCountLabel,
  formatAboutCount,
  resolveSecondaryAboutAction,
  useAboutOverview,
} from './about'

const auth = useAuthStore()
const overview = useAboutOverview()

const secondaryAction = computed(() => resolveSecondaryAboutAction(auth.user?.role))
const activeCampaignsDisplay = computed(() =>
  formatAboutCount(overview.activeCampaignsCount.value, overview.loading.value),
)
const categoriesDisplay = computed(() =>
  formatAboutCount(overview.categoriesCount.value, overview.loading.value),
)

onMounted(() => {
  void overview.load()
})
</script>

<template>
  <q-page class="campaign-page about-page">
    <header class="about-hero">
      <div class="about-hero-content">
        <p class="campaign-eyebrow">{{ aboutHub.organization }} · {{ aboutHub.region }}</p>
        <h1>
          Solidariedade organizada para fortalecer o <span>Sertão Central</span>.
        </h1>
        <p class="about-hero-lead">
          O Conecta Sertão aproxima doadores, voluntários e campanhas de arrecadação em um só lugar,
          garantindo transparência nas metas, agendamentos simples e controle responsável do estoque.
        </p>
        <div class="about-hero-actions">
          <router-link to="/" class="about-cta-primary">
            <q-icon name="volunteer_activism" size="1.25rem" aria-hidden="true" />
            Explorar campanhas
          </router-link>
          <router-link :to="secondaryAction.to" class="about-cta-secondary">
            <q-icon :name="secondaryAction.icon" size="1.25rem" aria-hidden="true" />
            {{ secondaryAction.label }}
          </router-link>
        </div>
      </div>

      <div class="about-metrics" aria-label="Panorama público atual" aria-live="polite">
        <div class="metric-card campaign-surface">
          <div class="metric-icon">
            <q-icon name="volunteer_activism" size="1.5rem" aria-hidden="true" />
          </div>
          <strong>{{ activeCampaignsDisplay }}</strong>
          <span>{{ campaignCountLabel(overview.activeCampaignsCount.value) }}</span>
          <small>Abertas no mural público</small>
        </div>

        <div class="metric-card metric-card-primary">
          <div class="metric-icon">
            <q-icon name="category" size="1.5rem" aria-hidden="true" />
          </div>
          <strong>{{ categoriesDisplay }}</strong>
          <span>{{ categoryCountLabel(overview.categoriesCount.value) }}</span>
          <small>Frentes de arrecadação</small>
        </div>

        <p v-if="overview.hasUnavailableMetrics.value" class="metrics-fallback">
          Os indicadores ao vivo estão temporariamente indisponíveis. O conteúdo institucional permanece acessível.
        </p>
      </div>
    </header>

    <section class="about-section" aria-labelledby="about-pillars-title">
      <div class="section-header">
        <p class="campaign-eyebrow">Quem somos</p>
        <h2 id="about-pillars-title" class="campaign-section-title">
          Tecnologia social com raízes em Quixadá
        </h2>
        <p class="section-intro">
          Nossa atuação nasce para eliminar o atrito de planilhas isoladas e mensagens dispersas,
          oferecendo uma jornada clara do anúncio da necessidade até a entrega final.
        </p>
      </div>

      <div class="pillars-grid">
        <article v-for="pillar in aboutPillars" :key="pillar.id" class="pillar-card campaign-surface">
          <div class="pillar-icon">
            <q-icon :name="pillar.icon" size="1.5rem" aria-hidden="true" />
          </div>
          <h3>{{ pillar.title }}</h3>
          <p>{{ pillar.description }}</p>
        </article>
      </div>
    </section>

    <section class="about-section" aria-labelledby="about-workflow-title">
      <div class="section-header">
        <p class="campaign-eyebrow">Como funciona</p>
        <h2 id="about-workflow-title" class="campaign-section-title">
          Do mural público à entrega conferida
        </h2>
        <p class="section-intro">
          Cada perfil tem um papel objetivo dentro da rede para que doações sejam planejadas,
          coletadas e distribuídas com segurança.
        </p>
      </div>

      <ol class="workflow-grid">
        <li v-for="step in aboutWorkflowSteps" :key="step.step" class="workflow-card campaign-surface">
          <div class="workflow-head">
            <span class="workflow-number">{{ step.step }}</span>
            <span class="workflow-role">{{ step.role }}</span>
          </div>
          <div class="workflow-title-row">
            <q-icon :name="step.icon" size="1.35rem" aria-hidden="true" />
            <h3>{{ step.title }}</h3>
          </div>
          <p>{{ step.description }}</p>
        </li>
      </ol>
    </section>

    <section class="about-section transparency-band" aria-labelledby="about-transparency-title">
      <div class="section-header">
        <p class="campaign-eyebrow">Transparência</p>
        <h2 id="about-transparency-title" class="campaign-section-title">
          Compromisso com dados confiáveis em cada etapa
        </h2>
        <p class="section-intro">
          O acompanhamento de campanhas e o inventário trabalham juntos para refletir a realidade
          do que entra e sai do polo de triagem.
        </p>
      </div>

      <div class="transparency-grid">
        <article
          v-for="item in aboutTransparencyHighlights"
          :key="item.id"
          class="transparency-card"
        >
          <div class="transparency-icon">
            <q-icon :name="item.icon" size="1.4rem" aria-hidden="true" />
          </div>
          <h3>{{ item.title }}</h3>
          <p>{{ item.description }}</p>
        </article>
      </div>
    </section>

    <section class="about-section hub-layout" aria-labelledby="about-hub-title">
      <article class="hub-card campaign-surface">
        <div class="hub-identity">
          <span class="hub-monogram" aria-hidden="true">{{ aboutHub.initials }}</span>
          <div>
            <p class="campaign-eyebrow">{{ aboutHub.hubName }}</p>
            <h2 id="about-hub-title" class="campaign-section-title">{{ aboutHub.organization }}</h2>
          </div>
        </div>
        <p class="hub-summary">{{ aboutHub.summary }}</p>

        <dl class="hub-details">
          <div v-for="detail in aboutHub.details" :key="detail.id" class="hub-detail-item">
            <dt>
              <q-icon :name="detail.icon" size="1.15rem" aria-hidden="true" />
              <span>{{ detail.label }}</span>
            </dt>
            <dd>{{ detail.value }}</dd>
          </div>
        </dl>
      </article>

      <aside class="closing-cta-card" aria-labelledby="about-cta-title">
        <p class="closing-eyebrow">Faça parte da rede</p>
        <h2 id="about-cta-title">Pronto para apoiar uma campanha hoje?</h2>
        <p>
          Consulte os itens com maior necessidade no mural público e escolha a melhor forma de
          contribuir com as famílias atendidas no Sertão Central.
        </p>
        <div class="closing-cta-actions">
          <router-link to="/" class="about-cta-primary">
            <q-icon name="volunteer_activism" size="1.25rem" aria-hidden="true" />
            Ver campanhas ativas
          </router-link>
          <router-link :to="secondaryAction.to" class="closing-cta-outline">
            <q-icon :name="secondaryAction.icon" size="1.25rem" aria-hidden="true" />
            {{ secondaryAction.label }}
          </router-link>
        </div>
      </aside>
    </section>
  </q-page>
</template>

<style scoped>
.about-page {
  padding-top: 40px;
  padding-bottom: 64px;
}

.about-hero {
  display: grid;
  grid-template-columns: 7fr 5fr;
  gap: 24px;
  align-items: start;
  margin-bottom: 64px;
}

.about-hero-content {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.about-hero-content .campaign-eyebrow {
  margin: 0;
}

.about-hero h1 {
  max-width: 780px;
  margin: 0;
  color: var(--q-primary);
  font-size: clamp(24px, 3.2vw, 40px);
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: -0.02em;
}

.about-hero h1 span {
  color: var(--q-secondary);
}

.about-hero-lead {
  max-width: 680px;
  margin: 4px 0 0;
  color: var(--campaign-muted);
  font-size: 18px;
  line-height: 1.55;
}

.about-hero-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 12px;
}

.about-cta-primary,
.about-cta-secondary,
.closing-cta-outline {
  display: inline-flex;
  min-width: 210px;
  min-height: 48px;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 0 24px;
  border-radius: 8px;
  font-size: 14px;
  font-weight: 700;
  text-decoration: none;
  transition: background-color 150ms ease, box-shadow 150ms ease;
}

.about-cta-primary {
  background: var(--q-secondary);
  box-shadow: 0 4px 12px rgb(157 67 0 / 25%);
  color: #fff;
}

.about-cta-primary:hover {
  background: #783200;
}

.about-cta-secondary {
  border: 2px solid var(--q-primary);
  color: var(--q-primary);
  background: transparent;
}

.about-cta-secondary:hover {
  background: var(--campaign-surface-low);
}

.about-metrics {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}

.metric-card {
  display: flex;
  min-width: 0;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  padding: 20px;
  border-radius: 16px;
}

.metric-icon {
  display: grid;
  width: 48px;
  height: 48px;
  place-items: center;
  margin-bottom: 8px;
  border-radius: 50%;
  background: #e6eeff;
  color: var(--q-primary);
}

.metric-card strong {
  color: var(--q-primary);
  font-size: 28px;
  line-height: 36px;
}

.metric-card span {
  color: var(--campaign-text);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.metric-card small {
  color: #5c5e6c;
  font-size: 13px;
}

.metric-card-primary {
  background: var(--q-primary);
  box-shadow: var(--campaign-shadow);
}

.metric-card-primary .metric-icon {
  background: rgb(255 255 255 / 14%);
  color: #fff;
}

.metric-card-primary strong,
.metric-card-primary span {
  color: #fff;
}

.metric-card-primary small {
  color: #c4d1ff;
}

.metrics-fallback {
  grid-column: 1 / -1;
  margin: 0;
  padding: 12px 16px;
  border-radius: 8px;
  background: var(--campaign-surface-low);
  color: var(--campaign-muted);
  font-size: 14px;
  line-height: 20px;
}

.about-section {
  margin-bottom: 56px;
}

.about-section:last-child {
  margin-bottom: 0;
}

.section-header {
  max-width: 720px;
  margin-bottom: 24px;
}

.section-header .campaign-eyebrow {
  margin: 0 0 8px;
}

.section-intro {
  margin: 12px 0 0;
  color: var(--campaign-muted);
  font-size: 16px;
  line-height: 1.6;
}

.pillars-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 24px;
}

.pillar-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 24px;
}

.pillar-icon,
.transparency-icon {
  display: grid;
  width: 48px;
  height: 48px;
  place-items: center;
  border-radius: 12px;
  background: #e6eeff;
  color: var(--q-primary);
}

.pillar-card h3,
.workflow-card h3,
.transparency-card h3 {
  margin: 0;
  color: var(--campaign-text);
  font-size: 20px;
  font-weight: 600;
  line-height: 28px;
}

.pillar-card p,
.workflow-card p,
.transparency-card p {
  margin: 0;
  color: var(--campaign-muted);
  font-size: 16px;
  line-height: 1.6;
}

.workflow-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 20px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.workflow-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 24px;
}

.workflow-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.workflow-number {
  display: inline-flex;
  min-width: 36px;
  min-height: 28px;
  align-items: center;
  justify-content: center;
  padding: 0 10px;
  border-radius: 999px;
  background: var(--q-primary);
  color: #fff;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.06em;
}

.workflow-role {
  display: inline-flex;
  align-items: center;
  min-height: 28px;
  padding: 0 12px;
  border-radius: 999px;
  background: #e6eeff;
  color: var(--q-primary);
  font-size: 12px;
  font-weight: 600;
}

.workflow-title-row {
  display: flex;
  align-items: center;
  gap: 10px;
  color: var(--q-primary);
}

.transparency-band {
  padding: 32px;
  border: 1px solid var(--campaign-border);
  border-radius: 16px;
  background: var(--campaign-surface-low);
}

.transparency-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 20px;
}

.transparency-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 20px;
  border: 1px solid var(--campaign-border);
  border-radius: 16px;
  background: #fff;
}

.hub-layout {
  display: grid;
  grid-template-columns: minmax(0, 7fr) minmax(0, 5fr);
  gap: 24px;
  align-items: stretch;
}

.hub-card {
  display: flex;
  flex-direction: column;
  gap: 20px;
  padding: 32px;
}

.hub-identity {
  display: flex;
  align-items: center;
  gap: 16px;
}

.hub-identity .campaign-eyebrow {
  margin: 0 0 4px;
}

.hub-monogram {
  display: grid;
  width: 56px;
  height: 56px;
  flex: none;
  place-items: center;
  border-radius: 50%;
  background: #e6eeff;
  color: var(--q-primary);
  font-size: 20px;
  font-weight: 700;
}

.hub-summary {
  margin: 0;
  color: var(--campaign-muted);
  font-size: 16px;
  line-height: 1.65;
}

.hub-details {
  display: flex;
  flex-direction: column;
  gap: 14px;
  margin: 0;
}

.hub-detail-item {
  padding: 14px 16px;
  border-radius: 12px;
  background: var(--campaign-surface-low);
}

.hub-detail-item dt {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--q-primary);
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.03em;
  text-transform: uppercase;
}

.hub-detail-item dd {
  margin: 6px 0 0;
  color: var(--campaign-text);
  font-size: 16px;
  line-height: 1.5;
}

.closing-cta-card {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 16px;
  padding: 32px;
  border-radius: 16px;
  background: var(--q-primary);
  box-shadow: var(--campaign-shadow);
  color: #fff;
}

.closing-eyebrow {
  margin: 0;
  color: #c4d1ff;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.closing-cta-card h2 {
  margin: 0;
  font-size: clamp(22px, 2.5vw, 28px);
  font-weight: 700;
  line-height: 1.25;
}

.closing-cta-card p {
  margin: 0;
  color: #eaf1ff;
  font-size: 16px;
  line-height: 1.6;
}

.closing-cta-actions {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-top: 8px;
}

.closing-cta-outline {
  border: 2px solid rgb(255 255 255 / 72%);
  color: #fff;
  background: transparent;
}

.closing-cta-outline:hover {
  background: rgb(255 255 255 / 12%);
}

@media (max-width: 1023px) {
  .about-hero,
  .hub-layout {
    grid-template-columns: 1fr;
    gap: 24px;
  }

  .about-hero {
    margin-bottom: 48px;
  }

  .about-metrics {
    max-width: 560px;
  }

  .pillars-grid,
  .transparency-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 599px) {
  .about-page {
    padding-top: 24px;
    padding-bottom: 48px;
  }

  .about-hero-lead {
    font-size: 16px;
  }

  .about-cta-primary,
  .about-cta-secondary,
  .closing-cta-outline {
    width: 100%;
    min-width: 0;
  }

  .about-metrics,
  .pillars-grid,
  .workflow-grid,
  .transparency-grid {
    grid-template-columns: 1fr;
  }

  .transparency-band,
  .hub-card,
  .closing-cta-card {
    padding: 24px 20px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .about-cta-primary,
  .about-cta-secondary,
  .closing-cta-outline {
    transition: none;
  }
}
</style>
