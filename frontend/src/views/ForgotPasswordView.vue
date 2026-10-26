<script setup lang="ts">
import { ref } from 'vue'
import { requestPasswordReset } from '../api/password-reset'

const email = ref('')
const sending = ref(false)
const sent = ref(false)
const errorMessage = ref('')
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

async function submit() {
  errorMessage.value = ''
  const normalizedEmail = email.value.trim().toLowerCase()
  if (normalizedEmail.length > 255 || !emailPattern.test(normalizedEmail)) {
    errorMessage.value = 'Informe um e-mail válido com até 255 caracteres.'
    return
  }

  sending.value = true
  try {
    await requestPasswordReset(normalizedEmail)
    sent.value = true
  } catch (error) {
    errorMessage.value = error instanceof Error
      ? error.message
      : 'Não foi possível solicitar a redefinição. Tente novamente.'
  } finally {
    sending.value = false
  }
}
</script>

<template>
  <q-page class="recovery-page flex flex-center q-pa-md">
    <q-card class="recovery-card" flat bordered>
      <q-card-section class="text-center">
        <q-icon name="volunteer_activism" class="brand-icon" aria-hidden="true" />
        <h1>Esqueceu sua senha?</h1>
        <p>Informe o e-mail da sua conta para receber um link de redefinição.</p>
      </q-card-section>
      <q-card-section>
        <q-banner v-if="sent" rounded class="bg-green-1 text-positive q-mb-md" role="status">
          Se o e-mail estiver cadastrado, enviaremos um link para redefinir a senha.
        </q-banner>
        <q-banner v-if="errorMessage" rounded class="bg-red-1 text-negative q-mb-md" role="alert">
          {{ errorMessage }}
        </q-banner>
        <q-form @submit.prevent="submit">
          <q-input
            v-model="email"
            outlined
            type="email"
            label="E-mail"
            autocomplete="email"
            maxlength="255"
            :disable="sending"
          />
          <q-btn
            class="full-width submit-button q-mt-lg"
            color="primary"
            label="Enviar link de redefinição"
            type="submit"
            :loading="sending"
            :disable="sending"
          />
        </q-form>
        <q-btn flat no-caps class="full-width q-mt-md" label="Voltar para entrar" to="/login" />
      </q-card-section>
    </q-card>
  </q-page>
</template>

<style scoped>
.recovery-page {
  min-height: 100vh;
  background: #f8f9ff;
  color: #121c2a;
}

.recovery-card {
  width: min(100%, 30rem);
  padding: 1rem;
  border-color: #d9e3f6;
  border-radius: 1rem;
}

.brand-icon {
  color: #00288e;
  font-size: 2.5rem;
}

h1 {
  margin: 0.75rem 0 0.5rem;
  font-size: 1.65rem;
}

p {
  margin: 0;
  color: #444653;
  line-height: 1.5;
}

.submit-button {
  min-height: 3rem;
  border-radius: 0.5rem;
}
</style>
