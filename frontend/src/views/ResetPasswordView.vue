<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { resetPassword } from '../api/password-reset'
import { useAuthStore } from '../stores/auth'
import { getPasswordRequirements, isStrongPassword } from '../utils/password-policy'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const rawToken = route.query.token
const isInvite = route.query.convite === '1'
const token = typeof rawToken === 'string' && /^[a-f\d]{64}$/i.test(rawToken) ? rawToken : null
const newPassword = ref('')
const confirmPassword = ref('')
const showPassword = ref(false)
const showConfirmation = ref(false)
const submitting = ref(false)
const errorMessage = ref('')
const passwordChecks = computed(() => getPasswordRequirements(newPassword.value))

onMounted(() => {
  if (rawToken !== undefined) void router.replace({ name: 'reset-password' })
})

async function submit() {
  errorMessage.value = ''
  if (!token) {
    errorMessage.value = 'O link é inválido ou expirou. Solicite um novo link.'
    return
  }
  if (!isStrongPassword(newPassword.value)) {
    errorMessage.value = 'A nova senha ainda não atende a todos os critérios.'
    return
  }
  if (newPassword.value !== confirmPassword.value) {
    errorMessage.value = 'A confirmação da senha não coincide.'
    return
  }

  submitting.value = true
  try {
    await resetPassword(token, newPassword.value)
    newPassword.value = ''
    confirmPassword.value = ''
    auth.logout()
    await router.replace({ name: 'login', query: { reason: 'password-reset' } })
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Não foi possível redefinir a senha.'
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <q-page class="recovery-page flex flex-center q-pa-md">
    <q-card class="recovery-card" flat bordered>
      <q-card-section class="text-center">
        <q-icon :name="isInvite ? 'how_to_reg' : 'lock_reset'" class="brand-icon" aria-hidden="true" />
        <h1>{{ isInvite ? 'Ativar conta' : 'Redefinir senha' }}</h1>
        <p>{{ isInvite ? 'Defina sua senha de acesso para começar a usar o Conecta Sertão.' : 'Escolha uma nova senha para sua conta.' }}</p>
      </q-card-section>
      <q-card-section>
        <q-banner v-if="!token" rounded class="bg-red-1 text-negative q-mb-md" role="alert">
          O link é inválido ou expirou. Solicite um novo link.
        </q-banner>
        <q-banner v-else-if="errorMessage" rounded class="bg-red-1 text-negative q-mb-md" role="alert">
          {{ errorMessage }}
        </q-banner>
        <q-form v-if="token" @submit.prevent="submit">
          <q-input
            v-model="newPassword"
            outlined
            label="Nova senha"
            :type="showPassword ? 'text' : 'password'"
            autocomplete="new-password"
            :disable="submitting"
          >
            <template #append>
              <q-btn flat round dense type="button"
                :icon="showPassword ? 'visibility' : 'visibility_off'"
                :aria-label="showPassword ? 'Ocultar nova senha' : 'Mostrar nova senha'"
                @click="showPassword = !showPassword"
              />
            </template>
          </q-input>
          <ul class="password-guidance" aria-label="Critérios para uma senha forte">
            <li v-for="check in passwordChecks" :key="check.label" :class="{ valid: check.valid }">
              <q-icon :name="check.valid ? 'check_circle' : 'radio_button_unchecked'" aria-hidden="true" />
              {{ check.label }}
            </li>
          </ul>
          <q-input
            v-model="confirmPassword"
            outlined
            label="Confirme a nova senha"
            :type="showConfirmation ? 'text' : 'password'"
            autocomplete="new-password"
            :error="Boolean(confirmPassword) && confirmPassword !== newPassword"
            error-message="As senhas não coincidem."
            :disable="submitting"
          >
            <template #append>
              <q-btn flat round dense type="button"
                :icon="showConfirmation ? 'visibility' : 'visibility_off'"
                :aria-label="showConfirmation ? 'Ocultar confirmação' : 'Mostrar confirmação'"
                @click="showConfirmation = !showConfirmation"
              />
            </template>
          </q-input>
          <q-btn
            class="full-width submit-button q-mt-lg"
            color="primary"
            :label="isInvite ? 'Ativar conta e salvar senha' : 'Redefinir senha'"
            type="submit"
            :loading="submitting"
            :disable="submitting"
          />
        </q-form>
        <q-btn flat no-caps class="full-width q-mt-md" label="Solicitar novo link" to="/esqueci-senha" />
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
  width: min(100%, 32rem);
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

.password-guidance {
  display: grid;
  gap: 0.3rem;
  margin: 0.75rem 0;
  padding: 0;
  color: #444653;
  font-size: 0.8125rem;
  list-style: none;
}

.password-guidance li {
  display: flex;
  gap: 0.4rem;
  align-items: center;
}

.password-guidance .valid {
  color: #237a4b;
}

.submit-button {
  min-height: 3rem;
  border-radius: 0.5rem;
}
</style>
