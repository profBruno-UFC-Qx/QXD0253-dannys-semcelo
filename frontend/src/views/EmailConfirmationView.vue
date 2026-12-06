<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { confirmEmailChange } from '../api/account'
import { useAuthStore } from '../stores/auth'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const loading = ref(true)
const errorMessage = ref('')

onMounted(async () => {
  const token = route.query.token
  if (typeof token !== 'string' || token.length === 0) {
    errorMessage.value = 'O link de confirmação é inválido ou expirou. Solicite uma nova confirmação.'
    loading.value = false
    return
  }

  await router.replace({ name: 'email-confirmation' })
  try {
    await confirmEmailChange(token)
    const activeUser = await auth.refreshSession().catch(() => null)
    if (activeUser) {
      await router.replace('/')
    } else {
      await router.replace({ name: 'login', query: { reason: 'email-updated' } })
    }
  } catch (error) {
    errorMessage.value = error instanceof Error
      ? error.message
      : 'Não foi possível confirmar o novo e-mail.'
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <q-page class="confirmation-page flex flex-center q-pa-md">
    <q-card flat bordered class="confirmation-card">
      <q-card-section class="text-center">
        <q-spinner v-if="loading" size="2.5rem" color="primary" aria-label="Confirmando e-mail" />
        <q-icon v-else-if="!errorMessage" name="mark_email_read" class="confirmation-icon text-positive" aria-hidden="true" />
        <q-icon v-else name="error_outline" class="confirmation-icon text-negative" aria-hidden="true" />
        <h1>{{ loading ? 'Confirmando seu e-mail' : errorMessage ? 'Não foi possível confirmar' : 'E-mail confirmado' }}</h1>
        <p v-if="loading">Aguarde enquanto validamos o link de confirmação.</p>
        <p v-else-if="errorMessage" role="alert">{{ errorMessage }}</p>
        <p v-else>Seu novo endereço de e-mail já está ativo.</p>
        <q-btn
          v-if="!loading && errorMessage"
          color="primary"
          label="Voltar ao perfil"
          to="/perfil"
        />
      </q-card-section>
    </q-card>
  </q-page>
</template>

<style scoped>
.confirmation-page {
  min-height: 100%;
  background: #f8f9ff;
}

.confirmation-card {
  width: min(100%, 32rem);
  border-color: #d9e3f6;
  border-radius: 1rem;
}

.confirmation-card h1 {
  margin: 1rem 0 0.5rem;
  color: #121c2a;
  font-size: 1.5rem;
}

.confirmation-card p {
  margin: 0 0 1.25rem;
  color: #444653;
  line-height: 1.5;
}

.confirmation-icon {
  font-size: 2.5rem;
}
</style>
