<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import { getPasswordRequirements } from '../utils/password-policy'
import { validateAuthForm, type AuthFormErrors } from './auth-form-validation'

type FormMode = 'login' | 'register'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const mode = ref<FormMode>('login')
const name = ref('')
const email = ref('')
const password = ref('')
const confirmPassword = ref('')
const fieldErrors = ref<AuthFormErrors>({})
const errorMessage = ref('')
const successMessage = ref('')
const submitting = ref(false)
const showPassword = ref(false)
const showConfirmPassword = ref(false)
const passwordChecks = computed(() => getPasswordRequirements(password.value))

function setMode(nextMode: FormMode) {
  mode.value = nextMode
  fieldErrors.value = {}
  errorMessage.value = ''
  successMessage.value = ''
}

async function submitForm() {
  fieldErrors.value = validateAuthForm(mode.value, {
    name: name.value,
    email: email.value,
    password: password.value,
    confirmPassword: confirmPassword.value,
  })
  errorMessage.value = ''
  successMessage.value = ''
  if (Object.keys(fieldErrors.value).length > 0) {
    return
  }

  submitting.value = true
  try {
    if (mode.value === 'register') {
      const registeredUser = await auth.register(name.value, email.value, password.value)
      email.value = registeredUser.email
      password.value = ''
      confirmPassword.value = ''
      mode.value = 'login'
      successMessage.value = 'Cadastro realizado! Entre com seu e-mail e senha para continuar.'
      return
    }

    await auth.login(email.value, password.value)
    const destination = route.query.returnTo
    const returnTo = typeof destination === 'string'
      && destination.startsWith('/')
      && !destination.startsWith('//')
      && destination !== '/login'
      ? destination
      : '/'
    await router.replace(returnTo)
  } catch (error) {
    errorMessage.value = error instanceof TypeError
      ? 'Não foi possível conectar ao servidor. Verifique sua conexão e tente novamente.'
      : error instanceof Error
        ? error.message
        : 'Não foi possível concluir a solicitação. Tente novamente.'
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <q-page class="auth-page row items-stretch">
    <section class="welcome-panel column justify-between text-white" aria-label="Sobre o Conecta Sertão">
      <div class="brand-lockup">
        <q-icon name="volunteer_activism" aria-hidden="true" />
        <span>Conecta Sertão</span>
      </div>
      <div class="welcome-copy">
        <h1>Solidariedade que transforma vidas.</h1>
        <p>
          Junte-se à nossa rede de apoio e ajude a fortalecer as comunidades do sertão
          através de doações e trabalho voluntário.
        </p>
      </div>
    </section>

    <section class="form-panel column">
      <div class="mobile-brand brand-lockup" aria-label="Conecta Sertão">
        <q-icon name="volunteer_activism" aria-hidden="true" />
        <span>Conecta Sertão</span>
      </div>
      <q-card class="auth-card">
        <q-card-section class="form-heading text-center">
          <h2>
            {{ mode === 'login' ? 'Bem-vindo(a) de volta' : 'Crie sua conta' }}
          </h2>
          <p>
            {{ mode === 'login' ? 'Acesse sua conta para continuar' : 'Faça parte da rede Conecta Sertão' }}
          </p>
        </q-card-section>

        <q-card-section class="mode-section">
          <div class="mode-switch row q-pa-xs" role="group" aria-label="Ação de autenticação">
            <q-btn
              data-cy="auth-tab-login"
              class="mode-button col"
              no-caps
              :class="{ 'mode-button-active': mode === 'login' }"
              label="Entrar"
              type="button"
              :aria-pressed="mode === 'login'"
              @click="setMode('login')"
            />
            <q-btn
              data-cy="auth-tab-register"
              class="mode-button col"
              no-caps
              :class="{ 'mode-button-active': mode === 'register' }"
              label="Criar Conta"
              type="button"
              :aria-pressed="mode === 'register'"
              @click="setMode('register')"
            />
          </div>
        </q-card-section>

        <q-card-section v-if="route.query.reason === 'expired'">
          <q-banner rounded class="bg-orange-1 text-orange-10 status-banner" role="status">
            Sua sessão expirou ou foi encerrada. Entre novamente para continuar.
          </q-banner>
        </q-card-section>

        <q-card-section v-if="route.query.reason === 'unavailable' || auth.sessionUnavailable">
          <q-banner rounded class="bg-orange-1 text-orange-10 status-banner" role="status">
            Não foi possível validar sua sessão. Verifique sua conexão e tente novamente.
          </q-banner>
        </q-card-section>

        <q-card-section v-if="route.query.reason === 'password-reset'">
          <q-banner rounded class="bg-green-1 text-positive status-banner" role="status">
            Senha redefinida. Entre novamente; todas as sessões anteriores foram encerradas.
          </q-banner>
        </q-card-section>
        <q-card-section v-if="route.query.reason === 'email-updated'">
          <q-banner rounded class="bg-green-1 text-positive status-banner" role="status">
            E-mail confirmado e atualizado. Entre novamente para continuar.
          </q-banner>
        </q-card-section>

        <q-card-section class="fields-section">
          <q-form class="auth-form" @submit.prevent="submitForm">
            <div v-if="mode === 'register'" class="field-group">
              <label for="auth-name">Nome Completo</label>
              <q-input
                data-cy="auth-name"
                for="auth-name"
                v-model="name"
                class="auth-input"
                outlined
                dense
                placeholder="Maria da Silva"
                autocomplete="name"
                maxlength="255"
                :disable="submitting"
                :error="Boolean(fieldErrors.name)"
                :error-message="fieldErrors.name"
                :aria-invalid="Boolean(fieldErrors.name)"
              >
                <template #prepend><q-icon name="person" /></template>
              </q-input>
            </div>
            <div class="field-group">
              <label for="auth-email">E-mail</label>
              <q-input
                data-cy="auth-email"
                for="auth-email"
                v-model="email"
                class="auth-input"
                outlined
                dense
                placeholder="seu@email.com"
                type="email"
                autocomplete="username"
                maxlength="255"
                :disable="submitting"
                :error="Boolean(fieldErrors.email)"
                :error-message="fieldErrors.email"
                :aria-invalid="Boolean(fieldErrors.email)"
              >
                <template #prepend><q-icon name="mail_outline" /></template>
              </q-input>
            </div>
            <div class="field-group">
              <label for="auth-password">Senha</label>
              <q-input
                data-cy="auth-password"
                for="auth-password"
                v-model="password"
                class="auth-input"
                outlined
                dense
                placeholder="••••••••"
                :type="showPassword ? 'text' : 'password'"
                :autocomplete="mode === 'register' ? 'new-password' : 'current-password'"
                :disable="submitting"
                :error="Boolean(fieldErrors.password)"
                :error-message="fieldErrors.password"
                :aria-invalid="Boolean(fieldErrors.password)"
              >
                <template #prepend><q-icon name="lock_outline" /></template>
                <template #append>
                  <q-btn
                    flat
                    round
                    dense
                    class="password-visibility"
                    :icon="showPassword ? 'visibility' : 'visibility_off'"
                    :aria-label="showPassword ? 'Ocultar senha' : 'Mostrar senha'"
                    :aria-pressed="showPassword"
                    type="button"
                    @click="showPassword = !showPassword"
                  />
                </template>
              </q-input>
            </div>
            <div v-if="mode === 'login'" class="forgot-password-link">
              <q-btn flat no-caps color="primary" label="Esqueci minha senha" to="/esqueci-senha" />
            </div>
            <ul v-if="mode === 'register'" class="password-guidance" aria-label="Critérios de senha forte">
              <li v-for="check in passwordChecks" :key="check.label" :class="{ 'password-check-valid': check.valid }">
                <q-icon :name="check.valid ? 'check_circle' : 'radio_button_unchecked'" aria-hidden="true" />
                {{ check.label }}
              </li>
            </ul>
            <div v-if="mode === 'register'" class="field-group">
              <label for="auth-confirm-password">Confirmar senha</label>
              <q-input
                data-cy="auth-confirm-password"
                for="auth-confirm-password"
                v-model="confirmPassword"
                class="auth-input"
                outlined
                dense
                placeholder="Digite a senha novamente"
                :type="showConfirmPassword ? 'text' : 'password'"
                autocomplete="new-password"
                :disable="submitting"
                :error="Boolean(fieldErrors.confirmPassword)"
                :error-message="fieldErrors.confirmPassword"
                :aria-invalid="Boolean(fieldErrors.confirmPassword)"
              >
                <template #prepend><q-icon name="lock_outline" /></template>
                <template #append>
                  <q-btn
                    flat
                    round
                    dense
                    class="password-visibility"
                    :icon="showConfirmPassword ? 'visibility' : 'visibility_off'"
                    :aria-label="showConfirmPassword ? 'Ocultar confirmação da senha' : 'Mostrar confirmação da senha'"
                    :aria-pressed="showConfirmPassword"
                    type="button"
                    @click="showConfirmPassword = !showConfirmPassword"
                  />
                </template>
              </q-input>
            </div>

            <div v-if="errorMessage" class="form-message">
              <q-banner
                rounded
                class="bg-red-1 text-negative status-banner"
                role="alert"
                aria-live="assertive"
              >
                {{ errorMessage }}
              </q-banner>
            </div>
            <div v-if="successMessage" class="form-message">
              <q-banner
                rounded
                class="bg-green-1 text-positive status-banner"
                role="status"
                aria-live="polite"
              >
                {{ successMessage }}
              </q-banner>
            </div>

            <q-btn
              data-cy="auth-submit"
              class="full-width submit-button"
              color="orange-10"
              text-color="white"
              :label="mode === 'login' ? 'Entrar na plataforma' : 'Criar minha conta'"
              type="submit"
              :loading="submitting"
              :disable="submitting"
            />
          </q-form>
        </q-card-section>
      </q-card>
    </section>
  </q-page>
</template>

<style scoped>
.forgot-password-link {
  display: flex;
  justify-content: flex-end;
  margin: -0.25rem 0 0.5rem;
}

.auth-page {
  min-height: 100vh;
  background: #f8f9ff;
  color: #121c2a;
  font-family: Inter, sans-serif;
}

.welcome-panel {
  position: relative;
  flex: 0 0 50%;
  min-width: 0;
  min-height: 100vh;
  justify-content: space-between;
  overflow: hidden;
  padding: 2rem 2.5rem;
  background-color: #e6eeff;
  background-image:
    linear-gradient(to top, rgba(0, 40, 142, 0.9), rgba(0, 40, 142, 0.4) 44%, transparent 100%),
    url('https://lh3.googleusercontent.com/aida-public/AB6AXuB2UVYXOnpvVnI5y-pfMHR6SpoBAJsX3hD3qo__vXJGIDHadw9X25qbB6kA8MMIFi7c2PtvWBhHsN-ulnkZTKZIxIcgHPtJO96PWSLatGXtePKA4agkgUoYhL98hr7mAcTbqXTNOQi-HW1c7X43-ziq-puZP3Cv_M2WjKf2hefONu7OaNz3JXJnsAAl2_XIULbOOk2jnkcfqmOG--dqrPo7k8Oo8uY1HIhUE9H0umVNTu_Kg02839vtvs5EjW5MJobDwGQyXiR76lM1');
  background-position: center;
  background-size: cover;
}

.brand-lockup {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 1.5rem;
  font-weight: 700;
  letter-spacing: -0.025em;
}

.brand-lockup :deep(.q-icon) {
  font-size: 2rem;
}

.welcome-copy {
  position: relative;
  z-index: 1;
  max-width: 38rem;
  margin-bottom: 1rem;
}

.welcome-copy h1 {
  margin: 0 0 0.75rem;
  font-size: 2.5rem;
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: -0.02em;
}

.welcome-copy p {
  margin: 0;
  font-size: 1.125rem;
  line-height: 1.55;
  opacity: 0.92;
}

.form-panel {
  flex: 0 0 50%;
  min-width: 0;
  min-height: 100vh;
  align-items: center;
  justify-content: center;
  padding: 2.5rem 3rem;
  background: #f8f9ff;
}

.mobile-brand {
  display: none;
}

.auth-card {
  width: min(100%, 40rem);
  padding: 0;
  overflow: visible;
  background: transparent;
  box-shadow: none;
}

.form-heading {
  padding: 0 0 1.75rem;
}

.form-heading h2 {
  margin: 0 0 0.25rem;
  color: #121c2a;
  font-size: 2rem;
  font-weight: 700;
  line-height: 1.25;
  letter-spacing: -0.02em;
}

.form-heading p {
  margin: 0;
  color: #444653;
  font-size: 1rem;
  line-height: 1.5;
}

.mode-section {
  padding: 0 0 2rem;
}

.mode-switch {
  position: relative;
  min-height: 3.5rem;
  border-radius: 0.5rem;
  background: #dee9fc;
}

.mode-button {
  min-height: 3rem;
  border-radius: 0.35rem;
  color: #444653;
  font-size: 0.875rem;
  font-weight: 500;
}

.mode-button-active {
  color: #00288e;
  background: #f8f9ff;
  box-shadow: 0 2px 4px rgba(0, 40, 142, 0.16);
  font-weight: 700;
}

.fields-section {
  padding: 0;
}

.auth-form {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.field-group label {
  display: block;
  margin-bottom: 0.4rem;
  color: #121c2a;
  font-size: 0.875rem;
  font-weight: 500;
  line-height: 1.4;
}

.auth-input :deep(.q-field__control) {
  height: 3.75rem;
  min-height: 3.75rem;
  align-items: center;
  border-radius: 0.5rem;
  color: #121c2a;
}

.auth-input :deep(.q-field__control:before) {
  border-color: #c4c5d5;
}

.auth-input :deep(.q-field__control:hover:before) {
  border-color: #757684;
}

:global(.auth-input .q-field__control:focus-within:after) {
  border-color: #3755c3;
  box-shadow: 0 0 0 1px rgba(55, 85, 195, 0.14);
}

:global(.auth-input.q-field--error .q-field__control:focus-within:after) {
  border-color: var(--q-negative);
  box-shadow: 0 0 0 1px rgba(193, 0, 21, 0.14);
}

.auth-input :deep(.q-field__marginal) {
  height: 3.75rem;
  align-items: center;
}

.auth-input :deep(.q-field__native) {
  min-height: 3.75rem;
  padding-top: 0;
  padding-bottom: 0;
  line-height: 1.5rem;
}

.auth-input :deep(.q-field__prepend),
.auth-input :deep(.q-field__append) {
  height: 100%;
  align-items: center;
  color: #757684;
}

.auth-input :deep(input) {
  font-size: 1rem;
}

.auth-input :deep(input::placeholder) {
  color: #687083;
  opacity: 1;
}

.password-visibility {
  color: #757684;
}

.password-guidance {
  display: grid;
  gap: 0.3rem;
  margin: -0.35rem 0 0;
  padding: 0;
  color: #444653;
  font-size: 0.8125rem;
  list-style: none;
}

.password-guidance li {
  display: flex;
  align-items: center;
  gap: 0.4rem;
}

.password-guidance :deep(.q-icon) {
  color: #757684;
  font-size: 1rem;
}

.password-guidance .password-check-valid,
.password-guidance .password-check-valid :deep(.q-icon) {
  color: #237a4b;
}

.form-message {
  margin-top: 0.25rem;
}

.status-banner {
  font-size: 0.875rem;
}

.submit-button {
  min-height: 3rem;
  margin-top: 0.5rem;
  border-radius: 0.5rem;
  background: #9d4300 !important;
  font-size: 0.875rem;
  font-weight: 700;
  box-shadow: 0 2px 4px rgba(18, 28, 42, 0.12);
  transition: background-color 160ms ease, transform 160ms ease;
}

.submit-button:hover,
.submit-button:focus-visible {
  background: #fd761a !important;
}

.submit-button:active {
  background: #9d4300 !important;
  transform: scale(0.98);
}

@media (max-width: 1023px) {
  .form-panel {
    padding-right: 1.5rem;
    padding-left: 1.5rem;
  }
}

@media (max-width: 767px) {
  .auth-page {
    display: flex;
    flex-direction: column;
  }

  .welcome-panel {
    display: none;
  }

  .form-panel {
    flex: 1 0 auto;
    min-height: 100vh;
    justify-content: flex-start;
    padding: 1rem;
  }

  .mobile-brand {
    display: flex;
    justify-content: center;
    margin: 1rem 0 2rem;
    color: #00288e;
  }

  .auth-card {
    margin: auto 0;
  }

  .form-heading h2 {
    font-size: 1.5rem;
  }

  .form-heading {
    padding-bottom: 1.5rem;
  }

  .mode-section {
    padding-bottom: 1.5rem;
  }
}
</style>
