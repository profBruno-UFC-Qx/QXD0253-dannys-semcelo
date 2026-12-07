<template>
  <q-page class="not-found-page">
    <main class="not-found-content">
      <p class="not-found-code">404</p>
      <h1>Página não encontrada</h1>
      <p class="not-found-message">O endereço que você procurou não existe ou pode ter mudado. Confira o endereço ou volte ao mural de campanhas.</p>
      <q-btn color="primary" unelevated no-caps icon="home" label="Voltar ao início" to="/" class="not-found-button" />
    </main>
  </q-page>
</template>

<style scoped>
.not-found-page { display: flex; align-items: center; justify-content: center; padding: 48px 24px; text-align: center; }
.not-found-content { max-width: 520px; }
.not-found-code { margin: 0 0 12px; color: var(--q-primary); font-size: clamp(4rem, 15vw, 7rem); font-weight: 700; line-height: 1; }
h1 { margin: 0; font-size: clamp(1.75rem, 5vw, 2.5rem); font-weight: 700; line-height: 1.2; }
.not-found-message { margin: 20px 0 28px; color: var(--campaign-muted); font-size: 1rem; line-height: 1.6; }
.not-found-button { min-height: 48px; border-radius: 8px; padding: 0 20px; }
.not-found-button:focus-visible { outline: 3px solid var(--q-secondary); outline-offset: 3px; }
</style>
